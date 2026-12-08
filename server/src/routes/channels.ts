import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { one, q } from '../db/index.js';
import { enqueue } from '../queue.js';
import { redis } from '../redis.js';
import { connectTelegramBot, getTelegramBot, parseTelegramUpdate, tg } from '../channels/telegram.js';
import {
  exchangeCodeForPages,
  graph,
  metaLoginUrl,
  parseMetaWebhook,
  subscribePage,
  verifyMetaSignature,
  type MetaPage,
} from '../channels/meta.js';
import { ws } from './auth.js';
import { limit } from '../rateLimit.js';
import { upsertContact } from '../engine/inbound.js';
import { startFlow } from '../engine/runner.js';
import type { ChannelRow } from '../engine/types.js';

/** Never send tokens to the browser. */
const publicChannel = (c: any) => ({
  id: c.id,
  type: c.type,
  name: c.name,
  external_id: c.external_id,
  status: c.status,
  username: c.credentials?.username,
  picture: c.credentials?.picture,
  created_at: c.created_at,
});

async function upsertChannel(workspaceId: string, type: string, externalId: string, name: string, credentials: object) {
  const existing = await one('select * from channels where type = $1 and external_id = $2', [type, externalId]);
  if (existing && existing.workspace_id !== workspaceId) {
    throw Object.assign(new Error('This account is already connected to another Pingwell workspace'), { statusCode: 409 });
  }
  const [row] = await q(
    `insert into channels (workspace_id, type, external_id, name, credentials)
     values ($1,$2,$3,$4,$5)
     on conflict (type, external_id) do update set name = excluded.name, credentials = excluded.credentials, status = 'active'
     returning *`,
    [workspaceId, type, externalId, name, credentials],
  );
  return row;
}

