import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, openEvents, type Contact, type Message } from '../lib/api';
import { Avatar, ChannelDot, Switch, TagInput, channelLabel, timeAgo, useToast } from '../components/ui';

type Filter = 'all' | 'unread' | 'human';

export default function Inbox() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [flows, setFlows] = useState<{ id: string; name: string }[]>([]);
  const [tagList, setTagList] = useState<string[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const idRef = useRef(id);
  idRef.current = id;

  const current = contacts.find((c) => c.id === id) ?? null;
  const [detail, setDetail] = useState<Contact | null>(null);
  const contact = current ?? detail;

  const loadList = () =>
    api(`/api/contacts?limit=100&inbox=${filter}${search ? `&search=${encodeURIComponent(search)}` : ''}`).then((r) => setContacts(r.contacts));

  const loadRef = useRef(loadList);
  loadRef.current = loadList;

  useEffect(() => {
    loadList();
  }, [filter, search]);

  useEffect(() => {
    api('/api/flows').then(setFlows);
    api('/api/tags').then((t) => setTagList(t.map((x: any) => x.tag)));
    return openEvents((e) => {
      if (e.type === 'contact') {
        setContacts((cs) => {
          const i = cs.findIndex((c) => c.id === e.contact.id);
          if (i === -1) return cs;
          const next = [...cs];
          next[i] = { ...next[i], ...e.contact };
          return next;
        });
        if (e.contact.id === idRef.current) setDetail((d) => (d ? { ...d, ...e.contact } : d));
      }
      if (e.type === 'message') {
        if (e.contactId === idRef.current) setMessages((m) => (m.some((x) => x.id === e.message.id) ? m : [...m, e.message]));
        // Re-sort the list so the newest conversation is on top (with the current filter).
        loadRef.current();
      }
    });
  }, []);

  useEffect(() => {
    if (!id) return;
    setMessages([]);
    api(`/api/contacts/${id}/messages`).then(setMessages);
    api(`/api/contacts/${id}`).then(setDetail);
    api(`/api/contacts/${id}/read`, { body: {} }).then(() => setContacts((cs) => cs.map((c) => (c.id === id ? { ...c, unread: 0 } : c))));
  }, [id]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages]);

  const patch = async (body: Partial<Contact>) => {
    if (!contact) return;
    const row = await api(`/api/contacts/${contact.id}`, { method: 'PATCH', body });
    setDetail((d) => (d ? { ...d, ...row } : d));
    setContacts((cs) => cs.map((c) => (c.id === row.id ? { ...c, ...row } : c)));
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || !contact) return;
    setSending(true);
    try {
      if (!contact.human_takeover) await patch({ human_takeover: true });
      await api(`/api/contacts/${contact.id}/messages`, { body: { text: draft } });
      setDraft('');
    } catch (err: any) {
      toast(err.message, true);
    } finally {
      setSending(false);
    }
  };

  const metaWindowClosed =
    contact && (contact.channel_type === 'messenger' || contact.channel_type === 'instagram') && (!contact.last_inbound_at || Date.now() - new Date(contact.last_inbound_at).getTime() > 24 * 3600 * 1000);

  return (
    <div className="inbox">
      <div className="conv-list">
        <div style={{ padding: 12, borderBottom: '1px solid var(--line)' }}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, username or field…" />
        </div>
        <div className="filters">
          {(['all', 'unread', 'human'] as Filter[]).map((f) => (
            <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f === 'unread' ? 'Unread' : 'Needs human'}
            </button>
          ))}
        </div>
        <div style={{ overflow: 'auto', flex: 1 }}>
          {contacts.length === 0 && <div className="empty small">No conversations here yet.</div>}
          {contacts.map((c) => (
            <div key={c.id} className={`conv ${c.id === id ? 'on' : ''}`} onClick={() => nav(`/inbox/${c.id}`)}>
              <Avatar name={c.name ?? c.username} url={c.avatar_url} />
              <div className="meta">
                <div className="name">
                  <ChannelDot type={c.channel_type} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || c.username || 'Unknown'}</span>
                  {c.human_takeover && <span className="badge danger" style={{ padding: '2px 5px' }}>Human</span>}
                  <span className="spacer" />
                  <span className="small faint">{timeAgo(c.last_message_at)}</span>
                </div>
                <div className="row">
                  <div className="preview grow">{c.last_message_preview || '—'}</div>
                  {c.unread > 0 && <span className="unread">{c.unread}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {contact ? (
        <div className="thread">
          <div className="thread-head">
            <Avatar name={contact.name ?? contact.username} url={contact.avatar_url} />
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{contact.name || contact.username || 'Unknown'}</div>
              <div className="small muted">
                {channelLabel(contact.channel_type)} · {contact.channel_name}
                {contact.username ? ` · @${contact.username}` : ''}
              </div>
            </div>
            <label className="row small" style={{ margin: 0 }} title="While on, flows and triggers ignore this contact">
              <Switch checked={contact.human_takeover} onChange={(v) => patch({ human_takeover: v })} />
              {contact.human_takeover ? 'You are handling this' : 'Automation on'}
            </label>
          </div>
          <div className="messages" ref={scroller}>
            {messages.map((m) =>
              m.payload?.comment ? (
                <div key={m.id} className="comment-chip">
                  💬 Commented on a post: {m.text}
                </div>
              ) : (
                <div key={m.id} className={`bubble ${m.direction} ${m.sender === 'agent' ? 'agent' : ''} ${m.status === 'failed' ? 'failed' : ''}`} title={new Date(m.created_at).toLocaleString()}>
                  {m.direction === 'out' && <div className="who">{m.sender === 'agent' ? 'You' : 'Bot'}</div>}
                  {m.payload?.imageUrl && <img src={m.payload.imageUrl} alt="" />}
                  {m.text}
                  {m.payload?.buttons?.length ? (
                    <div className="btns">
                      {m.payload.buttons.map((b) => (
                        <span key={b.payload}>{b.label}</span>
                      ))}
                    </div>
                  ) : null}
                  {m.status === 'failed' && <div className="small" style={{ color: 'var(--danger)', marginTop: 6 }}>Not delivered: {m.error}</div>}
                </div>
              ),
            )}
          </div>
          {metaWindowClosed && (
            <div className="small muted" style={{ padding: '6px 16px', borderTop: '1px solid var(--line)' }}>
              Over 24h since their last message — your reply goes out with Meta's human-agent tag (allowed up to 7 days).
            </div>
          )}
          <form className="composer" onSubmit={send}>
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Reply as a human… (Enter to send, Shift+Enter for a new line)"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button className="btn-primary" disabled={sending || !draft.trim()}>
              Send
            </button>
          </form>
        </div>
      ) : (
        <div className="thread">
          <div className="empty" style={{ margin: 'auto' }}>
            <h3>Pick a conversation</h3>
            <p>New messages appear here live.</p>
          </div>
        </div>
      )}

      <div className="side-panel">
        {contact && (
          <>
            <section>
              <div className="eyebrow" style={{ marginBottom: 10 }}>
                Tags
              </div>
              <TagInput tags={contact.tags} suggestions={tagList} onChange={(tags) => patch({ tags })} />
            </section>
            <section>
              <div className="eyebrow" style={{ marginBottom: 10 }}>
                Fields
              </div>
              <FieldsEditor fields={contact.fields} onChange={(fields) => patch({ fields })} />
            </section>
            <section>
              <div className="eyebrow" style={{ marginBottom: 10 }}>
                Send into a flow
              </div>
              <select
                value=""
                onChange={async (e) => {
                  if (!e.target.value) return;
                  await api(`/api/contacts/${contact.id}/start-flow`, { body: { flowId: e.target.value } });
                  toast('Flow started');
                }}
              >
                <option value="">Choose a flow…</option>
                {flows.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <div className="small faint" style={{ marginTop: 6 }}>
                Hands the chat back to automation.
              </div>
            </section>
            <section>
              <label className="check">
                <input type="checkbox" checked={contact.subscribed} onChange={(e) => patch({ subscribed: e.target.checked })} /> Receives broadcasts
              </label>
              <div className="small faint" style={{ marginTop: 10 }}>
                First seen {new Date(contact.created_at).toLocaleDateString()}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

export function FieldsEditor({ fields, onChange }: { fields: Record<string, string>; onChange: (f: Record<string, string>) => void }) {
  const [k, setK] = useState('');
  const [v, setV] = useState('');
  const entries = Object.entries(fields ?? {});
  return (
    <div>
      {entries.length > 0 && (
        <div className="kv" style={{ marginBottom: 10 }}>
          {entries.map(([key, val]) => (
            <FieldRow
              key={key}
              k={key}
              v={val}
              onSave={(nv) => onChange({ ...fields, [key]: nv })}
              onRemove={() => {
                const next = { ...fields };
                delete next[key];
                onChange(next);
              }}
            />
          ))}
        </div>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!k.trim()) return;
          onChange({ ...fields, [k.trim().replace(/[^\w]/g, '_').toLowerCase()]: v });
          setK('');
          setV('');
        }}
      >
        <input className="mono" value={k} onChange={(e) => setK(e.target.value)} placeholder="field" style={{ width: 90 }} />
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="value" />
        <button className="btn-sm">Add</button>
      </form>
    </div>
  );
}

function FieldRow({ k, v, onSave, onRemove }: { k: string; v: string; onSave: (v: string) => void; onRemove: () => void }) {
  const [val, setVal] = useState(v);
  useEffect(() => setVal(v), [v]);
  return (
    <>
      <span className="k">{k}</span>
      <input value={val} onChange={(e) => setVal(e.target.value)} onBlur={() => val !== v && onSave(val)} style={{ padding: '4px 8px', fontSize: 13 }} />
      <button className="btn-ghost icon-btn" onClick={onRemove} aria-label={`Remove ${k}`}>
        ✕
      </button>
    </>
  );
}
