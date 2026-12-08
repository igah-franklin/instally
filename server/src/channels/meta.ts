import crypto from 'node:crypto';
import { config } from '../config.js';
import type { ChannelRow, OutMessage, SendTarget } from '../engine/types.js';

const graphBase = () => `https://graph.facebook.com/${config.meta.graphVersion}`;

export async function graph(
  path: string,
  opts: { method?: 'GET' | 'POST' | 'DELETE'; token?: string; params?: Record<string, string>; body?: unknown } = {},
) {
  const url = new URL(`${graphBase()}/${path.replace(/^\//, '')}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  if (opts.token) url.searchParams.set('access_token', opts.token);
  const res = await fetch(url, {
    method: opts.method ?? 'GET',
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Meta ${path}: ${json.error?.message ?? res.status}`);
  return json;
}

/** Page id + page token used to talk to either a Facebook Page or its linked Instagram account. */
function pageCreds(channel: ChannelRow) {
  const pageId = channel.type === 'instagram' ? channel.credentials.pageId : channel.external_id;
  return { pageId: pageId as string, token: channel.credentials.pageToken as string };
}

export async function sendMeta(target: SendTarget, msg: OutMessage) {
  const { pageId, token } = pageCreds(target.channel);
  const recipient = target.commentId ? { comment_id: target.commentId } : { id: target.externalId };
  const envelope = (message: unknown) => ({
    recipient,
    messaging_type: target.messageTag ? 'MESSAGE_TAG' : 'RESPONSE',
    ...(target.messageTag ? { tag: target.messageTag } : {}),
    message,
  });

  let lastId: string | undefined;
  if (msg.imageUrl) {
    const r = await graph(`${pageId}/messages`, {
      method: 'POST',
      token,
      body: envelope({ attachment: { type: 'image', payload: { url: msg.imageUrl, is_reusable: true } } }),
    });
    lastId = r.message_id;
    // A comment can only be private-replied to once; follow-ups go to the user id.
    if (target.commentId && r.recipient_id) {
      Object.assign(recipient, { id: r.recipient_id });
      delete (recipient as any).comment_id;
    }
  }
  if (msg.text || msg.buttons?.length) {
    const message: any = { text: msg.text || ' ' };
    if (msg.buttons?.length) {
      message.quick_replies = msg.buttons.slice(0, 13).map((b) => ({
        content_type: 'text',
        title: b.label.slice(0, 20),
        payload: b.payload,
      }));
    }
    const r = await graph(`${pageId}/messages`, { method: 'POST', token, body: envelope(message) });
    lastId = r.message_id;
  }
  return { id: lastId };
}

export async function replyToComment(channel: ChannelRow, commentId: string, text: string) {
  if (config.dryRun) return void console.log(`[dry-run] ${channel.type} public reply on ${commentId}: ${text}`);
  const { token } = pageCreds(channel);
  const edge = channel.type === 'instagram' ? 'replies' : 'comments';
  await graph(`${commentId}/${edge}`, { method: 'POST', token, body: { message: text } });
}

export async function fetchMetaProfile(channel: ChannelRow, userId: string) {
  const { token } = pageCreds(channel);
  try {
    if (channel.type === 'instagram') {
      const p = await graph(userId, { token, params: { fields: 'name,username,profile_pic' } });
      return { name: p.name || p.username, username: p.username, avatar: p.profile_pic };
    }
    const p = await graph(userId, { token, params: { fields: 'first_name,last_name,profile_pic' } });
    return { name: [p.first_name, p.last_name].filter(Boolean).join(' '), avatar: p.profile_pic };
  } catch {
    return null;
  }
}

/** Live check that an Instagram user follows the business account. Any failure counts as not following. */
export async function followsInstagramAccount(channel: ChannelRow, userId: string) {
  const { token } = pageCreds(channel);
  try {
    const p = await graph(userId, { token, params: { fields: 'is_user_follow_business' } });
    return p.is_user_follow_business === true;
  } catch (e: any) {
    console.error('Follow check failed:', e.message);
    return false;
  }
}

// ─── OAuth (Facebook Login for Business) ───────────────────────────────

export const META_SCOPES = [
  'pages_show_list',
  'pages_messaging',
  'pages_manage_metadata',
  'pages_read_engagement',
  'pages_manage_engagement',
  'business_management',
  'instagram_basic',
  'instagram_manage_messages',
  'instagram_manage_comments',
];

export const metaRedirectUri = () => `${config.publicUrl}/api/meta/callback`;

