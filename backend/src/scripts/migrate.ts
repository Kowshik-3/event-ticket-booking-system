import 'dotenv/config';
import Database from 'better-sqlite3';
import { dbPathFromEnv } from '../config';
import { openDatabase } from '../db/connection';
import { LATEST_SCHEMA_VERSION, schemaVersion } from '../db/migrations';

/**
 * `npm run migrate`: applies pending migrations to DB_PATH and prints the schema version.
 * The server also migrates on startup; this lets you do it (and see the result) first.
 * `npm run migrate -- --status` only reports, without changing anything.
 */
function main() {
  const dbPath = dbPathFromEnv();

  if (process.argv.includes('--status')) {
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      const version = schemaVersion(db);
      console.log(`${dbPath}: schema version ${version} (latest ${LATEST_SCHEMA_VERSION})${version < LATEST_SCHEMA_VERSION ? ' - migrations pending' : ''}`);
    } finally {
      db.close();
    }
    return;
  }

  const before = new Database(dbPath);
  const from = schemaVersion(before);
  before.close();

  const db = openDatabase(dbPath);
  try {
    const to = schemaVersion(db);
    console.log(from === to ? `${dbPath}: already at schema version ${to}, nothing to do.` : `${dbPath}: migrated from schema version ${from} to ${to}.`);
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  console.error(`Migration failed: ${(error as Error).message}`);
  process.exit(1);
}
