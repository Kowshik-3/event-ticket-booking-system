import 'dotenv/config';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { dbPathFromEnv } from '../config';
import { backupDatabase, backupTimestamp } from '../db/backup';

/**
 * `npm run backup [-- <file>]`: writes a consistent, integrity-checked copy of DB_PATH.
 * Safe while the server is running. Default file: $BACKUP_DIR (./backups) /
 * ticketbooth-<timestamp>.db. Never overwrites an existing file.
 */
async function main() {
  const dbPath = dbPathFromEnv();
  const destination =
    process.argv.slice(2).find((arg) => !arg.startsWith('-')) ??
    join(process.env.BACKUP_DIR?.trim() || './backups', `ticketbooth-${backupTimestamp()}.db`);

  if (!existsSync(dbPath)) throw new Error(`No database at ${dbPath} (check DB_PATH and the folder you run this from)`);
  // A plain connection: no pragmas or migrations, so taking a backup changes nothing.
  const db = new Database(dbPath, { fileMustExist: true });
  try {
    const info = await backupDatabase(db, destination);
    console.log(`Backup written: ${info.path} (${info.bytes.toLocaleString('en-US')} bytes, schema version ${info.schemaVersion}, integrity ok)`);
  } finally {
    db.close();
  }
}

main().catch((error: Error) => {
  console.error(`Backup failed: ${error.message}`);
  process.exit(1);
});
