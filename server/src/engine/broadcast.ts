import { one, q } from '../db/index.js';
import { enqueue } from '../queue.js';
import { deliver, getContact, renderText } from './outbox.js';
import { startFlow } from './runner.js';

type BroadcastRow = {
  id: string;
  workspace_id: string;
  channel_id: string;
  text: string | null;
  flow_id: string | null;
  tags: string[];
  match_all_tags: boolean;
  only_recent: boolean;
  message_tag: string | null;
  status: string;
};

/** SQL for the audience of a broadcast; shared by the estimate and the send. */
export function audienceQuery(b: Pick<BroadcastRow, 'workspace_id' | 'channel_id' | 'tags' | 'match_all_tags' | 'only_recent'>) {
  const params: unknown[] = [b.workspace_id, b.channel_id];
  let where = 'workspace_id = $1 and channel_id = $2 and subscribed';
  if (b.tags?.length) {
    params.push(b.tags);
    where += b.match_all_tags ? ` and tags @> $${params.length}` : ` and tags && $${params.length}`;
  }
  if (b.only_recent) where += ` and last_inbound_at > now() - interval '24 hours'`;
  return { where, params };
}

export async function estimateAudience(b: Parameters<typeof audienceQuery>[0]) {
  const { where, params } = audienceQuery(b);
  const r = await one<{ n: string }>(`select count(*) as n from contacts where ${where}`, params);
  return Number(r?.n ?? 0);
}

/** Fan out one job per contact; BullMQ's rate limiter paces the sends. */
export async function launchBroadcast(broadcastId: string) {
  const b = await one<BroadcastRow>('select * from broadcasts where id = $1', [broadcastId]);
  if (!b || !['draft', 'scheduled'].includes(b.status)) return;
  const { where, params } = audienceQuery(b);
  const contacts = await q<{ id: string }>(`select id from contacts where ${where}`, params);
  await q(`update broadcasts set status = $2, total = $3, sent = 0, failed = 0 where id = $1`, [
    b.id,
    contacts.length ? 'sending' : 'sent',
    contacts.length,
  ]);
  for (const c of contacts) {
    await enqueue({ kind: 'broadcast-send', broadcastId: b.id, contactId: c.id }, { jobId: `bc-${b.id}-${c.id}` });
  }
}

export async function sendBroadcastTo(broadcastId: string, contactId: string) {
  const b = await one<BroadcastRow>('select * from broadcasts where id = $1', [broadcastId]);
  const contact = await getContact(contactId);
  if (!b || !contact || b.status !== 'sending') return;
  let ok = true;
  try {
    if (b.flow_id) await startFlow(contact.id, b.flow_id);
    else await deliver(contact, { text: renderText(b.text ?? '', contact) }, { sender: 'bot', messageTag: b.message_tag ?? undefined });
  } catch {
    ok = false;
  }
  await q(
    `update broadcasts set sent = sent + $2, failed = failed + $3,
       status = case when sent + failed + 1 >= total then 'sent' else status end
     where id = $1`,
    [b.id, ok ? 1 : 0, ok ? 0 : 1],
  );
}
