import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, type Channel } from '../lib/api';
import { ChannelIcon, CopyField, Modal, channelLabel, useToast } from '../components/ui';

type Config = { publicUrl: string; metaWebhookUrl: string; metaRedirectUri: string; metaConfigured: boolean; metaVerifyTokenSet: boolean; aiConfigured: boolean; dryRun: boolean };
type MetaPage = { id: string; name: string; picture?: string; instagram?: { id: string; username: string; picture?: string } | null };

export default function Channels() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [tgToken, setTgToken] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [pages, setPages] = useState<MetaPage[] | null>(null);
  const [manual, setManual] = useState(false);

  const load = () => api('/api/channels').then(setChannels);
  useEffect(() => {
    load();
    api('/api/config').then(setCfg);
  }, []);

  // Back from Facebook Login.
  const sessionId = params.get('meta_session');
  useEffect(() => {
    const err = params.get('meta_error');
    if (err) {
      setError(`Facebook: ${err}`);
      setParams({}, { replace: true });
    }
    if (sessionId) api(`/api/meta/sessions/${sessionId}`).then(setPages).catch((e) => setError(e.message));
  }, [sessionId]);

  const connectTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy('tg');
    try {
      const ch = await api('/api/channels/telegram', { body: { token: tgToken.trim() } });
      setTgToken('');
      toast(`@${ch.username} connected`);
      load();
    } catch (err: any) {
      setError(err.message);
      load();
    } finally {
      setBusy('');
    }
  };

  const startMeta = async () => {
    setError('');
    try {
      const { url } = await api('/api/meta/start');
      window.location.href = url;
    } catch (e: any) {
      setError(e.message);
    }
  };

  const connectPage = async (p: MetaPage, messenger: boolean, instagram: boolean) => {
    setBusy(p.id);
    try {
      await api(`/api/meta/sessions/${sessionId}/connect`, { body: { pageId: p.id, messenger, instagram } });
      toast(`${p.name} connected`);
      load();
    } catch (e: any) {
      toast(e.message, true);
    } finally {
      setBusy('');
    }
  };

  const remove = async (c: Channel) => {
    if (!confirm(`Disconnect ${c.name}? Its contacts and history are deleted too.`)) return;
    await api(`/api/channels/${c.id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Setup</div>
          <h1 style={{ marginTop: 8 }}>Channels</h1>
          <p className="muted">Where your contacts message you.</p>
        </div>
      </div>

      {cfg?.dryRun && <div className="notice" style={{ marginBottom: 16 }}>Dry-run mode is on (CHANNEL_DRY_RUN=true): outgoing messages are logged on the server, not sent.</div>}
      {error && <div className="notice danger" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="table-card" style={{ marginBottom: 24 }}>
        <table>
          <thead>
            <tr>
              <th>Connected</th>
              <th>Type</th>
              <th>Account ID</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {channels.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="row">
                    <ChannelIcon type={c.type} />
                    <div>
                      <div style={{ fontWeight: 500 }}>{c.name}</div>
                      {c.type === 'telegram' && c.username && (
                        <a href={`https://t.me/${c.username}`} target="_blank" rel="noreferrer" className="small">
                          t.me/{c.username}
                        </a>
                      )}
                      {c.type === 'sandbox' && <div className="small muted">Built-in — open any flow and press Test</div>}
                    </div>
                  </div>
                </td>
                <td className="small">{channelLabel(c.type)}</td>
                <td className="mono small muted">{c.type === 'sandbox' ? '—' : c.external_id}</td>
                <td style={{ textAlign: 'right' }}>
                  {c.type !== 'sandbox' && (
                    <button className="btn-ghost btn-sm btn-danger" onClick={() => remove(c)}>
                      Disconnect
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="row" style={{ marginBottom: 14 }}>
            <ChannelIcon type="instagram" />
            <ChannelIcon type="messenger" />
            <h3 className="grow">Instagram & Facebook Messenger</h3>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Log in with the Facebook account that manages your Page. Instagram needs to be a Professional account linked to that Page.
          </p>
          {cfg && !cfg.metaConfigured && <div className="notice" style={{ marginBottom: 14 }}>Add META_APP_ID and META_APP_SECRET to .env, then restart the server.</div>}
          <div className="row">
            <button className="btn-primary" onClick={startMeta} disabled={!cfg?.metaConfigured}>
              Continue with Facebook
            </button>
            <button className="btn-ghost btn-sm" onClick={() => setManual(true)}>
              Use a Page token instead
            </button>
          </div>
          {cfg && (
            <details style={{ marginTop: 18 }}>
              <summary className="small muted" style={{ cursor: 'pointer' }}>
                Meta app settings to copy
              </summary>
              <div className="stack" style={{ marginTop: 12 }}>
                <div>
                  <label>Valid OAuth redirect URI</label>
                  <CopyField value={cfg.metaRedirectUri} />
                </div>
                <div>
                  <label>Webhook callback URL (Page and Instagram products)</label>
                  <CopyField value={cfg.metaWebhookUrl} />
                </div>
                <div className="small muted">
                  Verify token: the value of META_VERIFY_TOKEN in your .env {cfg.metaVerifyTokenSet ? '(set ✓)' : '(not set yet)'}. Subscribe to <span className="mono">messages, messaging_postbacks, feed</span> for Pages
                  and <span className="mono">messages, comments</span> for Instagram.
                </div>
              </div>
            </details>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ marginBottom: 14 }}>
            <ChannelIcon type="telegram" />
            <h3 className="grow">Telegram bot</h3>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Create a bot with <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a> (send <span className="mono">/newbot</span>), then paste the token it gives you.
          </p>
          <form onSubmit={connectTelegram} className="row">
            <input className="mono" value={tgToken} onChange={(e) => setTgToken(e.target.value)} placeholder="123456789:AA…" />
            <button className="btn-primary" disabled={!tgToken || busy === 'tg'}>
              {busy === 'tg' ? 'Connecting…' : 'Connect'}
            </button>
          </form>
          {cfg && !cfg.publicUrl.startsWith('https://') && (
            <div className="small faint" style={{ marginTop: 10 }}>
              Telegram needs a public https PUBLIC_URL to deliver messages (currently <span className="mono">{cfg.publicUrl}</span>).
            </div>
          )}
        </div>
      </div>

      {pages && (
        <Modal
          title="Choose what to connect"
          onClose={() => {
            setPages(null);
            setParams({}, { replace: true });
          }}
        >
          {pages.length === 0 && <p className="muted">No Pages found. Make sure you granted access to at least one Page during login.</p>}
          {pages.map((p) => {
            const hasMsg = channels.some((c) => c.type === 'messenger' && c.external_id === p.id);
            const hasIg = channels.some((c) => c.type === 'instagram' && c.external_id === p.instagram?.id);
            return (
              <div key={p.id} className="card card-tight" style={{ marginBottom: 10, background: 'var(--surface-2)' }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>{p.name}</div>
                <div className="row-wrap">
                  <button className="btn-sm" disabled={hasMsg || busy === p.id} onClick={() => connectPage(p, true, false)}>
                    {hasMsg ? '✓ Messenger' : 'Connect Messenger'}
                  </button>
                  {p.instagram ? (
                    <button className="btn-sm" disabled={hasIg || busy === p.id} onClick={() => connectPage(p, false, true)}>
                      {hasIg ? `✓ @${p.instagram.username}` : `Connect @${p.instagram.username}`}
                    </button>
                  ) : (
                    <span className="small faint">No Instagram account linked to this Page</span>
                  )}
                </div>
              </div>
            );
          })}
        </Modal>
      )}

      {manual && <ManualMeta onClose={() => setManual(false)} onDone={() => (setManual(false), load())} />}
    </div>
  );
}

function ManualMeta({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ pageId: '', pageToken: '', instagram: true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const out = await api('/api/channels/meta/manual', { body: f });
      toast(`Connected ${out.map((c: any) => c.name).join(' and ')}`);
      onDone();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Connect with a Page access token" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted" style={{ marginTop: 0 }}>
          Handy for testing before App Review: generate a Page token in Meta's Graph API Explorer with the messaging permissions.
        </p>
        <div className="field">
          <label>Page ID</label>
          <input className="mono" value={f.pageId} onChange={(e) => setF({ ...f, pageId: e.target.value })} required />
        </div>
        <div className="field">
          <label>Page access token</label>
          <input className="mono" value={f.pageToken} onChange={(e) => setF({ ...f, pageToken: e.target.value })} required />
        </div>
        <label className="check" style={{ marginBottom: 16 }}>
          <input type="checkbox" checked={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.checked })} /> Also connect the Instagram account linked to this Page
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Checking…' : 'Connect'}
        </button>
      </form>
    </Modal>
  );
}
