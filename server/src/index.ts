import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { config } from './config.js';
import { migrate, one, q } from './db/index.js';
import { subscribe } from './redis.js';
import { startWorker } from './worker.js';
import { registerRateLimit } from './rateLimit.js';
import { authRoutes, ws } from './routes/auth.js';
import { channelRoutes } from './routes/channels.js';
import { flowRoutes } from './routes/flows.js';
import { contactRoutes } from './routes/contacts.js';
import { broadcastRoutes } from './routes/broadcasts.js';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function buildApp() {
  const app = Fastify({ logger: { level: config.isProd ? 'info' : 'warn' }, trustProxy: true });

  // Keep the raw body: Meta signs the exact bytes it sends.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as any).rawBody = body;
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (e: any) {
      e.statusCode = 400;
      done(e, undefined);
    }
  });

  await app.register(cors, { origin: config.isProd ? config.webUrl : true });
  await app.register(jwt, { secret: config.jwtSecret });
  await registerRateLimit(app);

  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      // EventSource can't send headers, so the live-updates stream passes the token in the query.
      const qt = (req.query as any)?.token;
      if (qt && !req.headers.authorization) req.headers.authorization = `Bearer ${qt}`;
      await req.jwtVerify();
    } catch {
      reply.code(401).send({ error: 'Please sign in again' });
    }
  });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return reply.code(400).send({ error: `${first.path.join('.') || 'input'}: ${first.message}` });
    }
    const status = err.statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    reply.code(status).send({ error: status >= 500 ? 'Something went wrong' : err.message });
  });

  app.get('/health', async () => ({ ok: true }));

  // What the dashboard needs to show setup steps (no secrets).
  app.get('/api/config', { onRequest: [app.authenticate] }, async () => ({
    publicUrl: config.publicUrl,
    metaWebhookUrl: `${config.publicUrl}/webhooks/meta`,
    metaRedirectUri: `${config.publicUrl}/api/meta/callback`,
    metaConfigured: Boolean(config.meta.appId && config.meta.appSecret),
    metaVerifyTokenSet: Boolean(config.meta.verifyToken),
    aiConfigured: Boolean(config.anthropic.apiKey),
    dryRun: config.dryRun,
  }));

  await app.register(authRoutes);
  await app.register(channelRoutes);
  await app.register(flowRoutes);
  await app.register(contactRoutes);
  await app.register(broadcastRoutes);

  app.get('/api/stats', { onRequest: [app.authenticate] }, async (req) => {
    const w = ws(req);
    // The built-in test chat is excluded from every number here.
    const real = `channel_id not in (select id from channels where type = 'sandbox')`;
    const realMsg = `contact_id in (select id from contacts where workspace_id = $1 and ${real})`;
    const [totals] = await q(
      `select
         (select count(*) from contacts where workspace_id = $1 and ${real})::int as contacts,
         (select count(*) from contacts where workspace_id = $1 and ${real} and created_at > now() - interval '7 days')::int as new_contacts,
         (select count(*) from messages where workspace_id = $1 and ${realMsg} and direction = 'in' and created_at > now() - interval '7 days')::int as inbound_7d,
         (select count(*) from messages where workspace_id = $1 and ${realMsg} and direction = 'out' and created_at > now() - interval '7 days')::int as outbound_7d,
         (select count(*) from flows where workspace_id = $1 and active)::int as active_flows,
         (select count(*) from contacts where workspace_id = $1 and ${real} and human_takeover)::int as waiting_human`,
      [w],
    );
    const daily = await q(
      `select to_char(d, 'YYYY-MM-DD') as day,
         (select count(*) from messages m where m.workspace_id = $1 and ${realMsg} and m.direction = 'in' and m.created_at::date = d)::int as inbound,
         (select count(*) from messages m where m.workspace_id = $1 and ${realMsg} and m.direction = 'out' and m.created_at::date = d)::int as outbound
       from generate_series(current_date - 13, current_date, interval '1 day') d order by d`,
      [w],
    );
    const topFlows = await q('select id, name, runs, active from flows where workspace_id = $1 order by runs desc limit 5', [w]);
    return { ...totals, daily, topFlows };
  });

  // Server-sent events for the live inbox.
  app.get('/api/events', { onRequest: [app.authenticate] }, async (req, reply) => {
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      'access-control-allow-origin': '*',
    });
    reply.raw.write(': connected\n\n');
    const off = subscribe(ws(req), (event) => reply.raw.write(`data: ${JSON.stringify(event)}\n\n`));
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 25000);
    req.raw.on('close', () => {
      clearInterval(ping);
      off();
    });
    return reply; // keep the stream open
  });

  // In production the server also serves the built dashboard.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const webDist = path.resolve(here, '../../web/dist');
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0];
      // API routes and missing files (anything with an extension) get a real 404;
      // every other path is a dashboard route handled by the React router.
      if (path.startsWith('/api') || path.startsWith('/webhooks') || /\.[a-z0-9]+$/i.test(path)) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}

// Start when run directly (not when imported by tests).
if (process.argv[1] && /index\.(js|ts)$/.test(process.argv[1])) {
  await migrate();
  const app = await buildApp();
  if (config.runWorkerInProcess) startWorker();
  await app.listen({ port: config.port, host: '0.0.0.0' });
  const sandboxes = await one<{ n: string }>('select count(*) as n from workspaces');
  console.log(`Pingwell API on :${config.port} (${sandboxes?.n ?? 0} workspaces)${config.dryRun ? ' — DRY RUN, nothing is sent' : ''}`);
}
