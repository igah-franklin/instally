import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { one, q } from '../db/index.js';
import { ws } from './auth.js';

const graphSchema = z.object({
  nodes: z.array(z.object({ id: z.string(), type: z.string(), data: z.any(), position: z.any().optional() }).passthrough()),
  edges: z.array(z.object({ id: z.string(), source: z.string(), target: z.string(), sourceHandle: z.string().nullish() }).passthrough()),
});

const triggerSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['keyword', 'comment', 'welcome', 'default']),
  channel_id: z.string().uuid().nullable().optional(),
  active: z.boolean().default(true),
  config: z
    .object({
      keywords: z.array(z.string()).optional(),
      match: z.enum(['exact', 'contains']).optional(),
      postIds: z.array(z.string()).optional(),
      publicReplies: z.array(z.string()).optional(),
    })
    .default({}),
});

const STARTER_GRAPH = {
  nodes: [
    { id: 'start', type: 'start', position: { x: 60, y: 160 }, data: {} },
    { id: 'm1', type: 'message', position: { x: 340, y: 120 }, data: { text: 'Hey {{first_name}} 👋 Thanks for reaching out!', buttons: [] } },
  ],
  edges: [{ id: 'e-start-m1', source: 'start', target: 'm1', sourceHandle: 'next' }],
};

export async function flowRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  app.get('/api/flows', auth, async (req) => {
    return q(
      `select f.id, f.name, f.active, f.runs, f.created_at, f.updated_at,
         coalesce(json_agg(json_build_object('type', t.type, 'keywords', t.config->'keywords')) filter (where t.id is not null), '[]') as triggers
       from flows f left join triggers t on t.flow_id = f.id
       where f.workspace_id = $1 group by f.id order by f.updated_at desc`,
      [ws(req)],
    );
  });

  app.post('/api/flows', auth, async (req) => {
    const { name } = z.object({ name: z.string().min(1).max(120) }).parse(req.body);
    const [row] = await q('insert into flows (workspace_id, name, graph) values ($1,$2,$3) returning *', [ws(req), name, STARTER_GRAPH]);
    return row;
  });

  app.get('/api/flows/:id', auth, async (req, reply) => {
    const flow = await one('select * from flows where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    if (!flow) return reply.code(404).send({ error: 'Flow not found' });
    const triggers = await q('select * from triggers where flow_id = $1 order by created_at', [flow.id]);
    return { ...flow, triggers };
  });

  app.put('/api/flows/:id', auth, async (req, reply) => {
    const body = z
      .object({ name: z.string().min(1).max(120).optional(), graph: graphSchema.optional(), active: z.boolean().optional() })
      .parse(req.body);
    const [row] = await q(
      `update flows set name = coalesce($3, name), graph = coalesce($4, graph), active = coalesce($5, active), updated_at = now()
       where id = $1 and workspace_id = $2 returning *`,
      [(req.params as any).id, ws(req), body.name ?? null, body.graph ? JSON.stringify(body.graph) : null, body.active ?? null],
    );
    if (!row) return reply.code(404).send({ error: 'Flow not found' });
    return row;
  });

  app.post('/api/flows/:id/duplicate', auth, async (req, reply) => {
    const src = await one('select * from flows where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    if (!src) return reply.code(404).send({ error: 'Flow not found' });
    const [row] = await q('insert into flows (workspace_id, name, graph) values ($1,$2,$3) returning *', [ws(req), `${src.name} (copy)`, src.graph]);
    return row;
  });

  app.delete('/api/flows/:id', auth, async (req) => {
    await q('delete from flows where id = $1 and workspace_id = $2', [(req.params as any).id, ws(req)]);
    return { ok: true };
  });

  /** Replace all triggers of a flow in one go (what the builder's trigger panel saves). */
  app.put('/api/flows/:id/triggers', auth, async (req, reply) => {
    const flowId = (req.params as any).id;
    const triggers = z.array(triggerSchema).parse(req.body);
    const flow = await one('select id from flows where id = $1 and workspace_id = $2', [flowId, ws(req)]);
    if (!flow) return reply.code(404).send({ error: 'Flow not found' });
    for (const t of triggers) {
      if (t.channel_id && !(await one('select 1 from channels where id = $1 and workspace_id = $2', [t.channel_id, ws(req)]))) {
        return reply.code(400).send({ error: 'Unknown channel' });
      }
    }
    await q('delete from triggers where flow_id = $1', [flowId]);
    for (const t of triggers) {
      await q('insert into triggers (workspace_id, flow_id, channel_id, type, config, active) values ($1,$2,$3,$4,$5,$6)', [
        ws(req),
        flowId,
        t.channel_id ?? null,
        t.type,
        t.config,
        t.active,
      ]);
    }
    return q('select * from triggers where flow_id = $1 order by created_at', [flowId]);
  });
}
