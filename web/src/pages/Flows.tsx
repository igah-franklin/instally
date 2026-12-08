import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { LivePing, Modal, Switch, fmt, timeAgo, useToast } from '../components/ui';
import { FlowGuide } from '../components/FlowGuide';

type FlowRow = { id: string; name: string; active: boolean; runs: number; updated_at: string; triggers: { type: string; keywords?: string[] }[] };

const TRIGGER_LABEL: Record<string, string> = { keyword: 'Keyword', comment: 'Comment', welcome: 'Welcome', default: 'Default reply' };

export default function Flows() {
  const nav = useNavigate();
  const toast = useToast();
  const [flows, setFlows] = useState<FlowRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const load = () => api('/api/flows').then(setFlows);
  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = await api('/api/flows', { body: { name: name || 'Untitled flow' } });
    nav(`/flows/${f.id}`);
  };

  const toggle = async (f: FlowRow, active: boolean) => {
    setFlows((fs) => fs!.map((x) => (x.id === f.id ? { ...x, active } : x)));
    await api(`/api/flows/${f.id}`, { method: 'PUT', body: { active } });
    toast(active ? `"${f.name}" is live` : `"${f.name}" paused`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Automation</div>
          <h1 style={{ marginTop: 8 }}>Flows</h1>
          <p className="muted">A flow is a conversation script. Triggers decide who enters it.</p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}>
          New flow
        </button>
      </div>

      <FlowGuide />

      <div className="table-card">
        {flows && flows.length === 0 ? (
          <div className="empty">
            <h3>No flows yet</h3>
            <p>Start with a keyword reply or a comment-to-DM giveaway.</p>
            <button className="btn-primary" onClick={() => setCreating(true)}>
              Create your first flow
            </button>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: 60 }}>Live</th>
                <th>Name</th>
                <th>Triggers</th>
                <th style={{ textAlign: 'right' }}>Runs</th>
                <th style={{ textAlign: 'right' }}>Edited</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {flows?.map((f) => (
                <tr key={f.id} className="clickable" onClick={() => nav(`/flows/${f.id}`)}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <Switch checked={f.active} onChange={(v) => toggle(f, v)} />
                  </td>
                  <td style={{ fontWeight: 500 }}>
                    <span className="row" style={{ gap: 10 }}>
                      <LivePing live={f.active} />
                      {f.name}
                    </span>
                  </td>
                  <td>
                    <div className="row-wrap">
                      {f.triggers.length === 0 && <span className="faint small">None — add one in the builder</span>}
                      {f.triggers.map((t, i) => (
                        <span key={i} className="badge">
                          {TRIGGER_LABEL[t.type]}
                          {t.keywords?.length ? `: ${t.keywords.slice(0, 2).join(', ')}${t.keywords.length > 2 ? '…' : ''}` : ''}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="num" style={{ textAlign: 'right' }}>
                    {fmt(f.runs)}
                  </td>
                  <td className="muted small" style={{ textAlign: 'right' }}>
                    {timeAgo(f.updated_at)}
                  </td>
                  <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <button
                      className="btn-ghost btn-sm"
                      onClick={async () => {
                        await api(`/api/flows/${f.id}/duplicate`, { body: {} });
                        load();
                      }}
                    >
                      Duplicate
                    </button>
                    <button
                      className="btn-ghost btn-sm btn-danger"
                      onClick={async () => {
                        if (!confirm(`Delete "${f.name}"? Its triggers stop immediately.`)) return;
                        await api(`/api/flows/${f.id}`, { method: 'DELETE' });
                        load();
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creating && (
        <Modal title="New flow" onClose={() => setCreating(false)}>
          <form onSubmit={create}>
            <div className="field">
              <label>Name</label>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Price list on comment" />
            </div>
            <button className="btn-primary">Create and open builder</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
