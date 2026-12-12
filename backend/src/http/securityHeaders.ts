import type { RequestHandler } from 'express';

/**
 * Content Security Policy for the web app's pages. Only the app's own scripts run: no
 * inline scripts, no eval, no plugins, and nothing may frame the page. Styles and fonts
 * may also come from Google Fonts, which index.html loads.
 */
export const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** API responses are data, never documents: nothing in them may load or run. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

const HSTS_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

const isApiPath = (path: string) => path === '/api' || path.startsWith('/api/');

/**
 * Security headers on every response (what the helmet package would set, without the dependency).
 * `hsts` only when the site is served over HTTPS: browsers then refuse plain HTTP for 180 days.
 */
export function securityHeaders({ hsts }: { hsts: boolean }): RequestHandler {
  return (req, res, next) => {
    const api = isApiPath(req.path);
    res.setHeader('Content-Security-Policy', api ? API_CSP : PAGE_CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    if (hsts) res.setHeader('Strict-Transport-Security', `max-age=${HSTS_MAX_AGE_SECONDS}`);
    // Personal data (bookings, profile) must not sit in shared or browser caches.
    if (api) res.setHeader('Cache-Control', 'no-store');
    next();
  };
}
