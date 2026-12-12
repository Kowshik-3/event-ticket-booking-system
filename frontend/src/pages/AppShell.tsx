import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Logo, SkipLink } from '../components/ui';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
    isActive ? 'bg-ink text-card' : 'text-muted hover:bg-line/60 hover:text-ink'
  }`;

/** Sticky header with navigation, the page, and a footer line. */
export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col">
      <SkipLink />
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <NavLink to="/" aria-label="Ticketbooth home">
            <Logo />
          </NavLink>
          <nav className="order-last flex w-full gap-1 sm:order-none sm:w-auto" aria-label="Main">
            <NavLink to="/" end className={navClass}>
              Events
            </NavLink>
            <NavLink to="/bookings" className={navClass}>
              My bookings
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={navClass}>
                Manage events
              </NavLink>
            )}
          </nav>
          {user && (
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden text-sm sm:inline">{user.name}</span>
              {user.role === 'admin' && (
                <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-white">
                  ADMIN
                </span>
              )}
              <button
                type="button"
                className="btn-secondary px-3 py-1.5"
                onClick={async () => {
                  await logout();
                  navigate('/login', { replace: true });
                }}
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 focus:outline-none">
        <Outlet />
      </main>

      <footer className="border-t border-dashed border-line py-6 text-center font-mono text-xs text-muted">
        Ticketbooth · No payments are taken: bookings reserve seats only.
      </footer>
    </div>
  );
}
