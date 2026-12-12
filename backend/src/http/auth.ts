import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { User } from '../domain/types';
import type { AuthService, SessionClaims } from '../services/authService';
import { forbidden, unauthorized } from './errors';
import { CSRF_HEADER, cookieNames, readCookie } from './sessionCookies';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth`: the user freshly loaded from the database. */
      user?: User;
      /** Set by `requireAuth`: the session (token) the request was authenticated with. */
      authSession?: SessionClaims;
    }
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const CSRF_FAILED =
  'Security check failed: this request is missing its CSRF token. Reload the page and try again.';

function sameToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Requires a signed-in user who still exists, authenticated by either:
 *
 * - `Authorization: Bearer <token>` (API clients and scripts). Browsers never attach
 *   this header on their own, so it can't be used for CSRF.
 * - the HttpOnly session cookie (the web app). Browsers attach cookies automatically,
 *   so every request that changes something must also carry the session's CSRF token
 *   in the X-CSRF-Token header, which another site can't know.
 */
export function requireAuth(auth: AuthService, { secureCookies = false }: { secureCookies?: boolean } = {}): RequestHandler {
  // Over HTTPS only the __Host- cookie counts: an unprefixed one may have been planted by a subdomain.
  const sessionCookie = cookieNames(secureCookies).session;
  return (req, _res, next) => {
    const header = req.headers.authorization;
    if (header !== undefined) {
      const match = header.match(/^Bearer\s+(\S+)\s*$/i);
      if (!match) throw unauthorized('Authentication required');
      const { user, session } = auth.authenticate(match[1]!);
      req.user = user;
      req.authSession = session;
      next();
      return;
    }

    const cookieToken = readCookie(req, sessionCookie);
    if (!cookieToken) throw unauthorized('Authentication required');
    const { user, session } = auth.authenticate(cookieToken);

    if (!SAFE_METHODS.has(req.method)) {
      const sent = req.get(CSRF_HEADER);
      if (!sent || !sameToken(sent, session.csrf)) throw forbidden(CSRF_FAILED);
    }
    req.user = user;
    req.authSession = session;
    next();
  };
}

/** Uses the role stored in the database, not the one in the token. */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') throw forbidden('Only admins can do that');
  next();
};

/** The authenticated user; only call after `requireAuth`. */
export function currentUser(req: { user?: User }): User {
  if (!req.user) throw unauthorized('Authentication required');
  return req.user;
}
