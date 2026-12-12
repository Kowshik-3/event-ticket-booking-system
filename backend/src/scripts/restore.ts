import 'dotenv/config';
import { dbPathFromEnv } from '../config';
import { inspectBackup, restoreDatabase } from '../db/backup';

/**
 * `npm run restore -- <backup-file> --yes`: replaces DB_PATH with the backup.
 * Stop the server first. The current database is kept as <db>.pre-restore-<timestamp>.
 * Without --yes it only checks the backup and says what would happen.
 */
async function main() {
  const args = process.argv.slice(2);
  const backupFile = args.find((arg) => !arg.startsWith('-'));
  if (!backupFile) {
    throw new Error('Usage: npm run restore -- <backup-file> --yes');
  }
  const dbPath = dbPathFromEnv();

  if (!args.includes('--yes')) {
    const info = inspectBackup(backupFile);
    console.log(`Backup OK: ${info.path} (schema version ${info.schemaVersion}, integrity ok).`);
    console.log(`This would REPLACE ${dbPath} (the current file is kept as a .pre-restore copy).`);
    console.log('Stop the server, then run again with --yes to restore.');
    return;
  }

  const result = await restoreDatabase(backupFile, dbPath);
  console.log(`Restored ${result.databasePath} from ${result.restoredFrom.path} (schema version ${result.schemaVersion}).`);
  if (result.safetyCopy) console.log(`The previous database was saved as ${result.safetyCopy}`);
  console.log('You can start the server again.');
}

main().catch((error: Error) => {
  console.error(`Restore failed: ${error.message}`);
  process.exit(1);
});
