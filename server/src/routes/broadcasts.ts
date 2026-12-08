import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { one, q } from '../db/index.js';
import { enqueue } from '../queue.js';
import { estimateAudience } from '../engine/broadcast.js';
import { ws } from './auth.js';
import { limit } from '../rateLimit.js';

const META_TAGS = ['ACCOUNT_UPDATE', 'CONFIRMED_EVENT_UPDATE', 'POST_PURCHASE_UPDATE'] as const;

const body = z.object({
  name: z.string().min(1).max(120),
  channel_id: z.string().uuid(),
  text: z.string().max(2000).nullish(),
  flow_id: z.string().uuid().nullish(),
  tags: z.array(z.string()).default([]),
  match_all_tags: z.boolean().default(false),
  only_recent: z.boolean().default(true),
  message_tag: z.enum(META_TAGS).nullish(),
  scheduled_at: z.string().datetime({ offset: true }).nullish(),
});

export async function broadcastRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  app.get('/api/broadcasts', auth, async (req) => {
    return q(
      `select b.*, ch.name as channel_name, ch.type as channel_type, f.name as flow_name
       from broadcasts b join channels ch on ch.id = b.channel_id left join flows f on f.id = b.flow_id
       where b.workspace_id = $1 order by b.created_at desc`,
      [ws(req)],
    );
  });

  app.post('/api/broadcasts/estimate', auth, async (req, reply) => {
    const b = body.partial({ name: true }).parse(req.body);
    if (!(await one('select 1 from channels where id = $1 and workspace_id = $2', [b.channel_id, ws(req)]))) {
      return reply.code(404).send({ error: 'Channel not found' });
    }
    return { count: await estimateAudience({ workspace_id: ws(req), channel_id: b.channel_id, tags: b.tags, match_all_tags: b.match_all_tags, only_recent: b.only_recent }) };
  });

  app.post('/api/broadcasts', auth, async (req, reply) => {
    const b = body.parse(req.body);
    if (!b.text && !b.flow_id) return reply.code(400).send({ error: 'Add a message or pick a flow to send' });
    const ch = await one('select type from channels where id = $1 and workspace_id = $2', [b.channel_id, ws(req)]);
    if (!ch) return reply.code(404).send({ error: 'Channel not found' });
    const [row] = await q(
      `insert into broadcasts (workspace_id, channel_id, name, text, flow_id, tags, match_all_tags, only_recent, message_tag, scheduled_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [ws(req), b.channel_id, b.name, b.text ?? null, b.flow_id ?? null, b.tags, b.match_all_tags, ch.type === 'telegram' ? false : b.only_recent, b.message_tag ?? null, b.scheduled_at ?? null],
    );
    return row;
  });

  app.post('/api/broadcasts/:id/send', { ...auth, ...limit(10, '1 minute') }, async (req, reply) => {
    const b = await one('select * from broadcasts where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    if (!b) return reply.code(404).send({ error: 'Broadcast not found' });
    if (b.status !== 'draft') return reply.code(400).send({ error: 'Already sent or scheduled' });
    const at = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
    const delayMs = Math.max(0, at - Date.now());
    await q('update broadcasts set status = $2 where id = $1', [b.id, delayMs > 0 ? 'scheduled' : 'draft']);
    await enqueue({ kind: 'broadcast', broadcastId: b.id }, { delayMs, jobId: `broadcast-${b.id}` });
    return { ok: true, scheduled: delayMs > 0 };
  });

  app.delete('/api/broadcasts/:id', auth, async (req) => {
    await q(`delete from broadcasts where id = $1 and workspace_id = $2 and status in ('draft','scheduled','sent','failed')`, [
      (req.params as any).id,
      ws(req),
    ]);
    return { ok: true };
  });
}
