import 'dotenv/config';
import { createApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db/connection';

const config = loadConfig();
const db = openDatabase(config.dbPath);
const app = createApp({
  db,
  jwtSecret: config.jwtSecret,
  jwtExpiresIn: config.jwtExpiresIn,
  clientOrigin: config.clientOrigin,
});

if (!process.env.JWT_SECRET) {
  console.warn('JWT_SECRET is not set: using the development-only fallback secret.');
}

const server = app.listen(config.port, () => {
  console.log(`Ticketbooth API listening on http://localhost:${config.port} (database: ${config.dbPath})`);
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
