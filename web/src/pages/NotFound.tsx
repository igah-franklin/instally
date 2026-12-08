import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getToken } from '../lib/api';
import { Logo, ThemeToggle } from '../components/ui';

/** A ping that went out and never echoed back. */
export default function NotFound() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const signedIn = Boolean(getToken());

  return (
    <div className="nf">
      <div className="nf-top">
        <Link to={signedIn ? '/' : '/login'} className="brand" style={{ padding: 0, color: 'var(--text)' }}>
          <Logo size={24} /> Pingwell
        </Link>
        <ThemeToggle />
      </div>

      <div className="nf-body">
        <div className="nf-radar" aria-hidden>
          <span />
          <span />
          <span />
          <i />
        </div>
        <div className="eyebrow">Error 404 · No reply</div>
        <h1 className="nf-code">
          4<span>0</span>4
        </h1>
        <p className="nf-lead">We pinged this page. Nothing pinged back.</p>
        <p className="muted nf-path">
          <span className="mono">{pathname}</span> doesn't exist, or it was moved.
        </p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 28 }}>
          <button onClick={() => nav(-1)}>← Go back</button>
          <Link to={signedIn ? '/' : '/login'} className="btn btn-primary">
            {signedIn ? 'Go to overview' : 'Sign in'}
          </Link>
        </div>
      </div>

      <div className="nf-foot faint small mono">delivery status · not found</div>
    </div>
  );
}
