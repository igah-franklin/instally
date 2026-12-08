import type { FastifyInstance, FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { config } from '../config.js';
import { one, q } from '../db/index.js';
import { sendMail } from '../mailer.js';
import { codeEmail, passwordChangedEmail } from '../emails.js';
import { limit } from '../rateLimit.js';

export type Auth = { userId: string; workspaceId: string };

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: Auth;
    user: Auth;
  }
}

export const ws = (req: FastifyRequest) => req.user.workspaceId;

const email = z.string().trim().toLowerCase().email().max(200);
const password = z.string().min(8, 'must be at least 8 characters').max(200);
const code = z.string().trim().regex(/^\d{6}$/, 'must be the 6-digit code from the email');

const signupBody = z.object({
  name: z.string().trim().min(1).max(80),
  email,
  password,
  workspace: z.string().trim().min(1).max(80).optional(),
});

// ── One-time email codes ──────────────────────────────────
type Purpose = 'verify' | 'reset';
const CODE_TTL_MIN = 15;
const CODE_COOLDOWN_SEC = 60;
const MAX_CODE_ATTEMPTS = 5;

export const hashCode = (userId: string, purpose: Purpose, c: string) =>
  createHmac('sha256', config.jwtSecret).update(`${userId}:${purpose}:${c}`).digest('hex');

/** Emails a fresh code unless one was sent in the last minute. Returns false when throttled. */
async function sendCode(user: { id: string; email: string; name: string }, purpose: Purpose) {
  const recent = await one('select 1 from auth_codes where user_id = $1 and purpose = $2 and created_at > now() - make_interval(secs => $3)', [
    user.id,
    purpose,
    CODE_COOLDOWN_SEC,
  ]);
  if (recent) return false;
  const c = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await q(
    `insert into auth_codes (user_id, purpose, code_hash, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))
     on conflict (user_id, purpose) do update set code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at, created_at = now()`,
    [user.id, purpose, hashCode(user.id, purpose, c), CODE_TTL_MIN],
  );
  await sendMail(user.email, codeEmail(purpose, user.name, c, CODE_TTL_MIN));
  return true;
}

/** Checks and consumes a code. Throws a 400 with a user-facing message when it doesn't match. */
async function useCode(userId: string, purpose: Purpose, c: string) {
  const row = await one<{ code_hash: string; attempts: number; expired: boolean }>(
    'select code_hash, attempts, expires_at < now() as expired from auth_codes where user_id = $1 and purpose = $2',
    [userId, purpose],
  );
  const fail = (msg: string) => Object.assign(new Error(msg), { statusCode: 400 });
  if (!row) throw fail('That code is invalid or has expired. Request a new one.');
  if (row.expired || row.attempts >= MAX_CODE_ATTEMPTS) {
    await q('delete from auth_codes where user_id = $1 and purpose = $2', [userId, purpose]);
    throw fail(row.expired ? 'That code has expired. Request a new one.' : 'Too many wrong attempts. Request a new code.');
  }
  const a = Buffer.from(row.code_hash, 'hex');
  const b = Buffer.from(hashCode(userId, purpose, c), 'hex');
  if (!timingSafeEqual(a, b)) {
    await q('update auth_codes set attempts = attempts + 1 where user_id = $1 and purpose = $2', [userId, purpose]);
    throw fail('That code is not right. Check the email and try again.');
  }
  await q('delete from auth_codes where user_id = $1 and purpose = $2', [userId, purpose]);
}

// ── Accounts ──────────────────────────────────────────────
async function createAccount(u: { name: string; email: string; passwordHash: string | null; workspace?: string; googleId?: string; verified: boolean }) {
  const [w] = await q('insert into workspaces (name) values ($1) returning id', [u.workspace || `${u.name}'s workspace`]);
  const [user] = await q(
    'insert into users (workspace_id, email, name, password_hash, google_id, email_verified) values ($1,$2,$3,$4,$5,$6) returning id, workspace_id, email, name',
    [w.id, u.email, u.name, u.passwordHash, u.googleId ?? null, u.verified],
  );
  // Every workspace gets a sandbox channel for testing flows in the dashboard.
  await q(`insert into channels (workspace_id, type, name, external_id) values ($1,'sandbox','Test chat',$2)`, [w.id, `sandbox-${w.id}`]);
  return user;
}

const google = config.google.clientId ? new OAuth2Client(config.google.clientId) : null;

