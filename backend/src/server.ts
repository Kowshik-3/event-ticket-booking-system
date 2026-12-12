import 'dotenv/config';
import { createApp } from './app';
import { loadConfig, type AppConfig } from './config';
import { openDatabase } from './db/connection';
import { jsonLinesSink } from './http/requestLogging';
import { assertStaticDir } from './http/staticFrontend';

/**
 * Replaced with "production" by the production build (see `npm run build`). The compiled
 * server then always requires a strong JWT_SECRET, even if NODE_ENV=development is set.
 * Undefined when running the TypeScript source with tsx (`npm run dev`).
 */
declare const __TICKETBOOTH_BUILD_ENV__: string | undefined;
const productionBuild = typeof __TICKETBOOTH_BUILD_ENV__ === 'string' && __TICKETBOOTH_BUILD_ENV__ === 'production';

let config: AppConfig;
try {
  config = loadConfig(process.env, { productionBuild });
  // Checked before the database is opened, so a bad setting has no side effects.
  if (config.staticDir) assertStaticDir(config.staticDir);
} catch (error) {
  console.error(`Configuration error: ${error instanceof Error ? error.message : String(error)}`);
  console.error('The server was not started. See backend/.env.example and the README "Production" section.');
  process.exit(1);
}

if (config.isProduction && !config.secureCookies) {
  console.warn('COOKIE_SECURE=false: login cookies will also be sent over plain HTTP. Only do this for local testing.');
}

if (config.usingDevSecret) {
  console.warn('JWT_SECRET is not set: using the development-only fallback secret. Never do this in production.');
}

const db = openDatabase(config.dbPath);
const app = createApp({
  db,
  jwtSecret: config.jwtSecret,
  jwtExpiresIn: config.jwtExpiresIn,
  clientOrigin: config.clientOrigin,
  staticDir: config.staticDir,
  trustProxy: config.trustProxy,
  secureCookies: config.secureCookies,
  requestLog: jsonLinesSink,
});

const server = app.listen(config.port, () => {
  const serving = config.staticDir ? `, serving frontend from ${config.staticDir}` : '';
  console.log(
    `Ticketbooth API listening on http://localhost:${config.port} (${config.nodeEnv}, database: ${config.dbPath}${serving})`,
  );
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
