import { useEffect, useState } from 'react';
import { api, type Channel } from '../lib/api';
import { ChannelDot, Modal, TagInput, channelLabel, fmt, useToast } from '../components/ui';

type Broadcast = {
  id: string;
  name: string;
  channel_name: string;
  channel_type: Channel['type'];
  text: string | null;
  flow_name: string | null;
  tags: string[];
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
  scheduled_at: string | null;
  total: number;
  sent: number;
  failed: number;
  created_at: string;
};

const STATUS_CLASS: Record<Broadcast['status'], string> = { draft: '', scheduled: 'primary', sending: 'primary', sent: 'ok', failed: 'danger' };

export default function Broadcasts() {
  const [rows, setRows] = useState<Broadcast[]>([]);
  const [creating, setCreating] = useState(false);

  const load = () => api('/api/broadcasts').then(setRows);
  useEffect(() => {
    load();
    // Keep progress bars moving while something is sending.
    const t = setInterval(() => setRows((r) => (r.some((b) => b.status === 'sending' || b.status === 'scheduled') ? (load(), r) : r)), 3000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Outreach</div>
          <h1 style={{ marginTop: 8 }}>Broadcasts</h1>
          <p className="muted">Message a segment of your contacts at once, now or on a schedule.</p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}>
          New broadcast
        </button>
      </div>

      <div className="table-card">
        {rows.length === 0 ? (
          <div className="empty">
            <h3>No broadcasts yet</h3>
            <p>Announce a sale, a new drop, or an event to everyone tagged for it.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Channel</th>
                <th>Audience</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Delivered</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td>
                    <div style={{ fontWeight: 500 }}>{b.name}</div>
                    <div className="small muted" style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {b.flow_name ? `Starts flow: ${b.flow_name}` : b.text}
                    </div>
                  </td>
                  <td>
                    <span className="row small">
                      <ChannelDot type={b.channel_type} /> {b.channel_name}
                    </span>
                  </td>
                  <td className="small">{b.tags.length ? b.tags.join(', ') : <span className="muted">Everyone subscribed</span>}</td>
                  <td>
                    <span className={`badge ${STATUS_CLASS[b.status]}`}>{b.status}</span>
                    {b.status === 'scheduled' && b.scheduled_at && <div className="small muted">{new Date(b.scheduled_at).toLocaleString()}</div>}
                  </td>
                  <td className="num" style={{ textAlign: 'right' }}>
                    {b.status === 'draft' ? '—' : `${fmt(b.sent)} / ${fmt(b.total)}`}
                    {b.failed > 0 && <div className="small" style={{ color: 'var(--danger)' }}>{fmt(b.failed)} failed</div>}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {b.status === 'draft' && (
                      <button
                        className="btn-sm btn-primary"
                        onClick={async () => {
                          await api(`/api/broadcasts/${b.id}/send`, { body: {} });
                          load();
                        }}
                      >
                        Send
                      </button>
                    )}{' '}
                    {b.status !== 'sending' && (
                      <button
                        className="btn-ghost btn-sm btn-danger"
                        onClick={async () => {
                          if (!confirm(b.status === 'scheduled' ? 'Cancel this scheduled broadcast?' : 'Delete this broadcast?')) return;
                          await api(`/api/broadcasts/${b.id}`, { method: 'DELETE' });
                          load();
                        }}
                      >
                        {b.status === 'scheduled' ? 'Cancel' : 'Delete'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creating && (
        <NewBroadcast
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function NewBroadcast({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [flows, setFlows] = useState<{ id: string; name: string }[]>([]);
  const [tagList, setTagList] = useState<string[]>([]);
  const [f, setF] = useState({
    name: '',
    channel_id: '',
    mode: 'text' as 'text' | 'flow',
    text: '',
    flow_id: '',
    tags: [] as string[],
    match_all_tags: false,
    only_recent: true,
    message_tag: '',
    when: 'now' as 'now' | 'later',
    scheduled_at: '',
  });
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/channels').then((cs: Channel[]) => {
      setChannels(cs);
      const first = cs.find((c) => c.type !== 'sandbox') ?? cs[0];
      if (first) setF((x) => ({ ...x, channel_id: first.id }));
    });
    api('/api/flows').then(setFlows);
    api('/api/tags').then((t) => setTagList(t.map((x: any) => x.tag)));
  }, []);

  const channel = channels.find((c) => c.id === f.channel_id);
  const isMeta = channel?.type === 'messenger' || channel?.type === 'instagram';
  const onlyRecent = isMeta && !f.message_tag ? true : isMeta ? f.only_recent : false;

  useEffect(() => {
    if (!f.channel_id) return;
    api('/api/broadcasts/estimate', { body: { channel_id: f.channel_id, tags: f.tags, match_all_tags: f.match_all_tags, only_recent: onlyRecent } })
      .then((r) => setCount(r.count))
      .catch(() => setCount(null));
  }, [f.channel_id, f.tags, f.match_all_tags, onlyRecent]);

  const submit = async (send: boolean) => {
    setError('');
    setBusy(true);
    try {
      const b = await api('/api/broadcasts', {
        body: {
          name: f.name || 'Untitled broadcast',
          channel_id: f.channel_id,
          text: f.mode === 'text' ? f.text : null,
          flow_id: f.mode === 'flow' ? f.flow_id || null : null,
          tags: f.tags,
          match_all_tags: f.match_all_tags,
          only_recent: onlyRecent,
          message_tag: isMeta && f.message_tag ? f.message_tag : null,
          scheduled_at: f.when === 'later' && f.scheduled_at ? new Date(f.scheduled_at).toISOString() : null,
        },
      });
      if (send) {
        const r = await api(`/api/broadcasts/${b.id}/send`, { body: {} });
        toast(r.scheduled ? 'Broadcast scheduled' : 'Broadcast is sending');
      } else toast('Draft saved');
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New broadcast"
      onClose={onClose}
      footer={
        <>
          <span className="grow small muted">
            {count !== null && (
              <>
                Reaches <span className="num" style={{ color: 'var(--primary)' }}>{fmt(count)}</span> {count === 1 ? 'contact' : 'contacts'}
              </>
            )}
          </span>
          <button onClick={() => submit(false)} disabled={busy}>
            Save draft
          </button>
          <button className="btn-primary" onClick={() => submit(true)} disabled={busy || !count || (f.when === 'later' && !f.scheduled_at)}>
            {f.when === 'later' ? 'Schedule' : 'Send now'}
          </button>
        </>
      }
    >
      <div className="field">
        <label>Name (only you see this)</label>
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="December sale" autoFocus />
      </div>
      <div className="field">
        <label>Channel</label>
        <select value={f.channel_id} onChange={(e) => setF({ ...f, channel_id: e.target.value })}>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              {channelLabel(c.type)} · {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Send</label>
        <div className="row" style={{ marginBottom: 8 }}>
          <label className="check">
            <input type="radio" checked={f.mode === 'text'} onChange={() => setF({ ...f, mode: 'text' })} /> A message
          </label>
          <label className="check">
            <input type="radio" checked={f.mode === 'flow'} onChange={() => setF({ ...f, mode: 'flow' })} /> A flow (buttons, questions…)
          </label>
        </div>
        {f.mode === 'text' ? (
          <textarea rows={4} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Hi {{first_name}}, our sale starts today…" />
        ) : (
          <select value={f.flow_id} onChange={(e) => setF({ ...f, flow_id: e.target.value })}>
            <option value="">Choose a flow…</option>
            {flows.map((fl) => (
              <option key={fl.id} value={fl.id}>
                {fl.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="field">
        <label>Only contacts tagged (blank = everyone subscribed)</label>
        <TagInput tags={f.tags} suggestions={tagList} onChange={(tags) => setF({ ...f, tags })} />
        {f.tags.length > 1 && (
          <label className="check small" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={f.match_all_tags} onChange={(e) => setF({ ...f, match_all_tags: e.target.checked })} /> Must have all of these tags
          </label>
        )}
      </div>
      {isMeta && (
        <div className="field">
          <label>Meta messaging rules</label>
          <select value={f.message_tag} onChange={(e) => setF({ ...f, message_tag: e.target.value, only_recent: !e.target.value })}>
            <option value="">Only people who messaged in the last 24 hours (promotional OK)</option>
            <option value="CONFIRMED_EVENT_UPDATE">Event update — reminders for an event they registered for</option>
            <option value="POST_PURCHASE_UPDATE">Purchase update — order or delivery status</option>
            <option value="ACCOUNT_UPDATE">Account update — non-promotional account changes</option>
          </select>
          <div className="small faint" style={{ marginTop: 6 }}>
            Meta blocks promotional messages after 24h. Tags reach older contacts but must match their purpose, or your Page can be restricted.
          </div>
        </div>
      )}
      <div className="field">
        <label>When</label>
        <div className="row">
          <label className="check">
            <input type="radio" checked={f.when === 'now'} onChange={() => setF({ ...f, when: 'now' })} /> Now
          </label>
          <label className="check">
            <input type="radio" checked={f.when === 'later'} onChange={() => setF({ ...f, when: 'later' })} /> Later
          </label>
          {f.when === 'later' && <input type="datetime-local" value={f.scheduled_at} onChange={(e) => setF({ ...f, scheduled_at: e.target.value })} style={{ width: 'auto' }} />}
        </div>
      </div>
      {error && <div className="error">{error}</div>}
    </Modal>
  );
}
