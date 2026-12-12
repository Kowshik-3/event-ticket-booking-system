import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api/endpoints';
import type { User } from '../api/types';
import { session, type StoredSession } from './session';

interface AuthValue {
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  /** Ends the session on the server, then forgets it here (even if the server can't be reached). */
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

/** How often coming back to the tab re-checks the session with the server. */
export const RECHECK_INTERVAL_MS = 30_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<StoredSession | null>(() => session.get());

  // Keeps React in step with the stored session (e.g. cleared after a 401).
  useEffect(() => session.subscribe(setCurrent), []);

  // Confirm the remembered user with the server (the cookie may have expired or been
  // revoked) and pick up any change to their name or role: on start-up, when the tab comes
  // back into view (at most every RECHECK_INTERVAL_MS), and when the server refuses
  // something with 403. A 401 clears the session inside apiRequest; network errors keep
  // the remembered user.
  useEffect(() => {
    let cancelled = false;
    let lastCheck = 0;
    let running = false;
    async function recheck(force: boolean) {
      if (!session.get() || running) return;
      if (!force && Date.now() - lastCheck < RECHECK_INTERVAL_MS) return;
      running = true;
      lastCheck = Date.now();
      try {
        const me = await api.me();
        const current = session.get();
        if (!cancelled && me?.user && current && current.user.id === me.user.id) {
          if (JSON.stringify(current.user) !== JSON.stringify(me.user)) session.set({ user: me.user });
        }
      } catch {
        // Handled in apiRequest (401) or not worth logging out for (offline).
      } finally {
        running = false;
      }
    }
    void recheck(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void recheck(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    const stop = session.onRecheck(() => void recheck(true));
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      stop();
    };
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user: current?.user ?? null,
      async login(email, password) {
        const { user } = await api.login({ email, password });
        session.set({ user });
      },
      async register(name, email, password) {
        const { user } = await api.register({ name, email, password });
        session.set({ user });
      },
      async logout() {
        try {
          await api.logout();
        } catch {
          // Already logged out or offline: still sign out of this browser.
        } finally {
          session.clear();
        }
      },
    }),
    [current],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
