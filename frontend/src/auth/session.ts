import type { User } from '../api/types';

/**
 * Who is signed in, remembered in localStorage so a reload shows the right screens at once.
 *
 * This is NOT the credential. The login token lives in an HttpOnly cookie that page scripts
 * can't read (so an injected script can't steal it), and the server checks it on every
 * request. A remembered user whose cookie is gone, expired or logged out is cleared by the
 * first 401 (see apiRequest) or by the start-up check in AuthProvider.
 *
 * Listeners are told when it changes, e.g. when a 401 clears it.
 */
export interface StoredSession {
  user: User;
}

type Listener = (session: StoredSession | null) => void;

const STORAGE_KEY = 'ticketbooth.session';
/** Over HTTPS the server uses the __Host- name (a subdomain can't plant it), over plain HTTP the bare one. */
const CSRF_COOKIES = ['__Host-tb_csrf', 'tb_csrf'];
const listeners = new Set<Listener>();

function read(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession> & { token?: unknown };
    if ('token' in parsed) {
      // Saved by an older version, which kept the JWT here. Remove it: that token is no
      // longer accepted, and it shouldn't stay readable by scripts.
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (parsed.user && typeof parsed.user.id === 'number') {
      return { user: parsed.user };
    }
  } catch {
    // Corrupt value: treat as logged out.
  }
  return null;
}

/** The session's CSRF token, from the readable cookie the server sets at login. */
export function csrfToken(): string | null {
  const cookies = new Map<string, string>();
  for (const part of document.cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name) cookies.set(name, decodeURIComponent(rest.join('=')));
  }
  for (const name of CSRF_COOKIES) {
    const value = cookies.get(name);
    if (value) return value;
  }
  return null;
}

export const session = {
  get: read,
  set(value: StoredSession) {
    const stored: StoredSession = { user: value.user };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    listeners.forEach((listener) => listener(stored));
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
