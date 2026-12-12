import type { CookieOptions, Request, Response } from 'express';
import type { SessionClaims } from '../services/authService';

/**
 * The browser keeps its login in two cookies:
 *
 * - the session cookie holds the JWT. HttpOnly, so page scripts (and any injected
 *   script) can't read it; SameSite=Strict, so other sites can't make the browser send it.
 * - the CSRF cookie holds the session's CSRF token (also a claim inside the JWT). Readable
 *   by the app's own scripts, which echo it in the CSRF_HEADER on every change. Another
 *   site can neither read it nor forge a match, because it must equal the signed claim.
 *
 * Over HTTPS (secure: production) both are Secure and use the __Host- prefix: the browser
 * then refuses any such cookie that isn't Secure, host-only and Path=/, so a neighbouring
 * subdomain (evil.example.com) can't plant its own session or CSRF cookie for this site.
 * Plain-HTTP development can't use the prefix (it requires Secure), so the names differ.
 */
export const SESSION_COOKIE = 'tb_session';
export const CSRF_COOKIE = 'tb_csrf';
export const SECURE_PREFIX = '__Host-';
export const CSRF_HEADER = 'x-csrf-token';

export interface CookieNames {
  session: string;
  csrf: string;
}

export function cookieNames(secure: boolean): CookieNames {
  const prefix = secure ? SECURE_PREFIX : '';
  return { session: prefix + SESSION_COOKIE, csrf: prefix + CSRF_COOKIE };
}

// Path=/ and no Domain: required by __Host-, and the same in development for consistency.
const baseOptions = (secure: boolean): CookieOptions => ({ secure, sameSite: 'strict', path: '/' });

export function setSessionCookies(res: Response, token: string, session: SessionClaims, nowMs: number, secure: boolean): void {
  const names = cookieNames(secure);
  const maxAge = Math.max(0, session.exp * 1000 - nowMs);
  res.cookie(names.session, token, { ...baseOptions(secure), httpOnly: true, maxAge });
  res.cookie(names.csrf, session.csrf, { ...baseOptions(secure), httpOnly: false, maxAge });
}

export function clearSessionCookies(res: Response, secure: boolean): void {
  const names = cookieNames(secure);
  res.clearCookie(names.session, { ...baseOptions(secure), httpOnly: true });
  res.clearCookie(names.csrf, { ...baseOptions(secure), httpOnly: false });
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
