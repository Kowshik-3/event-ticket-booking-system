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

/** Why the session ended, for the login screen: shown once, kept per tab (sessionStorage). */
export type SessionNotice = 'expired' | 'other-tab';
const NOTICE_KEY = 'ticketbooth.sessionNotice';

function setNotice(notice: SessionNotice | null) {
  try {
    if (notice) sessionStorage.setItem(NOTICE_KEY, notice);
    else sessionStorage.removeItem(NOTICE_KEY);
  } catch {
    // Storage unavailable: the login screen just won't explain why.
  }
}

const STORAGE_KEY = 'ticketbooth.session';
/** Over HTTPS the server uses the __Host- name (a subdomain can't plant it), over plain HTTP the bare one. */
const CSRF_COOKIES = ['__Host-tb_csrf', 'tb_csrf'];
const listeners = new Set<Listener>();
const recheckers = new Set<() => void>();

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
    setNotice(null);
    listeners.forEach((listener) => listener(stored));
  },
  /**
   * Forgets the signed-in user. `expired`: the server no longer accepts the session (it
   * expired, was logged out elsewhere or revoked), so the login screen says so.
   */
  clear(reason: 'logout' | 'expired' = 'logout') {
    const wasSignedIn = read() !== null;
    localStorage.removeItem(STORAGE_KEY);
    setNotice(reason === 'expired' && wasSignedIn ? 'expired' : null);
    listeners.forEach((listener) => listener(null));
  },
  /** Why the last session ended, until dismissed (the login screen shows it once). */
  notice(): SessionNotice | null {
    try {
      const notice = sessionStorage.getItem(NOTICE_KEY);
      return notice === 'expired' || notice === 'other-tab' ? notice : null;
    } catch {
      return null;
    }
  },
  dismissNotice() {
    setNotice(null);
  },
  /** Asks for the user and role to be confirmed with the server (e.g. after a 403). */
  requestRecheck() {
    recheckers.forEach((recheck) => recheck());
  },
  onRecheck(recheck: () => void): () => void {
    recheckers.add(recheck);
    return () => {
      recheckers.delete(recheck);
    };
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/**
 * Other tabs share localStorage: when one logs in, logs out or switches account, the
 * browser fires "storage" here, and this tab follows (the HttpOnly cookie is shared too).
 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    const next = read();
    if (!next && event.oldValue) setNotice('other-tab');
    if (next) setNotice(null);
    listeners.forEach((listener) => listener(next));
  });
}
