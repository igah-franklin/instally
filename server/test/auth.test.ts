/** Sign-up, email verification, password reset and change, and login rate limiting. Needs DB + Redis up. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/index.js';
import { migrate, one, pool, q } from '../src/db/index.js';
import { hashCode } from '../src/routes/auth.js';
import { redis } from '../src/redis.js';
import { queue } from '../src/queue.js';

let app: Awaited<ReturnType<typeof buildApp>>;
// Each run uses its own IP so rate-limit counters from earlier runs don't interfere.
const ip = `10.${Date.now() % 250}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const email = `auth-${Date.now()}@pingwell.test`;

const call = async (method: string, url: string, payload?: unknown, token?: string) => {
  const res = await app.inject({
    method: method as any,
    url,
    payload: payload as any,
    remoteAddress: ip,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};

/** Replaces the emailed code with one the test knows. */
async function plantCode(purpose: 'verify' | 'reset', c = '123456') {
  const u = await one('select id from users where email = $1', [email]);
  await q('update auth_codes set code_hash = $3 where user_id = $1 and purpose = $2', [u.id, purpose, hashCode(u.id, purpose, c)]);
}

before(async () => {
  await migrate();
  app = await buildApp();
});

after(async () => {
  await queue.close();
  await app.close();
  redis.disconnect();
  await pool.end();
  setTimeout(() => process.exit(0), 200).unref();
});

test('signup requires the emailed code before signing in', async () => {
  const s = await call('POST', '/api/auth/signup', { name: 'Kemi', email, password: 'password123' });
  assert.equal(s.status, 200);
  assert.equal(s.body.needsVerification, true);
  assert.equal(s.body.token, undefined);

  const l = await call('POST', '/api/auth/login', { email, password: 'password123' });
  assert.equal(l.status, 403);
  assert.equal(l.body.needsVerification, true);

  await plantCode('verify');
  assert.equal((await call('POST', '/api/auth/verify', { email, code: '000000' })).status, 400);
  const v = await call('POST', '/api/auth/verify', { email, code: '123456' });
  assert.equal(v.status, 200);
  assert.ok(v.body.token);

  const me = await call('GET', '/api/me', undefined, v.body.token);
  assert.equal(me.body.email_verified, true);
  assert.equal(me.body.has_password, true);
});

test('codes lock after five wrong attempts', async () => {
  const u = await one('select id from users where email = $1', [email]);
  await q(
    `insert into auth_codes (user_id, purpose, code_hash, expires_at, attempts) values ($1, 'reset', $2, now() + interval '15 minutes', 5)`,
    [u.id, hashCode(u.id, 'reset', '654321')],
  );
  const r = await call('POST', '/api/auth/reset', { email, code: '654321', password: 'whatever123' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Too many wrong attempts/);
});

test('forgot password resets with a code', async () => {
  assert.equal((await call('POST', '/api/auth/forgot', { email })).status, 200);
  // Unknown addresses get the same answer.
  assert.equal((await call('POST', '/api/auth/forgot', { email: 'nobody@pingwell.test' })).status, 200);
  await plantCode('reset', '222222');
  const r = await call('POST', '/api/auth/reset', { email, code: '222222', password: 'newpassword1' });
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  assert.equal((await call('POST', '/api/auth/login', { email, password: 'newpassword1' })).status, 200);
});

test('changing password needs the current one', async () => {
  const { body } = await call('POST', '/api/auth/login', { email, password: 'newpassword1' });
  const bad = await call('POST', '/api/me/password', { current: 'wrong', password: 'another123' }, body.token);
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/api/me/password', { current: 'newpassword1', password: 'another123' }, body.token);
  assert.equal(ok.status, 200);
  assert.equal((await call('POST', '/api/auth/login', { email, password: 'another123' })).status, 200);
});

test('login is rate limited per IP and email', async () => {
  const other = `limit-${Date.now()}@pingwell.test`;
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) statuses.push((await call('POST', '/api/auth/login', { email: other, password: 'x' })).status);
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
  assert.equal(statuses[10], 429);
  // A different email from the same IP is unaffected.
  assert.equal((await call('POST', '/api/auth/login', { email, password: 'another123' })).status, 200);
});
