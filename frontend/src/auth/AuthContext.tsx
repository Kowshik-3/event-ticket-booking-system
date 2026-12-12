import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api/endpoints';
import type { User } from '../api/types';
import { session, type StoredSession } from './session';

interface AuthValue {
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  logout(): void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<StoredSession | null>(() => session.get());

  // Keeps React in step with the stored session (e.g. cleared after a 401).
  useEffect(() => session.subscribe(setCurrent), []);

  const value = useMemo<AuthValue>(
    () => ({
      user: current?.user ?? null,
      async login(email, password) {
        session.set(await api.login({ email, password }));
      },
      async register(name, email, password) {
        session.set(await api.register({ name, email, password }));
      },
      logout() {
        session.clear();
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
