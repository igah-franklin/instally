import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { Channel } from '../lib/api';

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="5.5" fill="none" stroke="var(--primary)" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="11" fill="none" stroke="var(--primary)" strokeWidth="1.5" opacity=".45" />
    </svg>
  );
}

// ── Theme ───────────────────────────────────────────────
// index.html applies the saved theme before first paint; this keeps it in sync afterwards.
type Theme = 'dark' | 'light';
const THEME_KEY = 'pingwell-theme';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const toggle = () => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    setTheme(next);
  };
  return (
    <button type="button" className={`theme-toggle btn-ghost btn-sm ${className}`} onClick={toggle} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      {theme === 'dark' ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      )}
      {next === 'light' ? 'Light' : 'Dark'} mode
    </button>
  );
}

export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} title={shown ? 'Hide password' : 'Show password'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  );
}

/** Green pulsing dot for anything that is live; a still grey dot when it's off. */
export function LivePing({ live, title }: { live: boolean; title?: string }) {
  return <span className={`live-ping ${live ? 'on' : ''}`} title={title ?? (live ? 'Live' : 'Off')} role="img" aria-label={live ? 'Live' : 'Off'} />;
}

export function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="switch" style={{ margin: 0 }}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2 className="grow">{title}</h2>
          <button className="btn-ghost icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const CHANNEL_META: Record<Channel['type'], { label: string; color: string; letter: string }> = {
  telegram: { label: 'Telegram', color: 'var(--telegram)', letter: 'T' },
  messenger: { label: 'Messenger', color: 'var(--messenger)', letter: 'M' },
  instagram: { label: 'Instagram', color: 'var(--instagram)', letter: 'I' },
  sandbox: { label: 'Test chat', color: 'var(--primary)', letter: 'S' },
};

export const channelLabel = (t: Channel['type']) => CHANNEL_META[t]?.label ?? t;

export function ChannelDot({ type, title }: { type: Channel['type']; title?: string }) {
  return <span className="dot" title={title ?? channelLabel(type)} style={{ background: CHANNEL_META[type]?.color }} />;
}

export function ChannelIcon({ type }: { type: Channel['type'] }) {
  const m = CHANNEL_META[type];
  return (
    <span className="channel-icon" style={{ background: `color-mix(in srgb, ${m.color} 16%, transparent)`, color: m.color }}>
      {m.letter}
    </span>
  );
}

export function Avatar({ name, url, size }: { name?: string | null; url?: string | null; size?: 'lg' }) {
  const initials = (name ?? '?')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return <div className={`avatar ${size ?? ''}`}>{url ? <img src={url} alt="" /> : initials || '?'}</div>;
}

export function TagInput({ tags, onChange, suggestions = [] }: { tags: string[]; onChange: (t: string[]) => void; suggestions?: string[] }) {
  const [v, setV] = useState('');
  const add = (t: string) => {
    const tag = t.trim();
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
    setV('');
  };
  return (
    <div>
      <div className="row-wrap" style={{ marginBottom: tags.length ? 8 : 0 }}>
        {tags.map((t) => (
          <span className="tag" key={t}>
            {t}
            <button onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`Remove ${t}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        list="tag-suggestions"
        value={v}
        placeholder="Add a tag and press Enter"
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add(v);
          }
        }}
        onBlur={() => v && add(v)}
      />
      <datalist id="tag-suggestions">
        {suggestions.filter((s) => !tags.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

export function CopyField({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="copy">
      <code>{value}</code>
      <button
        className="btn-sm"
        onClick={() => {
          navigator.clipboard?.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }}
      >
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const fmt = (n: number | undefined) => (n ?? 0).toLocaleString();

// ── Toasts ──────────────────────────────────────────────
type Toast = { msg: string; err?: boolean } | null;
const ToastCtx = createContext<(msg: string, err?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast>(null);
  const show = useCallback((msg: string, err?: boolean) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), err ? 4500 : 2200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && <div className={`toast ${toast.err ? 'err' : ''}`}>{toast.msg}</div>}
    </ToastCtx.Provider>
  );
}
