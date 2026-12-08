import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Channel, type Contact } from '../lib/api';
import { Avatar, ChannelDot, TagInput, channelLabel, timeAgo, fmt } from '../components/ui';
import { FieldsEditor } from './Inbox';

const PAGE = 50;

function toCsv(rows: Contact[]) {
  const fieldKeys = [...new Set(rows.flatMap((r) => Object.keys(r.fields ?? {})))];
  const head = ['name', 'username', 'channel', 'tags', 'subscribed', 'first_seen', ...fieldKeys];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [r.name, r.username, channelLabel(r.channel_type), r.tags.join('; '), r.subscribed ? 'yes' : 'no', r.created_at, ...fieldKeys.map((k) => r.fields?.[k])].map(esc).join(','),
  );
  return [head.join(','), ...lines].join('\n');
}

export default function Contacts() {
  const [rows, setRows] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [channel, setChannel] = useState('');
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [open, setOpen] = useState<Contact | null>(null);

  const query = (limit: number, offset: number) =>
    `/api/contacts?limit=${limit}&offset=${offset}${search ? `&search=${encodeURIComponent(search)}` : ''}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}${channel ? `&channel=${channel}` : ''}`;

  const load = () =>
    api(query(PAGE, page * PAGE)).then((r) => {
      setRows(r.contacts);
      setTotal(r.total);
    });

  useEffect(() => {
    load();
  }, [page, search, tag, channel]);
  useEffect(() => {
    api('/api/tags').then(setTags);
    api('/api/channels').then(setChannels);
  }, []);

  const exportCsv = async () => {
    const all: Contact[] = [];
    for (let off = 0; off < total; off += 200) all.push(...(await api(query(200, off))).contacts);
    const url = URL.createObjectURL(new Blob([toCsv(all)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `pingwell-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const patch = async (body: Partial<Contact>) => {
    if (!open) return;
    const row = await api(`/api/contacts/${open.id}`, { method: 'PATCH', body });
    const merged = { ...open, ...row };
    setOpen(merged);
    setRows((rs) => rs.map((r) => (r.id === row.id ? merged : r)));
    api('/api/tags').then(setTags);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Audience</div>
          <h1 style={{ marginTop: 8 }}>Contacts</h1>
          <p className="muted">
            <span className="num">{fmt(total)}</span> {total === 1 ? 'person' : 'people'}
            {tag || channel || search ? ' match these filters' : ' across all channels'}
          </p>
        </div>
        <button onClick={exportCsv} disabled={!total}>
          Export CSV
        </button>
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        <input
          className="grow"
          value={search}
          onChange={(e) => {
            setPage(0);
            setSearch(e.target.value);
          }}
          placeholder="Search name, username or field value…"
        />
        <select
          style={{ width: 200 }}
          value={tag}
          onChange={(e) => {
            setPage(0);
            setTag(e.target.value);
          }}
        >
          <option value="">All tags</option>
          {tags.map((t) => (
            <option key={t.tag} value={t.tag}>
              {t.tag} ({t.count})
            </option>
          ))}
        </select>
        <select
          style={{ width: 200 }}
          value={channel}
          onChange={(e) => {
            setPage(0);
            setChannel(e.target.value);
          }}
        >
          <option value="">All channels</option>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              {channelLabel(c.type)} · {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="table-card">
        {rows.length === 0 ? (
          <div className="empty">
            <h3>No contacts yet</h3>
            <p>People appear here the moment they message or comment.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Channel</th>
                <th>Tags</th>
                <th>Broadcasts</th>
                <th style={{ textAlign: 'right' }}>Last active</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => setOpen(c)}>
                  <td>
                    <div className="row">
                      <Avatar name={c.name ?? c.username} url={c.avatar_url} />
                      <div>
                        <div style={{ fontWeight: 500 }}>{c.name || 'Unknown'}</div>
                        {c.username && <div className="small muted">@{c.username}</div>}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="row small">
                      <ChannelDot type={c.channel_type} /> {c.channel_name}
                    </span>
                  </td>
                  <td>
                    <div className="row-wrap">
                      {c.tags.slice(0, 4).map((t) => (
                        <span key={t} className="tag">
                          {t}
                        </span>
                      ))}
                      {c.tags.length > 4 && <span className="small faint">+{c.tags.length - 4}</span>}
                    </div>
                  </td>
                  <td className="small">{c.subscribed ? <span className="badge ok">Subscribed</span> : <span className="badge">Off</span>}</td>
                  <td className="small muted" style={{ textAlign: 'right' }}>
                    {timeAgo(c.last_message_at ?? c.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {total > PAGE && (
        <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
          <span className="small muted num">
            {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {fmt(total)}
          </span>
          <button className="btn-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <button className="btn-sm" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      )}

      {open && (
        <>
          <div className="modal-back" style={{ background: 'rgba(0,0,0,.35)' }} onClick={() => setOpen(null)} />
          <aside className="drawer">
            <div className="row" style={{ padding: 20, borderBottom: '1px solid var(--line)' }}>
              <Avatar name={open.name ?? open.username} url={open.avatar_url} size="lg" />
              <div className="grow">
                <h2>{open.name || 'Unknown'}</h2>
                <div className="small muted">
                  {channelLabel(open.channel_type)} · {open.channel_name}
                </div>
              </div>
              <button className="btn-ghost icon-btn" onClick={() => setOpen(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div style={{ padding: 20 }} className="stack">
              <Link to={`/inbox/${open.id}`} className="btn" style={{ width: '100%', justifyContent: 'center' }}>
                Open conversation
              </Link>
              <div>
                <div className="eyebrow" style={{ marginBottom: 10 }}>
                  Tags
                </div>
                <TagInput tags={open.tags} suggestions={tags.map((t) => t.tag)} onChange={(t) => patch({ tags: t })} />
              </div>
              <div>
                <div className="eyebrow" style={{ marginBottom: 10 }}>
                  Fields
                </div>
                <FieldsEditor fields={open.fields} onChange={(f) => patch({ fields: f })} />
              </div>
              <label className="check">
                <input type="checkbox" checked={open.subscribed} onChange={(e) => patch({ subscribed: e.target.checked })} /> Receives broadcasts
              </label>
              <button
                className="btn-ghost btn-danger btn-sm"
                onClick={async () => {
                  if (!confirm('Delete this contact and their message history?')) return;
                  await api(`/api/contacts/${open.id}`, { method: 'DELETE' });
                  setOpen(null);
                  load();
                }}
              >
                Delete contact
              </button>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