export async function authRoutes(app: FastifyInstance) {
  const issue = (u: { id: string; workspace_id: string }) => ({
    token: app.jwt.sign({ userId: u.id, workspaceId: u.workspace_id }, { expiresIn: '30d' }),
  });
  const needsVerification = (address: string) => ({ needsVerification: true, email: address });

  // What the sign-in page can offer (no secrets).
  app.get('/api/auth/providers', async () => ({ googleClientId: config.google.clientId || null }));

  app.post('/api/auth/signup', limit(5, '1 hour'), async (req, reply) => {
    const body = signupBody.parse(req.body);
    if (await one('select 1 from users where email = $1', [body.email])) {
      return reply.code(409).send({ error: 'An account with that email already exists. Sign in, or reset your password.' });
    }
    const user = await createAccount({ ...body, passwordHash: await bcrypt.hash(body.password, 10), verified: false });
    await sendCode(user, 'verify');
    return needsVerification(user.email);
  });

  app.post('/api/auth/login', limit(10, '15 minutes', 'email'), async (req, reply) => {
    const body = z.object({ email: z.string().trim().toLowerCase(), password: z.string() }).parse(req.body);
    const u = await one('select * from users where email = $1', [body.email]);
    if (u && !u.password_hash) {
      return reply.code(401).send({ error: 'This account uses Google sign-in. Continue with Google, or reset your password to add one.' });
    }
    if (!u || !(await bcrypt.compare(body.password, u.password_hash))) {
      return reply.code(401).send({ error: 'Wrong email or password' });
    }
    if (!u.email_verified) {
      await sendCode(u, 'verify');
      return reply.code(403).send({ error: 'Verify your email to continue', ...needsVerification(u.email) });
    }
    return issue(u);
  });

  app.post('/api/auth/verify', limit(10, '15 minutes'), async (req, reply) => {
    const body = z.object({ email, code }).parse(req.body);
    const u = await one('select * from users where email = $1', [body.email]);
    if (!u) return reply.code(400).send({ error: 'That code is invalid or has expired. Request a new one.' });
    if (!u.email_verified) {
      await useCode(u.id, 'verify', body.code);
      await q('update users set email_verified = true where id = $1', [u.id]);
    }
    return issue(u);
  });

  // Resend and forgot always answer the same way, so they can't be used to find out who has an account.
  app.post('/api/auth/resend', limit(5, '15 minutes'), async (req) => {
    const body = z.object({ email }).parse(req.body);
    const u = await one('select * from users where email = $1 and not email_verified', [body.email]);
    if (u) await sendCode(u, 'verify');
    return { ok: true };
  });

  app.post('/api/auth/forgot', limit(5, '15 minutes'), async (req) => {
    const body = z.object({ email }).parse(req.body);
    const u = await one('select * from users where email = $1', [body.email]);
    if (u) await sendCode(u, 'reset');
    return { ok: true };
  });

  app.post('/api/auth/reset', limit(10, '15 minutes'), async (req, reply) => {
    const body = z.object({ email, code, password }).parse(req.body);
    const u = await one('select * from users where email = $1', [body.email]);
    if (!u) return reply.code(400).send({ error: 'That code is invalid or has expired. Request a new one.' });
    await useCode(u.id, 'reset', body.code);
    // The code arrived by email, so this also proves the address.
    await q('update users set password_hash = $2, email_verified = true where id = $1', [u.id, await bcrypt.hash(body.password, 10)]);
    await q(`delete from auth_codes where user_id = $1 and purpose = 'verify'`, [u.id]);
    return issue(u);
  });

  app.post('/api/auth/google', limit(20, '1 minute'), async (req, reply) => {
    if (!google) return reply.code(404).send({ error: 'Google sign-in is not enabled' });
    const body = z.object({ credential: z.string().min(1) }).parse(req.body);
    const p = await google
      .verifyIdToken({ idToken: body.credential, audience: config.google.clientId })
      .then((t) => t.getPayload())
      .catch(() => null);
    if (!p?.sub || !p.email) return reply.code(401).send({ error: 'Google sign-in failed. Please try again.' });
    if (!p.email_verified) return reply.code(401).send({ error: 'Your Google email address is not verified' });
    const address = p.email.toLowerCase();

    let u = await one('select * from users where google_id = $1', [p.sub]);
    if (!u) {
      // Google has verified the address, so an existing account with it is safe to link.
      u = await one('update users set google_id = $2, email_verified = true where email = $1 returning *', [address, p.sub]);
    }
    if (!u) {
      u = await createAccount({ name: p.name || address.split('@')[0], email: address, passwordHash: null, googleId: p.sub, verified: true });
    }
    return issue(u);
  });

  // ── Signed-in account ───────────────────────────────────
  app.get('/api/me', { onRequest: [app.authenticate] }, async (req) => {
    return one(
      `select u.id, u.name, u.email, u.email_verified, u.password_hash is not null as has_password, u.google_id is not null as google_linked,
         w.id as workspace_id, w.name as workspace_name
       from users u join workspaces w on w.id = u.workspace_id where u.id = $1`,
      [req.user.userId],
    );
  });

  app.patch('/api/me', { onRequest: [app.authenticate] }, async (req) => {
    const body = z.object({ name: z.string().trim().min(1).max(80).optional(), workspace: z.string().trim().min(1).max(80).optional() }).parse(req.body);
    if (body.name) await q('update users set name = $2 where id = $1', [req.user.userId, body.name]);
    if (body.workspace) await q('update workspaces set name = $2 where id = $1', [req.user.workspaceId, body.workspace]);
    return { ok: true };
  });

  app.post('/api/me/password', { onRequest: [app.authenticate], ...limit(5, '15 minutes') }, async (req, reply) => {
    const body = z.object({ current: z.string().optional(), password }).parse(req.body);
    const u = await one('select * from users where id = $1', [req.user.userId]);
    if (!u) return reply.code(401).send({ error: 'Please sign in again' });
    // Google-only accounts have no password yet, so there is nothing to confirm.
    if (u.password_hash && !(body.current && (await bcrypt.compare(body.current, u.password_hash)))) {
      return reply.code(400).send({ error: 'Your current password is not right' });
    }
    await q('update users set password_hash = $2 where id = $1', [u.id, await bcrypt.hash(body.password, 10)]);
    sendMail(u.email, passwordChangedEmail(u.name, u.password_hash ? 'changed' : 'set')).catch((e) => app.log.warn(e, 'password-change email failed'));
    return { ok: true };
  });
}