export async function channelRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  app.get('/api/channels', auth, async (req) => {
    const rows = await q('select * from channels where workspace_id = $1 order by type = $2, created_at', [ws(req), 'sandbox']);
    return rows.map(publicChannel);
  });

  app.delete('/api/channels/:id', auth, async (req, reply) => {
    const { id } = req.params as { id: string };
    const ch = await one('select * from channels where id = $1 and workspace_id = $2', [id, ws(req)]);
    if (!ch) return reply.code(404).send({ error: 'Not found' });
    if (ch.type === 'sandbox') return reply.code(400).send({ error: 'The test chat cannot be removed' });
    if (ch.type === 'telegram') await tg(ch.credentials.botToken, 'deleteWebhook').catch(() => {});
    await q('delete from channels where id = $1', [id]);
    return { ok: true };
  });

  // ─── Telegram ──────────────────────────────────────────
  app.post('/api/channels/telegram', { ...auth, ...limit(10, '1 minute') }, async (req, reply) => {
    const { token } = z.object({ token: z.string().regex(/^\d+:[\w-]{30,}$/, 'That does not look like a bot token') }).parse(req.body);
    let bot;
    try {
      bot = await getTelegramBot(token);
    } catch (e: any) {
      return reply.code(400).send({ error: `Telegram rejected the token: ${e.message}` });
    }
    const secret = crypto.randomBytes(24).toString('hex');
    const ch = await upsertChannel(ws(req), 'telegram', String(bot.id), bot.first_name, {
      botToken: token,
      webhookSecret: secret,
      username: bot.username,
    });
    try {
      await connectTelegramBot(token, ch.id, secret);
    } catch (e: any) {
      return reply.code(400).send({ error: `Bot saved, but the webhook could not be set (is PUBLIC_URL a public https URL?): ${e.message}` });
    }
    return publicChannel(ch);
  });

  app.post('/webhooks/telegram/:channelId', async (req, reply) => {
    const { channelId } = req.params as { channelId: string };
    const ch = await one('select * from channels where id = $1 and type = $2', [channelId, 'telegram']);
    const secret = req.headers['x-telegram-bot-api-secret-token'];
    if (!ch || secret !== ch.credentials.webhookSecret) return reply.code(401).send();
    const { inbound, callbackId } = parseTelegramUpdate(req.body);
    if (callbackId) tg(ch.credentials.botToken, 'answerCallbackQuery', { callback_query_id: callbackId }).catch(() => {});
    if (inbound) await enqueue({ kind: 'inbound', event: { kind: 'message', channelId: ch.id, ...inbound } });
    return { ok: true };
  });

  // ─── Meta: OAuth ───────────────────────────────────────
  app.get('/api/meta/start', auth, async (req, reply) => {
    if (!config.meta.appId || !config.meta.appSecret) {
      return reply.code(400).send({ error: 'Add META_APP_ID and META_APP_SECRET to .env first' });
    }
    const state = app.jwt.sign({ userId: req.user.userId, workspaceId: ws(req) }, { expiresIn: '15m' });
    return { url: metaLoginUrl(state) };
  });

  app.get('/api/meta/callback', async (req, reply) => {
    const { code, state, error_description } = req.query as Record<string, string>;
    const back = (params: string) => reply.redirect(`${config.webUrl}/channels?${params}`);
    if (!code || !state) return back(`meta_error=${encodeURIComponent(error_description ?? 'Login cancelled')}`);
    let workspaceId: string;
    try {
      workspaceId = (app.jwt.verify(state) as any).workspaceId;
    } catch {
      return back('meta_error=Login+expired%2C+try+again');
    }
    try {
      const pages = await exchangeCodeForPages(code);
      const [s] = await q('insert into meta_oauth_sessions (workspace_id, pages) values ($1,$2) returning id', [workspaceId, JSON.stringify(pages)]);
      return back(`meta_session=${s.id}`);
    } catch (e: any) {
      return back(`meta_error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/api/meta/sessions/:id', auth, async (req, reply) => {
    const s = await one('select * from meta_oauth_sessions where id = $1 and workspace_id = $2 and created_at > now() - interval \'1 hour\'', [
      (req.params as any).id,
      ws(req),
    ]);
    if (!s) return reply.code(404).send({ error: 'Session expired — connect again' });
    return (s.pages as MetaPage[]).map((p) => ({ id: p.id, name: p.name, picture: p.picture, instagram: p.instagram }));
  });

  app.post('/api/meta/sessions/:id/connect', auth, async (req, reply) => {
    const body = z.object({ pageId: z.string(), messenger: z.boolean(), instagram: z.boolean() }).parse(req.body);
    const s = await one('select * from meta_oauth_sessions where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    const page = (s?.pages as MetaPage[] | undefined)?.find((p) => p.id === body.pageId);
    if (!page) return reply.code(404).send({ error: 'Page not found in this session' });

    await subscribePage(page.id, page.access_token);
    const created = [];
    if (body.messenger) {
      created.push(await upsertChannel(ws(req), 'messenger', page.id, page.name, { pageToken: page.access_token, picture: page.picture }));
    }
    if (body.instagram && page.instagram) {
      created.push(
        await upsertChannel(ws(req), 'instagram', page.instagram.id, `@${page.instagram.username}`, {
          pageId: page.id,
          pageToken: page.access_token,
          username: page.instagram.username,
          picture: page.instagram.picture,
        }),
      );
    }
    return created.map(publicChannel);
  });

  // ─── Meta: manual token (for testing before App Review) ─
  app.post('/api/channels/meta/manual', { ...auth, ...limit(10, '1 minute') }, async (req, reply) => {
    const body = z.object({ pageId: z.string().min(3), pageToken: z.string().min(20), instagram: z.boolean().default(false) }).parse(req.body);
    let page;
    try {
      page = await graph(body.pageId, { token: body.pageToken, params: { fields: 'id,name,instagram_business_account{id,username}' } });
    } catch (e: any) {
      return reply.code(400).send({ error: e.message });
    }
    await subscribePage(page.id, body.pageToken).catch(() => {});
    const out = [await upsertChannel(ws(req), 'messenger', page.id, page.name, { pageToken: body.pageToken })];
    if (body.instagram && page.instagram_business_account) {
      const ig = page.instagram_business_account;
      out.push(await upsertChannel(ws(req), 'instagram', ig.id, `@${ig.username}`, { pageId: page.id, pageToken: body.pageToken, username: ig.username }));
    }
    return out.map(publicChannel);
  });

  // ─── Meta: webhooks ────────────────────────────────────
  app.get('/webhooks/meta', async (req, reply) => {
    const qy = req.query as Record<string, string>;
    if (qy['hub.mode'] === 'subscribe' && config.meta.verifyToken && qy['hub.verify_token'] === config.meta.verifyToken) {
      return reply.type('text/plain').send(qy['hub.challenge']);
    }
    return reply.code(403).send();
  });

  app.post('/webhooks/meta', async (req, reply) => {
    if (!verifyMetaSignature((req as any).rawBody ?? '', req.headers['x-hub-signature-256'] as string)) {
      return reply.code(401).send();
    }
    for (const ev of parseMetaWebhook(req.body)) {
      const ch = await one('select id from channels where type = $1 and external_id = $2', [ev.platform, ev.accountId]);
      if (!ch) continue;
      const event =
        ev.kind === 'comment'
          ? { kind: 'comment', channelId: ch.id, userId: ev.userId, userName: ev.userName, commentId: ev.commentId, postId: ev.postId, text: ev.text }
          : { kind: 'message', channelId: ch.id, externalId: ev.userId, text: ev.text, payload: ev.payload };
      await enqueue({ kind: 'inbound', event });
    }
    return reply.send('EVENT_RECEIVED'); // Meta needs a fast 200
  });

  // ─── Sandbox test chat ─────────────────────────────────
  app.post('/api/sandbox/send', { ...auth, ...limit(60, '1 minute') }, async (req) => {
    const body = z
      .object({
        text: z.string().optional(),
        payload: z.string().optional(),
        comment: z.object({ text: z.string(), postId: z.string().optional() }).optional(),
        reset: z.boolean().optional(),
      })
      .parse(req.body);
    const ch = await one('select * from channels where workspace_id = $1 and type = $2', [ws(req), 'sandbox']);
    const externalId = `tester-${req.user.userId}`;
    const me = await one('select name from users where id = $1', [req.user.userId]);
    if (body.reset) {
      const [gone] = await q('delete from contacts where channel_id = $1 and external_id = $2 returning id', [ch.id, externalId]);
      // Forget "already answered this comment" and default-reply cooldowns so tests can repeat.
      const keys: string[] = [];
      let cursor = '0';
      do {
        const [next, batch] = await redis.scan(cursor, 'MATCH', `pw:cmt:*:${externalId}:*`, 'COUNT', 500);
        cursor = next;
        keys.push(...batch);
      } while (cursor !== '0');
      if (gone) keys.push(`pw:default:${gone.id}`);
      if (keys.length) await redis.del(...keys);
      return { ok: true };
    }
    const event = body.comment
      ? { kind: 'comment', channelId: ch.id, userId: externalId, userName: me?.name, commentId: `sandbox-${Date.now()}`, postId: body.comment.postId, text: body.comment.text }
      : { kind: 'message', channelId: ch.id, externalId, name: me?.name, text: body.text, payload: body.payload };
    await enqueue({ kind: 'inbound', event });
    return { ok: true };
  });

  /** Run any flow (even switched off) in the test chat, straight from the builder. */
  app.post('/api/sandbox/run', { ...auth, ...limit(30, '1 minute') }, async (req, reply) => {
    const { flowId } = z.object({ flowId: z.string().uuid() }).parse(req.body);
    const flow = await one('select id from flows where id = $1 and workspace_id = $2', [flowId, ws(req)]);
    if (!flow) return reply.code(404).send({ error: 'Flow not found' });
    const ch = await one<ChannelRow>('select * from channels where workspace_id = $1 and type = $2', [ws(req), 'sandbox']);
    const me = await one('select name from users where id = $1', [req.user.userId]);
    const { contact } = await upsertContact(ch!, `tester-${req.user.userId}`, { name: me?.name });
    await q('update contacts set human_takeover = false where id = $1', [contact.id]);
    await startFlow(contact.id, flowId);
    return { ok: true, contactId: contact.id };
  });

  app.get('/api/sandbox/contact', auth, async (req) => {
    return one(
      `select c.* from contacts c join channels ch on ch.id = c.channel_id
       where ch.workspace_id = $1 and ch.type = 'sandbox' and c.external_id = $2`,
      [ws(req), `tester-${req.user.userId}`],
    );
  });
}