export function metaLoginUrl(state: string) {
  const u = new URL(`https://www.facebook.com/${config.meta.graphVersion}/dialog/oauth`);
  u.searchParams.set('client_id', config.meta.appId);
  u.searchParams.set('redirect_uri', metaRedirectUri());
  u.searchParams.set('state', state);
  if (config.meta.configId) {
    u.searchParams.set('config_id', config.meta.configId);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('override_default_response_type', 'true');
  } else {
    u.searchParams.set('scope', META_SCOPES.join(','));
  }
  return u.toString();
}

export type MetaPage = {
  id: string;
  name: string;
  access_token: string;
  picture?: string;
  instagram?: { id: string; username: string; picture?: string } | null;
};

export async function exchangeCodeForPages(code: string): Promise<MetaPage[]> {
  const short = await graph('oauth/access_token', {
    params: {
      client_id: config.meta.appId,
      client_secret: config.meta.appSecret,
      redirect_uri: metaRedirectUri(),
      code,
    },
  });
  const long = await graph('oauth/access_token', {
    params: {
      grant_type: 'fb_exchange_token',
      client_id: config.meta.appId,
      client_secret: config.meta.appSecret,
      fb_exchange_token: short.access_token,
    },
  });
  // Page tokens fetched with a long-lived user token do not expire.
  const res = await graph('me/accounts', {
    token: long.access_token,
    params: {
      fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}',
      limit: '100',
    },
  });
  return (res.data ?? []).map((p: any) => ({
    id: p.id,
    name: p.name,
    access_token: p.access_token,
    picture: p.picture?.data?.url,
    instagram: p.instagram_business_account
      ? {
          id: p.instagram_business_account.id,
          username: p.instagram_business_account.username,
          picture: p.instagram_business_account.profile_picture_url,
        }
      : null,
  }));
}

/** Subscribe our app to a Page's webhooks (messages, button taps and comments). */
export async function subscribePage(pageId: string, pageToken: string) {
  await graph(`${pageId}/subscribed_apps`, {
    method: 'POST',
    token: pageToken,
    params: { subscribed_fields: 'messages,messaging_postbacks,feed' },
  });
}

export function verifyMetaSignature(rawBody: string, header: string | undefined) {
  if (!config.meta.appSecret) return !config.isProd; // allow unsigned only in development
  if (!header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', config.meta.appSecret).update(rawBody).digest('hex');
  const got = header.slice(7);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

// ─── Webhook parsing ───────────────────────────────────────────────────

export type MetaEvent =
  | { kind: 'message'; platform: 'messenger' | 'instagram'; accountId: string; userId: string; text?: string; payload?: string }
  | {
      kind: 'comment';
      platform: 'messenger' | 'instagram';
      accountId: string;
      userId: string;
      userName?: string;
      commentId: string;
      postId?: string;
      text: string;
    };

export function parseMetaWebhook(body: any): MetaEvent[] {
  const platform = body.object === 'instagram' ? 'instagram' : body.object === 'page' ? 'messenger' : null;
  if (!platform) return [];
  const out: MetaEvent[] = [];

  for (const entry of body.entry ?? []) {
    const accountId = String(entry.id);

    for (const m of entry.messaging ?? []) {
      const userId = String(m.sender?.id ?? '');
      if (!userId || userId === accountId) continue; // our own echo
      if (m.message?.is_echo) continue;
      if (m.message) {
        const att = m.message.attachments?.[0]?.type;
        out.push({
          kind: 'message',
          platform,
          accountId,
          userId,
          text: m.message.text ?? (att ? `[${att}]` : undefined),
          payload: m.message.quick_reply?.payload,
        });
      } else if (m.postback) {
        out.push({ kind: 'message', platform, accountId, userId, text: m.postback.title, payload: m.postback.payload });
      }
    }

    for (const c of entry.changes ?? []) {
      const v = c.value ?? {};
      if (platform === 'messenger' && c.field === 'feed' && v.item === 'comment' && v.verb === 'add') {
        const userId = String(v.from?.id ?? '');
        if (!userId || userId === accountId) continue;
        out.push({
          kind: 'comment',
          platform,
          accountId,
          userId,
          userName: v.from?.name,
          commentId: String(v.comment_id),
          postId: v.post_id ? String(v.post_id) : undefined,
          text: v.message ?? '',
        });
      }
      if (platform === 'instagram' && c.field === 'comments') {
        const userId = String(v.from?.id ?? '');
        if (!userId || userId === accountId) continue;
        out.push({
          kind: 'comment',
          platform,
          accountId,
          userId,
          userName: v.from?.username,
          commentId: String(v.id),
          postId: v.media?.id ? String(v.media.id) : undefined,
          text: v.text ?? '',
        });
      }
    }
  }
  return out;
}
