import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import './styles.css';
import { api, getToken, openEvents, setToken } from './lib/api';
import { Logo, ThemeToggle, ToastProvider } from './components/ui';
import AuthPage from './pages/Auth';
import Overview from './pages/Overview';
import Inbox from './pages/Inbox';
import Flows from './pages/Flows';
import Contacts from './pages/Contacts';
import Broadcasts from './pages/Broadcasts';
import Channels from './pages/Channels';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';

// The canvas library is heavy; load it only when a flow is opened.
const FlowBuilder = lazy(() => import('./pages/FlowBuilder'));

function Shell() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  // The flow builder uses the whole screen.
  const focus = /^\/flows\/[^/]+/.test(pathname);
  const [me, setMe] = useState<{ name: string; email: string; workspace_name: string } | null>(null);
  const [unread, setUnread] = useState(0);

  const refreshUnread = () =>
    api('/api/contacts?inbox=unread&limit=1')
      .then((r) => setUnread(r.total))
      .catch(() => {});

  useEffect(() => {
    api('/api/me').then(setMe).catch(() => {});
    refreshUnread();
    return openEvents((e) => {
      if (e.type === 'contact' || e.type === 'message') refreshUnread();
    });
  }, []);

  const link = (to: string, label: string, extra?: React.ReactNode) => (
    <NavLink to={to} end={to === '/'}>
      {label}
      {extra}
    </NavLink>
  );

  return (
    <div className={`app ${focus ? 'focus' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <Logo /> Pingwell
        </div>
        <nav className="nav">
          {link('/', 'Overview')}
          {link('/inbox', 'Inbox', unread > 0 && <span className="unread badge">{unread}</span>)}
          {link('/flows', 'Flows')}
          {link('/contacts', 'Contacts')}
          {link('/broadcasts', 'Broadcasts')}
          {link('/channels', 'Channels')}
          {link('/settings', 'Settings')}
        </nav>
        <div className="sidebar-foot">
          <div style={{ fontWeight: 500 }}>{me?.name}</div>
          <div className="muted" style={{ marginBottom: 8 }}>
            {me?.workspace_name}
          </div>
          <div className="row" style={{ gap: 4 }}>
            <button
              className="btn-ghost btn-sm"
              style={{ paddingLeft: 0 }}
              onClick={() => {
                setToken(null);
                nav('/login');
              }}
            >
              Sign out
            </button>
            <ThemeToggle />
          </div>
        </div>
      </aside>
      <main className="main">
        <Suspense fallback={<div className="page muted">Loading…</div>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

function RequireAuth() {
  return getToken() ? <Shell /> : <Navigate to="/login" replace />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/" element={<Overview />} />
            <Route path="/inbox" element={<Inbox />} />
            <Route path="/inbox/:id" element={<Inbox />} />
            <Route path="/flows" element={<Flows />} />
            <Route path="/flows/:id" element={<FlowBuilder />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/broadcasts" element={<Broadcasts />} />
            <Route path="/channels" element={<Channels />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  </StrictMode>,
);
