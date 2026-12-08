import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Channel } from '../lib/api';
import { LivePing, fmt } from '../components/ui';
import { FlowGuide } from '../components/FlowGuide';

type Stats = {
  contacts: number;
  new_contacts: number;
  inbound_7d: number;
  outbound_7d: number;
  active_flows: number;
  waiting_human: number;
  daily: { day: string; inbound: number; outbound: number }[];
  topFlows: { id: string; name: string; runs: number; active: boolean }[];
};

function DailyChart({ data }: { data: Stats['daily'] }) {
  const W = 700;
  const H = 180;
  const pad = { l: 34, r: 6, t: 10, b: 24 };
  const max = Math.max(4, ...data.map((d) => Math.max(d.inbound, d.outbound)));
  const step = (W - pad.l - pad.r) / data.length;
  const bw = Math.min(14, step / 2 - 3);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), max];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Messages per day, last 14 days">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={pad.l - 8} y={y(t) + 4} fill="var(--faint)" fontSize="10" fontFamily="var(--mono)" textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = pad.l + i * step + step / 2;
        const label = new Date(d.day + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
        return (
          <g key={d.day}>
            <title>{`${label}: ${d.inbound} received, ${d.outbound} sent`}</title>
            <rect x={x - bw - 1} y={y(d.inbound)} width={bw} height={y(0) - y(d.inbound)} fill="var(--line-strong)" />
            <rect x={x + 1} y={y(d.outbound)} width={bw} height={y(0) - y(d.outbound)} fill="var(--primary)" />
            {i % 2 === 1 && (
              <text x={x} y={H - 6} fill="var(--faint)" fontSize="10" fontFamily="var(--mono)" textAnchor="middle">
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);

  useEffect(() => {
    api('/api/stats').then(setStats);
    api('/api/channels').then(setChannels);
  }, []);

  const realChannels = channels.filter((c) => c.type !== 'sandbox');
  const steps = [
    { done: realChannels.length > 0, label: 'Connect Instagram, Messenger or Telegram', to: '/channels' },
    { done: (stats?.active_flows ?? 0) > 0, label: 'Build and switch on your first flow', to: '/flows' },
    { done: (stats?.contacts ?? 0) > 0, label: 'Get your first conversation', to: '/inbox' },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Overview</div>
          <h1 style={{ marginTop: 8 }}>Last 7 days</h1>
        </div>
        <Link to="/flows" className="btn btn-primary">
          New flow
        </Link>
      </div>

      <FlowGuide />

      {steps.some((s) => !s.done) && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 12 }}>Get set up</h3>
          {steps.map((s, i) => (
            <Link key={i} to={s.to} className="row" style={{ padding: '8px 0', color: s.done ? 'var(--muted)' : 'var(--text)' }}>
              <span className="num" style={{ color: s.done ? 'var(--ok)' : 'var(--primary)', width: 20 }}>
                {s.done ? '✓' : i + 1}
              </span>
              <span style={{ textDecoration: s.done ? 'line-through' : 'none' }}>{s.label}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="stat">
          <div className="eyebrow">Contacts</div>
          <div className="value">{fmt(stats?.contacts)}</div>
          <div className="small muted">+{fmt(stats?.new_contacts)} this week</div>
        </div>
        <div className="stat">
          <div className="eyebrow">Messages in</div>
          <div className="value">{fmt(stats?.inbound_7d)}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">Messages sent</div>
          <div className="value primary">{fmt(stats?.outbound_7d)}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">Need a human</div>
          <div className="value" style={{ color: stats?.waiting_human ? 'var(--danger)' : undefined }}>
            {fmt(stats?.waiting_human)}
          </div>
          <Link to="/inbox" className="small">
            Open inbox →
          </Link>
        </div>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}>
            <h3 className="grow">Messages per day</h3>
            <div className="legend">
              <span>
                <i className="dot" style={{ background: 'var(--line-strong)' }} /> Received
              </span>
              <span>
                <i className="dot" style={{ background: 'var(--primary)' }} /> Sent
              </span>
            </div>
          </div>
          {stats && <DailyChart data={stats.daily} />}
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Top flows</h3>
          {stats?.topFlows.length ? (
            stats.topFlows.map((f) => (
              <Link key={f.id} to={`/flows/${f.id}`} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)', color: 'var(--text)' }}>
                <LivePing live={f.active} />
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.name}
                </span>
                <span className="num muted">{fmt(f.runs)}</span>
              </Link>
            ))
          ) : (
            <p className="muted">No flows yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
