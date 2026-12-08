import { one, q } from '../db/index.js';
import { publish } from '../redis.js';
import { sendToChannel } from '../channels/index.js';
import type { ChannelRow, ContactRow, OutMessage } from './types.js';

const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function getChannel(id: string) {
  return one<ChannelRow>('select * from channels where id = $1', [id]);
}

export async function getContact(id: string) {
  return one<ContactRow>('select * from contacts where id = $1', [id]);
}

/** Replace {{first_name}}, {{name}}, {{username}} and {{field_key}} with contact data. */
export function renderText(text: string, contact: ContactRow) {
  const first = (contact.name ?? '').split(' ')[0] || 'there';
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => {
    if (key === 'first_name') return first;
    if (key === 'name') return contact.name ?? first;
    if (key === 'username') return contact.username ?? '';
    const k = key.startsWith('field.') ? key.slice(6) : key;
    return contact.fields?.[k] ?? '';
  });
}

/**
 * Send a message to a contact, record it, and push it to open dashboards.
 * Meta only allows free-form messages within 24h of the user's last message;
 * outside that window agent replies use the HUMAN_AGENT tag.
 */
export async function deliver(
  contact: ContactRow,
  msg: OutMessage,
  opts: { sender: 'bot' | 'agent'; commentId?: string; messageTag?: string } = { sender: 'bot' },
) {
  const channel = await getChannel(contact.channel_id);
  if (!channel) throw new Error('Channel missing');

  let messageTag = opts.messageTag;
  const isMeta = channel.type === 'messenger' || channel.type === 'instagram';
  const lastIn = contact.last_inbound_at ? new Date(contact.last_inbound_at).getTime() : 0;
  if (isMeta && !opts.commentId && !messageTag && Date.now() - lastIn > WINDOW_MS && opts.sender === 'agent') {
    messageTag = 'HUMAN_AGENT';
  }

  let status = 'sent';
  let error: string | null = null;
  try {
    await sendToChannel({ channel, externalId: contact.external_id, commentId: opts.commentId, messageTag }, msg);
  } catch (e: any) {
    status = 'failed';
    error = String(e.message ?? e).slice(0, 500);
  }

  const preview = msg.text ?? (msg.imageUrl ? '[image]' : '');
  const [row] = await q(
    `insert into messages (workspace_id, contact_id, direction, sender, text, payload, status, error)
     values ($1,$2,'out',$3,$4,$5,$6,$7) returning *`,
    [contact.workspace_id, contact.id, opts.sender, msg.text ?? null, { imageUrl: msg.imageUrl, buttons: msg.buttons }, status, error],
  );
  await q('update contacts set last_message_at = now(), last_message_preview = $2 where id = $1', [contact.id, preview.slice(0, 140)]);
  await publish(contact.workspace_id, { type: 'message', contactId: contact.id, message: row });

  if (status === 'failed') throw new Error(error ?? 'send failed');
  return row;
}
