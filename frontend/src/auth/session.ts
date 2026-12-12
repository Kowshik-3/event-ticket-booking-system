import type { User } from '../api/types';

/**
 * The logged-in session, kept in localStorage so a reload keeps you signed in.
 * Listeners are told when it changes, e.g. when a 401 clears it.
 */
export interface StoredSession {
  token: string;
  user: User;
}

type Listener = (session: StoredSession | null) => void;

const STORAGE_KEY = 'ticketbooth.session';
const listeners = new Set<Listener>();

function read(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.token === 'string' && parsed.user && typeof parsed.user.id === 'number') {
      return parsed as StoredSession;
    }
  } catch {
    // Corrupt value: treat as logged out.
  }
  return null;
}

export const session = {
  get: read,
  getToken: (): string | null => read()?.token ?? null,
  set(value: StoredSession) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    listeners.forEach((listener) => listener(value));
  },
  clear() {
    localStorage.removeItem(STORAGE_KEY);
    listeners.forEach((listener) => listener(null));
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
