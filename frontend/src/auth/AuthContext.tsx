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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<StoredSession | null>(() => session.get());

  // Keeps React in step with the stored session (e.g. cleared after a 401).
  useEffect(() => session.subscribe(setCurrent), []);

  // On start-up, confirm the remembered user with the server (the cookie may have expired
  // or been logged out elsewhere) and pick up any change to their name or role.
  // A 401 clears the session inside apiRequest; network errors keep the remembered user.
  useEffect(() => {
    if (!session.get()) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await api.me();
        if (!cancelled && me?.user && session.get()) session.set({ user: me.user });
      } catch {
        // Handled above (401) or not worth logging out for (offline).
      }
    })();
    return () => {
      cancelled = true;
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
