/**
 * Runtime configuration, read once from environment variables.
 * Nothing secret has a production default: JWT_SECRET is mandatory when NODE_ENV=production.
 */
export interface AppConfig {
  nodeEnv: string;
  port: number;
  dbPath: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  clientOrigin: string;
}

/** Used only outside production so `npm run dev` works without any setup. */
const DEV_ONLY_JWT_SECRET = 'dev-only-insecure-secret-do-not-use-in-production';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const jwtSecret = env.JWT_SECRET?.trim();

  if (!jwtSecret && nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set when NODE_ENV=production');
  }

  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`PORT must be a valid port number, got "${env.PORT}"`);
  }

  return {
    nodeEnv,
    port,
    dbPath: env.DB_PATH?.trim() || './data/ticketbooth.db',
    jwtSecret: jwtSecret || DEV_ONLY_JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN?.trim() || '8h',
    clientOrigin: env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173',
  };
}
