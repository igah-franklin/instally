import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { one, q } from '../db/index.js';
import { publish } from '../redis.js';
import { deliver } from '../engine/outbox.js';
import { startFlow } from '../engine/runner.js';
import type { ContactRow } from '../engine/types.js';
import { ws } from './auth.js';
import { limit } from '../rateLimit.js';

const CONTACT_COLS = `c.*, ch.type as channel_type, ch.name as channel_name`;

export async function contactRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  const own = async (id: string, workspaceId: string) =>
    one<ContactRow>('select * from contacts where id = $1 and workspace_id = $2', [id, workspaceId]);

  app.get('/api/contacts', auth, async (req) => {
    const qs = z
      .object({
        search: z.string().optional(),
        tag: z.string().optional(),
        channel: z.string().optional(),
        inbox: z.enum(['all', 'unread', 'human']).optional(),
        limit: z.coerce.number().min(1).max(200).default(50),
        offset: z.coerce.number().min(0).default(0),
      })
      .parse(req.query);
    const params: unknown[] = [ws(req)];
    let where = 'c.workspace_id = $1';
    if (qs.search) {
      params.push(`%${qs.search}%`);
      where += ` and (c.name ilike $${params.length} or c.username ilike $${params.length} or c.fields::text ilike $${params.length})`;
    }
    if (qs.tag) {
      params.push(qs.tag);
      where += ` and $${params.length} = any(c.tags)`;
    }
    if (qs.channel) {
      params.push(qs.channel);
      where += ` and c.channel_id = $${params.length}`;
    } else {
      where += ` and c.channel_id not in (select id from channels where type = 'sandbox')`; // test chat stays out of the inbox
    }
    if (qs.inbox === 'unread') where += ' and c.unread > 0';
    if (qs.inbox === 'human') where += ' and c.human_takeover';
    const total = await one<{ n: string }>(`select count(*) as n from contacts c where ${where}`, params);
    params.push(qs.limit, qs.offset);
    const rows = await q(
      `select ${CONTACT_COLS} from contacts c join channels ch on ch.id = c.channel_id where ${where}
       order by c.last_message_at desc nulls last, c.created_at desc limit $${params.length - 1} offset $${params.length}`,
      params,
    );
    return { total: Number(total?.n ?? 0), contacts: rows };
  });

  app.get('/api/tags', auth, async (req) => {
    return q(
      `select tag, count(*)::int as count from contacts c, unnest(c.tags) as tag where c.workspace_id = $1 and c.channel_id not in (select id from channels where type = 'sandbox') group by tag order by count desc, tag`,
      [ws(req)],
    );
  });

  app.get('/api/contacts/:id', auth, async (req, reply) => {
    const c = await one(`select ${CONTACT_COLS} from contacts c join channels ch on ch.id = c.channel_id where c.id = $1 and c.workspace_id = $2`, [
      (req.params as any).id,
      ws(req),
    ]);
    if (!c) return reply.code(404).send({ error: 'Contact not found' });
    return c;
  });

  app.patch('/api/contacts/:id', auth, async (req, reply) => {
    const body = z
      .object({
        name: z.string().max(120).optional(),
        tags: z.array(z.string().min(1).max(60)).optional(),
        fields: z.record(z.string(), z.string()).optional(),
        human_takeover: z.boolean().optional(),
        subscribed: z.boolean().optional(),
      })
      .parse(req.body);
    const c = await own((req.params as any).id, ws(req));
    if (!c) return reply.code(404).send({ error: 'Contact not found' });
    const [row] = await q(
      `update contacts set name = coalesce($2, name), tags = coalesce($3, tags), fields = coalesce($4, fields),
         human_takeover = coalesce($5, human_takeover), subscribed = coalesce($6, subscribed)
       where id = $1 returning *`,
      [c.id, body.name ?? null, body.tags ? [...new Set(body.tags.map((t) => t.trim()))] : null, body.fields ?? null, body.human_takeover ?? null, body.subscribed ?? null],
    );
    // Taking over a conversation stops any flow the contact is in.
    if (body.human_takeover) {
      await q(`update flow_runs set status = 'cancelled' where contact_id = $1 and status in ('waiting_button','waiting_input','delayed')`, [c.id]);
    }
    await publish(c.workspace_id, { type: 'contact', contact: row });
    return row;
  });

  app.delete('/api/contacts/:id', auth, async (req) => {
    await q('delete from contacts where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    return { ok: true };
  });

  app.get('/api/contacts/:id/messages', auth, async (req, reply) => {
    const c = await own((req.params as any).id, ws(req));
    if (!c) return reply.code(404).send({ error: 'Contact not found' });
    const rows = await q('select * from messages where contact_id = $1 order by created_at desc limit 200', [c.id]);
    return rows.reverse();
  });

  app.post('/api/contacts/:id/read', auth, async (req) => {
    await q('update contacts set unread = 0 where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    return { ok: true };
  });

  /** Agent reply from the live inbox. */
  app.post('/api/contacts/:id/messages', { ...auth, ...limit(60, '1 minute') }, async (req, reply) => {
    const { text } = z.object({ text: z.string().min(1).max(2000) }).parse(req.body);
    const c = await own((req.params as any).id, ws(req));
    if (!c) return reply.code(404).send({ error: 'Contact not found' });
    try {
      return await deliver(c, { text }, { sender: 'agent' });
    } catch (e: any) {
      return reply.code(502).send({ error: e.message });
    }
  });

  app.post('/api/contacts/:id/start-flow', { ...auth, ...limit(30, '1 minute') }, async (req, reply) => {
    const { flowId } = z.object({ flowId: z.string().uuid() }).parse(req.body);
    const c = await own((req.params as any).id, ws(req));
    const f = await one('select id from flows where id = $1 and workspace_id = $2', [flowId, ws(req)]);
    if (!c || !f) return reply.code(404).send({ error: 'Not found' });
    await q('update contacts set human_takeover = false where id = $1', [c.id]);
    await startFlow(c.id, flowId);
    return { ok: true };
  });
}
