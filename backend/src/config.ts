/**
 * Runtime configuration, read once from environment variables.
 * Nothing secret has a production default: in production JWT_SECRET is mandatory
 * and must be a long random value, or the server refuses to start.
 */
import express from 'express';

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  dbPath: string;
  jwtSecret: string;
  /** True when the development-only fallback secret is in use (never in production). */
  usingDevSecret: boolean;
  jwtExpiresIn: string;
  /** CORS origin for Bearer clients on another origin, or false (none). See parseClientOrigin. */
  clientOrigin: string | false;
  /** Folder with the built frontend (frontend/dist) to serve, or undefined for API only. */
  staticDir: string | undefined;
  /** Trusted reverse proxies (addresses or subnets), or false. See parseTrustProxy. */
  trustProxy: false | string;
  /** Session cookies are Secure (HTTPS only) and HSTS is sent. COOKIE_SECURE; defaults to isProduction. */
  secureCookies: boolean;
}

export interface ConfigOptions {
  /**
   * True for the compiled production server (`npm start`). It then defaults NODE_ENV
   * to `production` and ALWAYS requires a strong JWT_SECRET, whatever NODE_ENV says:
   * only the TypeScript sources (`npm run dev`, tests) may use the development fallback.
   */
  productionBuild?: boolean;
}

/** Used only outside production so `npm run dev` works without any setup. */
export const DEV_ONLY_JWT_SECRET = 'dev-only-insecure-secret-do-not-use-in-production';

/** Shortest JWT_SECRET accepted in production (32 characters ≈ 256 bits for HS256 when random). */
export const MIN_PRODUCTION_SECRET_LENGTH = 32;

export const DEFAULT_DB_PATH = './data/ticketbooth.db';

/** DB_PATH, for the server and the database scripts (which don't need JWT_SECRET). */
export function dbPathFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  return env.DB_PATH?.trim() || DEFAULT_DB_PATH;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, options: ConfigOptions = {}): AppConfig {
  const productionBuild = options.productionBuild === true;
  const nodeEnv = env.NODE_ENV?.trim() || (productionBuild ? 'production' : 'development');
  const isProduction = nodeEnv === 'production';
  const jwtSecret = env.JWT_SECRET?.trim();

  if (productionBuild) {
    assertStrongSecret(jwtSecret, 'for the production build (npm start)');
  } else if (isProduction) {
    assertStrongSecret(jwtSecret, 'when NODE_ENV=production');
  }

  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`PORT must be a valid port number, got "${env.PORT}"`);
  }

  return {
    nodeEnv,
    isProduction,
    port,
    dbPath: dbPathFromEnv(env),
    jwtSecret: jwtSecret || DEV_ONLY_JWT_SECRET,
    usingDevSecret: !jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN?.trim() || '8h',
    clientOrigin: parseClientOrigin(env.CLIENT_ORIGIN, isProduction),
    staticDir: env.STATIC_DIR?.trim() || undefined,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    secureCookies: parseBoolean('COOKIE_SECURE', env.COOKIE_SECURE, isProduction),
  };
}

export const DEV_CLIENT_ORIGIN = 'http://localhost:5173';

/**
 * CLIENT_ORIGIN: one browser origin (scheme://host[:port], nothing after it) allowed to
 * call the API with CORS. Only Bearer-token clients can use it: CORS never allows
 * credentials, so the session cookies only ever work same-origin. The web app itself is
 * always same-origin (it calls /api on its own origin), so it doesn't need this.
 * Unset: the Vite dev origin in development, none in production. "false"/"none": none.
 * A trailing slash or path would never match a browser's Origin header, and "*" would let
 * any site in, so both are refused.
 */
export function parseClientOrigin(value: string | undefined, isProduction: boolean): string | false {
  const v = value?.trim();
  if (!v) return isProduction ? false : DEV_CLIENT_ORIGIN;
  if (['false', 'none'].includes(v.toLowerCase())) return false;
  let origin: string;
  try {
    const url = new URL(v);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('not http(s)');
    origin = url.origin;
  } catch {
    throw new Error(`CLIENT_ORIGIN must be an origin such as https://app.example.com, got "${v}"`);
  }
  if (origin !== v) {
    throw new Error(
      `CLIENT_ORIGIN must be just the origin (scheme, host and port, no path or trailing slash): use "${origin}" instead of "${v}"`,
    );
  }
  return origin;
}

/** Settings that are allowed but probably a mistake; the server prints these at startup. */
export function configWarnings(config: AppConfig): string[] {
  const warnings: string[] = [];
  if (config.isProduction && !config.secureCookies) {
    warnings.push('COOKIE_SECURE=false: login cookies will also be sent over plain HTTP. Only do this for local testing.');
  }
  if (config.isProduction && config.clientOrigin) {
    const host = new URL(config.clientOrigin).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      warnings.push(
        `CLIENT_ORIGIN=${config.clientOrigin} in production allows CORS from a development origin. The web app doesn't need CORS; remove CLIENT_ORIGIN from .env unless you use it on purpose.`,
      );
    }
  }
  return warnings;
}

/** "true"/"false" (any case), or `fallback` when unset. Anything else is a configuration error. */
function parseBoolean(name: string, value: string | undefined, fallback: boolean): boolean {
  const v = value?.trim().toLowerCase();
  if (!v) return fallback;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new Error(`${name} must be "true" or "false", got "${value}"`);
}

/** Throws unless `secret` is set, long enough and not the development fallback. */
function assertStrongSecret(secret: string | undefined, context: string): asserts secret is string {
  if (!secret) {
    throw new Error(`JWT_SECRET must be set ${context}`);
  }
  if (secret.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters ${context}`);
  }
  if (secret === DEV_ONLY_JWT_SECRET) {
    throw new Error(`JWT_SECRET must not be the development fallback secret ${context}`);
  }
}

/**
 * TRUST_PROXY: the reverse proxies whose X-Forwarded-For header may be believed, as
 * addresses, subnets or Express's names (loopback, linklocal, uniquelocal), comma-separated.
 * Unset or "false": none, so the TCP peer is the client (right when nothing is in front).
 *
 * Address-based trust only believes the header when the connection really comes from a
 * listed proxy, so a client that reaches the API directly can't fake its address.
 * "true" and hop counts ("1", "2") are refused: Express would then believe a forged
 * header from anyone who can connect directly ("true" even behind the proxy).
 */
export function parseTrustProxy(value: string | undefined): false | string {
  const v = value?.trim();
  if (!v || v.toLowerCase() === 'false') return false;

  const entries = v.split(',').map((entry) => entry.trim()).filter(Boolean);
  for (const entry of entries) {
    if (entry.toLowerCase() === 'true' || /^\d+$/.test(entry)) {
      throw new Error(
        `TRUST_PROXY=${entry} is not allowed: it would let clients fake their address with an X-Forwarded-For header. ` +
          'Give the proxy\'s address or subnet instead, e.g. TRUST_PROXY=loopback (proxy on the same machine) or TRUST_PROXY=10.0.0.0/8.',
      );
    }
  }
  const normalised = entries.join(', ');
  try {
    express().set('trust proxy', normalised); // the same parser the app uses
  } catch (error) {
    throw new Error(`TRUST_PROXY is not valid (${error instanceof Error ? error.message : String(error)}). Use addresses, subnets or loopback, comma-separated.`);
  }
  return normalised;
}
