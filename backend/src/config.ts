/**
 * Runtime configuration, read once from environment variables.
 * Nothing secret has a production default: in production JWT_SECRET is mandatory
 * and must be a long random value, or the server refuses to start.
 */
export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  dbPath: string;
  jwtSecret: string;
  /** True when the development-only fallback secret is in use (never in production). */
  usingDevSecret: boolean;
  jwtExpiresIn: string;
  clientOrigin: string;
  /** Folder with the built frontend (frontend/dist) to serve, or undefined for API only. */
  staticDir: string | undefined;
  /** Express "trust proxy": false (default), true, a hop count, or addresses like "loopback". */
  trustProxy: boolean | number | string;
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
    clientOrigin: env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173',
    staticDir: env.STATIC_DIR?.trim() || undefined,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
  };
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
 * TRUST_PROXY: unset or "false" → off; "true" → trust every proxy; "1", "2", … → that
 * many hops; anything else (e.g. "loopback" or "10.0.0.0/8") is passed to Express as-is.
 */
export function parseTrustProxy(value: string | undefined): boolean | number | string {
  const v = value?.trim();
  if (!v || v.toLowerCase() === 'false') return false;
  if (v.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}
