import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { useLogout, useMe } from '../hooks/auth.ts';
import { useLiveUpdates } from '../hooks/live-updates.ts';

export function AppLayout() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const { orgId } = useParams();
  const live = useLiveUpdates(me.data ? orgId : undefined);

  if (me.isPending) return <p role="status">Loading…</p>;
  if (me.isError) throw me.error;
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">
          TaskFlow
        </Link>
        <label className="org-switcher">
          <span className="visually-hidden">Organization</span>
          <select
            aria-label="Organization"
            value={orgId ?? ''}
            onChange={(e) => navigate(`/orgs/${e.target.value}/projects`)}
          >
            {me.data.memberships.map((m) => (
              <option key={m.orgId} value={m.orgId}>
                {m.orgName} ({m.role})
              </option>
            ))}
          </select>
        </label>
        <span className={`live live-${live}`} role="status" aria-live="polite">
          {orgId
            ? live === 'live'
              ? 'Live'
              : live === 'offline'
                ? 'Reconnecting…'
                : 'Connecting…'
            : ''}
        </span>
        <span className="user">{me.data.user.name}</span>
        <button
          type="button"
          onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login') })}
        >
          Log out
        </button>
      </header>
      <main id="main">
        {/* key: a new page gets a fresh boundary, so one broken page does not stick. */}
        <ErrorBoundary key={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  );
}

export function HomeRedirect() {
  const me = useMe();
  if (me.isPending) return <p role="status">Loading…</p>;
  if (!me.data) return <Navigate to="/login" replace />;
  const first = me.data.memberships[0];
  if (!first) return <p>You are not a member of any organization yet.</p>;
  return <Navigate to={`/orgs/${first.orgId}/projects`} replace />;
}
