import { config } from '../config.js';
import type { OutMessage, SendTarget } from '../engine/types.js';

const BASE = 'https://api.telegram.org';

export async function tg(token: string, method: string, body: Record<string, unknown> = {}) {
  const res = await fetch(`${BASE}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result;
}

export async function sendTelegram(target: SendTarget, msg: OutMessage) {
  const token = target.channel.credentials.botToken as string;
  const reply_markup = msg.buttons?.length
    ? { inline_keyboard: msg.buttons.map((b) => [{ text: b.label, callback_data: b.payload.slice(0, 64) }]) }
    : undefined;

  if (msg.imageUrl) {
    const r = await tg(token, 'sendPhoto', {
      chat_id: target.externalId,
      photo: msg.imageUrl,
      caption: msg.text?.slice(0, 1024),
      reply_markup,
    });
    return { id: String(r.message_id) };
  }
  const r = await tg(token, 'sendMessage', { chat_id: target.externalId, text: msg.text ?? '', reply_markup });
  return { id: String(r.message_id) };
}

/** Verify a bot token and point its webhook at this server. */
export async function connectTelegramBot(token: string, channelId: string, secret: string) {
  await tg(token, 'setWebhook', {
    url: `${config.publicUrl}/webhooks/telegram/${channelId}`,
    secret_token: secret,
    allowed_updates: ['message', 'callback_query'],
  });
}

export async function getTelegramBot(token: string) {
  return (await tg(token, 'getMe')) as { id: number; username: string; first_name: string };
}

export type TelegramInbound = {
  externalId: string;
  name: string;
  username?: string;
  text?: string;
  payload?: string;
};

/** Normalise a Telegram update into an inbound event (private chats only). */
export function parseTelegramUpdate(update: any): { inbound?: TelegramInbound; callbackId?: string } {
  if (update.callback_query) {
    const cq = update.callback_query;
    if (cq.message?.chat?.type && cq.message.chat.type !== 'private') return {};
    return {
      callbackId: cq.id,
      inbound: {
        externalId: String(cq.message?.chat?.id ?? cq.from.id),
        name: [cq.from.first_name, cq.from.last_name].filter(Boolean).join(' '),
        username: cq.from.username,
        payload: cq.data,
      },
    };
  }
  const m = update.message;
  if (!m || m.chat?.type !== 'private') return {};
  return {
    inbound: {
      externalId: String(m.chat.id),
      name: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' '),
      username: m.from?.username,
      text: m.text ?? m.caption ?? (m.photo ? '[photo]' : m.sticker ? '[sticker]' : m.voice ? '[voice note]' : '[attachment]'),
    },
  };
}
