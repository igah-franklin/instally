import type { Channel } from '../lib/api';
// Triggers created in this session carry a client-only `_k` key so inputs keep their state when others are removed.
import { channelLabel } from './ui';

export type Trigger = {
  id?: string;
  _k?: string;
  type: 'keyword' | 'comment' | 'welcome' | 'default';
  channel_id: string | null;
  active: boolean;
  config: { keywords?: string[]; match?: 'exact' | 'contains'; postIds?: string[]; publicReplies?: string[] };
};

const TYPES: { type: Trigger['type']; label: string; desc: string }[] = [
  { type: 'keyword', label: 'Keyword in DM', desc: 'Someone messages a word or phrase' },
  { type: 'comment', label: 'Comment on a post', desc: 'Reply privately to Instagram or Facebook comments' },
  { type: 'welcome', label: 'New contact', desc: 'First message ever, or /start on Telegram' },
  { type: 'default', label: 'Default reply', desc: 'Nothing else matched (max once per 6h per contact)' },
];

const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

export function TriggerEditor({ triggers, onChange, channels }: { triggers: Trigger[]; onChange: (t: Trigger[]) => void; channels: Channel[] }) {
  const upd = (i: number, patch: Partial<Trigger>) => onChange(triggers.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const updCfg = (i: number, patch: Partial<Trigger['config']>) => upd(i, { config: { ...triggers[i].config, ...patch } });

  return (
    <div>
      <p className="muted small" style={{ marginTop: 0 }}>
        Triggers only fire while the flow is switched on.
      </p>
      {triggers.map((t, i) => {
        const meta = TYPES.find((x) => x.type === t.type)!;
        const channelChoices = channels.filter((c) => t.type !== 'comment' || c.type === 'instagram' || c.type === 'messenger' || c.type === 'sandbox');
        return (
          <div key={(t as any)._k ?? t.id ?? i} className="card card-tight" style={{ marginBottom: 12, background: 'var(--surface-2)' }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <strong className="grow">{meta.label}</strong>
              <label className="check small">
                <input type="checkbox" checked={t.active} onChange={(e) => upd(i, { active: e.target.checked })} /> On
              </label>
              <button className="btn-ghost icon-btn" onClick={() => onChange(triggers.filter((_, j) => j !== i))} aria-label="Remove trigger">
                ✕
              </button>
            </div>
            <div className="field">
              <label>Channel</label>
              <select value={t.channel_id ?? ''} onChange={(e) => upd(i, { channel_id: e.target.value || null })}>
                <option value="">Any channel</option>
                {channelChoices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {channelLabel(c.type)} · {c.name}
                  </option>
                ))}
              </select>
            </div>

            {(t.type === 'keyword' || t.type === 'comment') && (
              <div className="field">
                <label>{t.type === 'comment' ? 'Only comments containing (blank = any comment)' : 'Keywords'}</label>
                <input
                  defaultValue={(t.config.keywords ?? []).join(', ')}
                  onBlur={(e) => updCfg(i, { keywords: list(e.target.value) })}
                  placeholder="price, how much, cost"
                />
                <div className="row" style={{ marginTop: 8 }}>
                  <label className="check small">
                    <input type="radio" checked={(t.config.match ?? 'contains') === 'contains'} onChange={() => updCfg(i, { match: 'contains' })} /> Message contains it
                  </label>
                  <label className="check small">
                    <input type="radio" checked={t.config.match === 'exact'} onChange={() => updCfg(i, { match: 'exact' })} /> Exact match
                  </label>
                </div>
              </div>
            )}

            {t.type === 'comment' && (
              <>
                <div className="field">
                  <label>Only these post IDs (blank = all posts)</label>
                  <input defaultValue={(t.config.postIds ?? []).join(', ')} onBlur={(e) => updCfg(i, { postIds: list(e.target.value) })} placeholder="17912345678901234" className="mono" />
                </div>
                <div className="field">
                  <label>Public replies under the comment (one per line, picked at random)</label>
                  <textarea
                    rows={3}
                    defaultValue={(t.config.publicReplies ?? []).join('\n')}
                    onBlur={(e) => updCfg(i, { publicReplies: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })}
                    placeholder={'Sent you a DM 📩\nCheck your inbox!'}
                  />
                </div>
                <div className="small faint">The first step of the flow is sent as a private reply to the comment. Each person is answered once per post.</div>
              </>
            )}
          </div>
        );
      })}

      <div className="eyebrow" style={{ margin: '18px 0 10px' }}>
        Add a trigger
      </div>
      {TYPES.map((x) => (
        <button
          key={x.type}
          className="btn-ghost"
          style={{ width: '100%', justifyContent: 'flex-start', flexDirection: 'column', alignItems: 'flex-start', gap: 3, border: '1px solid var(--line)', marginBottom: 6, padding: '10px 12px' }}
          onClick={() => onChange([...triggers, { _k: Math.random().toString(36).slice(2), type: x.type, channel_id: null, active: true, config: x.type === 'keyword' ? { keywords: [], match: 'contains' } : {} }])}
        >
          <span style={{ color: 'var(--text)' }}>+ {x.label}</span>
          <span className="small faint" style={{ whiteSpace: 'normal', textAlign: 'left' }}>
            {x.desc}
          </span>
        </button>
      ))}
    </div>
  );
}
