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
}

export interface ConfigOptions {
  /**
   * NODE_ENV to assume when the variable is not set. `development` for `npm run dev`
   * and the tests; the production build passes `production`, so a forgotten
   * NODE_ENV can never fall back to the development secret.
   */
  defaultNodeEnv?: string;
}

/** Used only outside production so `npm run dev` works without any setup. */
export const DEV_ONLY_JWT_SECRET = 'dev-only-insecure-secret-do-not-use-in-production';

/** Shortest JWT_SECRET accepted in production (32 characters ≈ 256 bits for HS256 when random). */
export const MIN_PRODUCTION_SECRET_LENGTH = 32;

export function loadConfig(env: NodeJS.ProcessEnv = process.env, options: ConfigOptions = {}): AppConfig {
  const nodeEnv = env.NODE_ENV?.trim() || options.defaultNodeEnv || 'development';
  const isProduction = nodeEnv === 'production';
  const jwtSecret = env.JWT_SECRET?.trim();

  if (isProduction) {
    if (!jwtSecret) {
      throw new Error('JWT_SECRET must be set when NODE_ENV=production');
    }
    if (jwtSecret.length < MIN_PRODUCTION_SECRET_LENGTH) {
      throw new Error(
        `JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters when NODE_ENV=production`,
      );
    }
    if (jwtSecret === DEV_ONLY_JWT_SECRET) {
      throw new Error('JWT_SECRET must not be the development fallback secret when NODE_ENV=production');
    }
  }

  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`PORT must be a valid port number, got "${env.PORT}"`);
  }

  return {
    nodeEnv,
    isProduction,
    port,
    dbPath: env.DB_PATH?.trim() || './data/ticketbooth.db',
    jwtSecret: jwtSecret || DEV_ONLY_JWT_SECRET,
    usingDevSecret: !jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN?.trim() || '8h',
    clientOrigin: env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173',
    staticDir: env.STATIC_DIR?.trim() || undefined,
  };
}
