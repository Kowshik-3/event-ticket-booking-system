import type { CookieOptions, Request, Response } from 'express';
import type { SessionClaims } from '../services/authService';

/**
 * The browser keeps its login in two cookies:
 *
 * - SESSION_COOKIE holds the JWT. HttpOnly, so page scripts (and any injected script)
 *   can't read it; Path=/api, so it only goes to the API; SameSite=Strict, so other
 *   sites can't make the browser send it.
 * - CSRF_COOKIE holds the session's CSRF token (also a claim inside the JWT). Readable
 *   by the app's own scripts, which echo it in the CSRF_HEADER on every change. Another
 *   site can neither read it nor forge a match, because it must equal the signed claim.
 *
 * Both are Secure when served over HTTPS (production), and host-only (no Domain).
 */
export const SESSION_COOKIE = 'tb_session';
export const CSRF_COOKIE = 'tb_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const baseOptions = (secure: boolean): CookieOptions => ({ secure, sameSite: 'strict' });

export function setSessionCookies(res: Response, token: string, session: SessionClaims, nowMs: number, secure: boolean): void {
  const maxAge = Math.max(0, session.exp * 1000 - nowMs);
  res.cookie(SESSION_COOKIE, token, { ...baseOptions(secure), httpOnly: true, path: '/api', maxAge });
  res.cookie(CSRF_COOKIE, session.csrf, { ...baseOptions(secure), httpOnly: false, path: '/', maxAge });
}

export function clearSessionCookies(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, { ...baseOptions(secure), httpOnly: true, path: '/api' });
  res.clearCookie(CSRF_COOKIE, { ...baseOptions(secure), httpOnly: false, path: '/' });
}

/** One cookie from the request's Cookie header (no cookie-parser dependency needed). */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1 || part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}
