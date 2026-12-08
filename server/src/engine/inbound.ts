import { one, q } from '../db/index.js';
import { publish, redis } from '../redis.js';
import { fetchMetaProfile, replyToComment } from '../channels/meta.js';
import { handleButton, handleTextReply, startFlow } from './runner.js';
import type { ChannelRow, ContactRow } from './types.js';

type TriggerRow = {
  id: string;
  flow_id: string;
  channel_id: string | null;
  type: 'keyword' | 'comment' | 'welcome' | 'default';
  config: {
    keywords?: string[];
    match?: 'exact' | 'contains';
    postIds?: string[];
    publicReplies?: string[];
  };
};

async function activeTriggers(channel: ChannelRow, type: TriggerRow['type']) {
  return q<TriggerRow>(
    `select t.* from triggers t join flows f on f.id = t.flow_id
     where t.workspace_id = $1 and t.type = $2 and t.active and f.active
       and (t.channel_id is null or t.channel_id = $3)
     order by t.created_at`,
    [channel.workspace_id, type, channel.id],
  );
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();

export function keywordMatches(text: string, keywords: string[] = [], mode: 'exact' | 'contains' = 'contains') {
  const t = norm(text);
  return keywords.some((k) => {
    const kw = norm(k);
    if (!kw) return false;
    if (mode === 'exact') return t === kw;
    // whole-word match so "hi" doesn't fire on "this"
    return new RegExp(`(^|[^\\p{L}\\p{N}])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(t);
  });
}

async function fire(trigger: TriggerRow, contactId: string, context = {}) {
  await q('update triggers set fired = fired + 1 where id = $1', [trigger.id]);
  await startFlow(contactId, trigger.flow_id, context);
}

export async function upsertContact(
  channel: ChannelRow,
  externalId: string,
  profile: { name?: string; username?: string; avatar?: string } = {},
): Promise<{ contact: ContactRow; isNew: boolean }> {
  const existing = await one<ContactRow>('select * from contacts where channel_id = $1 and external_id = $2', [channel.id, externalId]);
  if (existing) {
    if ((!existing.name && profile.name) || (profile.username && profile.username !== existing.username)) {
      const [row] = await q<ContactRow>(
        'update contacts set name = coalesce(name, $2), username = coalesce($3, username), avatar_url = coalesce(avatar_url, $4) where id = $1 returning *',
        [existing.id, profile.name || null, profile.username || null, profile.avatar || null],
      );
      return { contact: row, isNew: false };
    }
    return { contact: existing, isNew: false };
  }

  if ((channel.type === 'messenger' || channel.type === 'instagram') && !profile.name) {
    const p = await fetchMetaProfile(channel, externalId);
    if (p) profile = { ...p, ...profile, name: p.name || profile.name };
  }
  const [row] = await q<ContactRow>(
    `insert into contacts (workspace_id, channel_id, external_id, name, username, avatar_url)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (channel_id, external_id) do update set name = coalesce(contacts.name, excluded.name)
     returning *, (xmax = 0) as inserted`,
    [channel.workspace_id, channel.id, externalId, profile.name || null, profile.username || null, profile.avatar || null],
  );
  const isNew = Boolean((row as any).inserted);
  delete (row as any).inserted;
  if (isNew) await publish(channel.workspace_id, { type: 'contact', contact: row });
  return { contact: row, isNew };
}

/** An incoming direct message (or button tap) on any channel. */
export async function handleInboundMessage(
  channel: ChannelRow,
  input: { externalId: string; name?: string; username?: string; avatar?: string; text?: string; payload?: string },
) {
  const { contact, isNew } = await upsertContact(channel, input.externalId, input);

  const [msg] = await q(
    `insert into messages (workspace_id, contact_id, direction, sender, text, payload)
     values ($1,$2,'in','contact',$3,$4) returning *`,
    [channel.workspace_id, contact.id, input.text ?? null, input.payload ? { payload: input.payload } : {}],
  );
  const [updated] = await q<ContactRow>(
    `update contacts set last_inbound_at = now(), last_message_at = now(), unread = unread + 1,
       last_message_preview = $2 where id = $1 returning *`,
    [contact.id, (input.text ?? '').slice(0, 140)],
  );
  await publish(channel.workspace_id, { type: 'message', contactId: contact.id, message: msg });
  await publish(channel.workspace_id, { type: 'contact', contact: updated });

  if (updated.human_takeover) return; // an agent is handling this conversation

  if (input.payload && (await handleButton(contact.id, input.payload))) return;

  const text = input.text ?? '';
  const isStart = channel.type === 'telegram' && text.trim().startsWith('/start');

  if (text && !isStart && (await handleTextReply(contact.id, text))) return;

  if (text && !isStart) {
    for (const t of await activeTriggers(channel, 'keyword')) {
      if (keywordMatches(text, t.config.keywords, t.config.match)) return fire(t, contact.id);
    }
  }

  if (isNew || isStart) {
    const [welcome] = await activeTriggers(channel, 'welcome');
    if (welcome) return fire(welcome, contact.id);
  }

  const [fallback] = await activeTriggers(channel, 'default');
  if (fallback && text && !isStart) {
    // Don't answer every single message with the default reply: once per 6 hours per contact.
    const fresh = await redis.set(`pw:default:${contact.id}`, '1', 'EX', 6 * 3600, 'NX');
    if (fresh) return fire(fallback, contact.id);
  }
}

/** A new comment on a Facebook Page post or an Instagram post/reel. */
export async function handleComment(
  channel: ChannelRow,
  input: { userId: string; userName?: string; commentId: string; postId?: string; text: string },
) {
  for (const t of await activeTriggers(channel, 'comment')) {
    const posts = (t.config.postIds ?? []).map((p) => p.trim()).filter(Boolean);
    if (posts.length && !posts.some((p) => input.postId === p || input.postId?.endsWith(`_${p}`))) continue;
    const kws = (t.config.keywords ?? []).filter((k) => k.trim());
    if (kws.length && !keywordMatches(input.text, kws, t.config.match)) continue;

    // One automated reply per person per post per trigger.
    const key = `pw:cmt:${t.id}:${input.userId}:${input.postId ?? 'any'}`;
    if (!(await redis.set(key, '1', 'EX', 30 * 24 * 3600, 'NX'))) return;

    const { contact } = await upsertContact(channel, input.userId, {
      name: channel.type === 'messenger' ? input.userName : undefined,
      username: channel.type === 'instagram' ? input.userName : undefined,
    });
    await q(
      `insert into messages (workspace_id, contact_id, direction, sender, text, payload)
       values ($1,$2,'in','contact',$3,$4)`,
      [channel.workspace_id, contact.id, input.text, { comment: { id: input.commentId, postId: input.postId } }],
    );

    const replies = (t.config.publicReplies ?? []).filter((r) => r.trim());
    if (replies.length && channel.type !== 'sandbox') {
      const reply = replies[Math.floor(Math.random() * replies.length)];
      replyToComment(channel, input.commentId, reply).catch((e) => console.error('Public reply failed:', e.message));
    }
    return fire(t, contact.id, { commentId: channel.type === 'sandbox' ? undefined : input.commentId });
  }
}
