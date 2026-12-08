import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, setToken } from '../lib/api';
import { Logo, PasswordInput, ThemeToggle, useToast } from '../components/ui';

type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

const COPY: Record<Mode, { title: string; sub: string; cta: string }> = {
  login: { title: 'Sign in', sub: 'Welcome back.', cta: 'Sign in' },
  signup: { title: 'Create your workspace', sub: 'Takes under a minute.', cta: 'Create workspace' },
  verify: { title: 'Check your email', sub: '', cta: 'Verify email' },
  forgot: { title: 'Reset your password', sub: "Enter your email and we'll send you a 6-digit code.", cta: 'Send code' },
  reset: { title: 'Choose a new password', sub: '', cta: 'Save and sign in' },
};

export default function AuthPage() {
  const nav = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', workspace: '', code: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const go = (m: Mode) => {
    setError('');
    setForm((f) => ({ ...f, code: '', password: m === 'reset' ? '' : f.password }));
    setMode(m);
  };
  const signedIn = (token: string, firstTime = false) => {
    setToken(token);
    nav(firstTime ? '/channels' : '/');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        signedIn((await api('/api/auth/login', { body: { email: form.email, password: form.password } })).token);
      } else if (mode === 'signup') {
        await api('/api/auth/signup', { body: { name: form.name, email: form.email, password: form.password, workspace: form.workspace || undefined } });
        go('verify');
      } else if (mode === 'verify') {
        signedIn((await api('/api/auth/verify', { body: { email: form.email, code: form.code } })).token, true);
      } else if (mode === 'forgot') {
        await api('/api/auth/forgot', { body: { email: form.email } });
        go('reset');
      } else {
        signedIn((await api('/api/auth/reset', { body: { email: form.email, code: form.code, password: form.password } })).token);
      }
    } catch (err: any) {
      // An unverified account signing in gets a fresh code instead of a token.
      if (err instanceof ApiError && err.data?.needsVerification) go('verify');
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await api(mode === 'verify' ? '/api/auth/resend' : '/api/auth/forgot', { body: { email: form.email } });
      toast('If a code was due, a new one is on its way');
    } catch (err: any) {
      toast(err.message, true);
    }
  };

  const c = COPY[mode];
  const codeStep = mode === 'verify' || mode === 'reset';

  return (
    <div className="auth">
      <ThemeToggle className="auth-theme" />
      <div className="auth-art">
        <div className="brand" style={{ padding: 0 }}>
          <Logo size={26} /> Pingwell
        </div>
        <div>
          <div className="eyebrow" style={{ marginBottom: 18 }}>
            DM automation · Instagram · Messenger · Telegram
          </div>
          <h1>Every comment answered. Every DM followed up.</h1>
          <p className="muted" style={{ maxWidth: 440, marginTop: 18 }}>
            Build conversation flows on a canvas, turn post comments into private replies, and hand off to a human the moment it matters.
          </p>
        </div>
        <div className="faint small mono">v1.0</div>
      </div>
      <div className="auth-form">
        <form onSubmit={submit} key={mode}>
          <h2 style={{ fontSize: 26, marginBottom: 6 }}>{c.title}</h2>
          <p className="muted" style={{ marginTop: 0, marginBottom: 24 }}>
            {codeStep ? (
              <>
                We sent a 6-digit code to <strong style={{ color: 'var(--text)' }}>{form.email}</strong>. It expires in 15 minutes.
              </>
            ) : (
              c.sub
            )}
          </p>

          {(mode === 'login' || mode === 'signup') && (
            <>
              <GoogleButton onToken={(t) => signedIn(t)} onError={setError} />
            </>
          )}

          {mode === 'signup' && (
            <>
              <div className="field">
                <label>Your name</label>
                <input value={form.name} onChange={set('name')} required autoFocus />
              </div>
              <div className="field">
                <label>Business or brand name</label>
                <input value={form.workspace} onChange={set('workspace')} placeholder="Optional" />
              </div>
            </>
          )}
          {(mode === 'login' || mode === 'signup' || mode === 'forgot') && (
            <div className="field">
              <label>Email</label>
              <input type="email" value={form.email} onChange={set('email')} required autoFocus={mode !== 'signup'} autoComplete="email" />
            </div>
          )}
          {codeStep && (
            <div className="field">
              <label>Code</label>
              <input
                className="code-input"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                required
                minLength={6}
                autoFocus
              />
            </div>
          )}
          {(mode === 'login' || mode === 'signup' || mode === 'reset') && (
            <div className="field">
              <div className="row" style={{ marginBottom: 6 }}>
                <label style={{ margin: 0 }} className="grow">
                  {mode === 'reset' ? 'New password' : 'Password'}
                </label>
                {mode === 'login' && (
                  <a href="#" className="small" onClick={(e) => (e.preventDefault(), go('forgot'))}>
                    Forgot password?
                  </a>
                )}
              </div>
              <PasswordInput
                value={form.password}
                onChange={set('password')}
                required
                minLength={mode === 'login' ? 1 : 8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
              {mode !== 'login' && <div className="faint small" style={{ marginTop: 6 }}>At least 8 characters.</div>}
            </div>
          )}

          {error && <div className="error">{error}</div>}
          <button className="btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 12, marginTop: 6 }} disabled={busy}>
            {busy ? 'One moment…' : c.cta}
          </button>

          <p className="muted" style={{ textAlign: 'center', marginTop: 20 }}>
            {mode === 'login' && (
              <>
                New here?{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), go('signup'))}>
                  Create a workspace
                </a>
              </>
            )}
            {mode === 'signup' && (
              <>
                Have an account?{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), go('login'))}>
                  Sign in
                </a>
              </>
            )}
            {codeStep && (
              <>
                Didn't get it?{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), resend())}>
                  Send a new code
                </a>
                {' · '}
              </>
            )}
            {(codeStep || mode === 'forgot') && (
              <a href="#" onClick={(e) => (e.preventDefault(), go('login'))}>
                Back to sign in
              </a>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}

// ── Google ────────────────────────────────────────────────
declare global {
  interface Window {
    google?: any;
  }
}

let gisScript: Promise<void> | null = null;
const loadGis = () =>
  (gisScript ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisScript = null;
      reject(new Error('Could not load Google sign-in'));
    };
    document.head.appendChild(s);
  }));

/** Google's own button; renders nothing until the server reports a client ID. */
function GoogleButton({ onToken, onError }: { onToken: (token: string) => void; onError: (msg: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);

  useEffect(() => {
    api('/api/auth/providers')
      .then((p) => setClientId(p.googleClientId))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled || !ref.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async ({ credential }: { credential: string }) => {
            try {
              onToken((await api('/api/auth/google', { body: { credential } })).token);
            } catch (err: any) {
              onError(err.message);
            }
          },
        });
        const dark = document.documentElement.dataset.theme === 'dark';
        window.google.accounts.id.renderButton(ref.current, {
          theme: dark ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: ref.current.clientWidth || 360,
        });
      })
      .catch((e) => onError(e.message));
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  if (!clientId) return null;
  return (
    <>
      <div ref={ref} className="google-btn" />
      <div className="or">
        <span>or with email</span>
      </div>
    </>
  );
}
