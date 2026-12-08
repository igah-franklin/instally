const TOKEN_KEY = 'pingwell_token';

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
export const setToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
};

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: any = {}) {
    super(message);
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: {
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    setToken(null);
    window.location.href = '/login';
  }
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data);
  return data as T;
}

/** Live updates from the server (new messages, contact changes). */
export function openEvents(onEvent: (e: any) => void) {
  const token = getToken();
  if (!token) return () => {};
  let es: EventSource | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout>;
  const connect = () => {
    es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    es.onmessage = (m) => {
      try {
        onEvent(JSON.parse(m.data));
      } catch {}
    };
    es.onerror = () => {
      es?.close();
      if (!closed) retry = setTimeout(connect, 3000);
    };
  };
  connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    es?.close();
  };
}

export type Channel = { id: string; type: 'telegram' | 'messenger' | 'instagram' | 'sandbox'; name: string; external_id: string; status: string; username?: string; picture?: string };
export type Contact = {
  id: string;
  channel_id: string;
  channel_type: Channel['type'];
  channel_name: string;
  external_id: string;
  name: string | null;
  username: string | null;
  avatar_url: string | null;
  tags: string[];
  fields: Record<string, string>;
  subscribed: boolean;
  human_takeover: boolean;
  unread: number;
  last_message_at: string | null;
  last_inbound_at: string | null;
  last_message_preview: string | null;
  created_at: string;
};
export type Message = {
  id: string;
  contact_id: string;
  direction: 'in' | 'out';
  sender: 'contact' | 'bot' | 'agent';
  text: string | null;
  payload: { buttons?: { label: string; payload: string }[]; imageUrl?: string; payload?: string; comment?: { id: string; postId?: string } };
  status: string;
  error: string | null;
  created_at: string;
};
