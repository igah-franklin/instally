import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PasswordInput, useToast } from '../components/ui';

type Me = { name: string; email: string; email_verified: boolean; has_password: boolean; google_linked: boolean; workspace_name: string };

export default function Settings() {
  const toast = useToast();
  const [me, setMe] = useState<Me | null>(null);
  const [profile, setProfile] = useState({ name: '', workspace: '' });
  const [pw, setPw] = useState({ current: '', password: '', confirm: '' });
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState('');

  const load = () =>
    api<Me>('/api/me').then((m) => {
      setMe(m);
      setProfile({ name: m.name, workspace: m.workspace_name });
    });
  useEffect(() => {
    load();
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('profile');
    try {
      await api('/api/me', { method: 'PATCH', body: profile });
      toast('Saved');
      load();
    } catch (err: any) {
      toast(err.message, true);
    } finally {
      setBusy('');
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (pw.password !== pw.confirm) return setPwError("The new passwords don't match");
    setBusy('pw');
    try {
      await api('/api/me/password', { body: { current: me?.has_password ? pw.current : undefined, password: pw.password } });
      setPw({ current: '', password: '', confirm: '' });
      toast(me?.has_password ? 'Password changed' : 'Password set');
      load();
    } catch (err: any) {
      setPwError(err.message);
    } finally {
      setBusy('');
    }
  };

  if (!me) return <div className="page muted">Loading…</div>;

  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Account</div>
          <h1 style={{ marginTop: 8 }}>Settings</h1>
        </div>
      </div>

      <div className="stack">
        <form className="card" onSubmit={saveProfile}>
          <h3 style={{ marginBottom: 16 }}>Profile</h3>
          <div className="grid-2">
            <div className="field">
              <label>Your name</label>
              <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required maxLength={80} />
            </div>
            <div className="field">
              <label>Workspace name</label>
              <input value={profile.workspace} onChange={(e) => setProfile({ ...profile, workspace: e.target.value })} required maxLength={80} />
            </div>
          </div>
          <div className="field">
            <label>Email</label>
            <div className="row">
              <span className="mono">{me.email}</span>
              {me.email_verified && <span className="badge ok">Verified</span>}
              {me.google_linked && <span className="badge">Google</span>}
            </div>
          </div>
          <button className="btn-primary" disabled={busy === 'profile'}>
            {busy === 'profile' ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <form className="card" onSubmit={savePassword}>
          <h3 style={{ marginBottom: 6 }}>{me.has_password ? 'Change password' : 'Set a password'}</h3>
          <p className="muted small" style={{ marginTop: 0, marginBottom: 16 }}>
            {me.has_password
              ? "You'll get an email confirming the change."
              : 'You sign in with Google. Add a password to also sign in with your email.'}
          </p>
          {me.has_password && (
            <div className="field">
              <label>Current password</label>
              <PasswordInput value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required autoComplete="current-password" />
            </div>
          )}
          <div className="grid-2">
            <div className="field">
              <label>New password</label>
              <PasswordInput value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required minLength={8} autoComplete="new-password" />
            </div>
            <div className="field">
              <label>Confirm new password</label>
              <PasswordInput value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required minLength={8} autoComplete="new-password" />
            </div>
          </div>
          {pwError && <div className="error">{pwError}</div>}
          <button className="btn-primary" disabled={busy === 'pw'}>
            {busy === 'pw' ? 'Saving…' : me.has_password ? 'Change password' : 'Set password'}
          </button>
        </form>
      </div>
    </div>
  );
}
