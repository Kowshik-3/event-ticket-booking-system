import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { runMigrations } from './migrations';

export type DB = Database.Database;

/**
 * Opens (creating if needed) the SQLite database file and brings its schema up to
 * date with the migrations in ./migrations.ts. The data lives in a file on disk,
 * never only in memory.
 */
export function openDatabase(filePath: string): DB {
  const absolutePath = resolve(filePath);
  mkdirSync(dirname(absolutePath), { recursive: true });

  const db = new Database(absolutePath);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    runMigrations(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

/** True for SQLite UNIQUE constraint violations, used as a last line of defence against races. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}
