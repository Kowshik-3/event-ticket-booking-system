import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase, type DB } from './connection';
import { LATEST_SCHEMA_VERSION, schemaVersion } from './migrations';

export interface BackupInfo {
  path: string;
  bytes: number;
  schemaVersion: number;
}

/** File-name-safe timestamp, e.g. 2026-12-12T10-15-02-120Z. */
export const backupTimestamp = (date = new Date()) => date.toISOString().replace(/[:.]/g, '-');

/**
 * Copies a live database to `destination` with SQLite's online backup API, so it is a
 * consistent snapshot even while the server is running and writing.
 *
 * The copy is written to a temporary file and only renamed into place once it has been
 * switched to a single self-contained file (no -wal/-shm) and has passed
 * PRAGMA integrity_check. An existing file at `destination` is never overwritten.
 */
export async function backupDatabase(db: DB, destination: string): Promise<BackupInfo> {
  const target = resolve(destination);
  if (existsSync(target)) throw new Error(`Backup file already exists: ${target}`);
  mkdirSync(dirname(target), { recursive: true });

  const partial = `${target}.partial`;
  rmSync(partial, { force: true });
  try {
    await db.backup(partial);
    const copy = new Database(partial);
    try {
      copy.pragma('journal_mode = DELETE');
      assertIntegrity(copy, partial);
    } finally {
      copy.close();
    }
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  return inspectBackup(target);
}

/**
 * Checks that `file` is a readable, intact Ticketbooth database this version can use,
 * and returns its details. Throws with a clear message otherwise.
 */
export function inspectBackup(file: string): BackupInfo {
  const path = resolve(file);
  if (!existsSync(path)) throw new Error(`Backup file not found: ${path}`);

  const notReadable = (error: unknown) =>
    new Error(`Not a readable SQLite database: ${path} (${(error as Error).message})`);
  let db: DB;
  try {
    db = new Database(path, { readonly: true, fileMustExist: true });
  } catch (error) {
    throw notReadable(error);
  }
  try {
    // SQLite only reads the file on the first query, so a junk file fails here.
    try {
      db.pragma('schema_version', { simple: true });
    } catch (error) {
      throw notReadable(error);
    }
    assertIntegrity(db, path);
    const version = schemaVersion(db);
    const hasEvents = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'events'").get();
    if (!hasEvents) throw new Error(`Not a Ticketbooth database (no events table): ${path}`);
    if (version > LATEST_SCHEMA_VERSION) {
      throw new Error(
        `Backup schema version ${version} is newer than this version of Ticketbooth supports (${LATEST_SCHEMA_VERSION}): ${path}`,
      );
    }
    return { path, bytes: statSync(path).size, schemaVersion: version };
  } finally {
    db.close();
  }
}

export interface RestoreResult {
  restoredFrom: BackupInfo;
  databasePath: string;
  /** Copy of the database that was replaced, or undefined if there was none. */
  safetyCopy: string | undefined;
  schemaVersion: number;
}

/**
 * Replaces the database at `databasePath` with the backup at `backupFile`.
 * STOP THE SERVER FIRST: the database file must not be open in another process.
 *
 * 1. The backup is checked (integrity, Ticketbooth schema, not newer than this code).
 * 2. The current database, if any, is first saved as `<db>.pre-restore-<timestamp>`.
 * 3. The database and its -wal/-shm files are replaced with a copy of the backup.
 * 4. Migrations run, so a backup from an older version is upgraded.
 */
export async function restoreDatabase(backupFile: string, databasePath: string): Promise<RestoreResult> {
  const restoredFrom = inspectBackup(backupFile);
  const target = resolve(databasePath);
  if (restoredFrom.path === target) throw new Error('The backup file and the database are the same file');

  let safetyCopy: string | undefined;
  if (existsSync(target)) {
    const current = new Database(target, { fileMustExist: true, timeout: 0 });
    try {
      assertNotInUse(current, target);
      safetyCopy = (await backupDatabase(current, `${target}.pre-restore-${backupTimestamp()}`)).path;
    } finally {
      current.close();
    }
  }

  try {
    for (const file of [target, `${target}-wal`, `${target}-shm`]) rmSync(file, { force: true });
  } catch (error) {
    throw new Error(
      `Could not replace ${target}: is the server still running? Stop it and try again. (${(error as Error).message})`,
    );
  }

  mkdirSync(dirname(target), { recursive: true });
  const source = new Database(restoredFrom.path, { readonly: true, fileMustExist: true });
  try {
    await source.backup(target);
  } finally {
    source.close();
  }

  const restored = openDatabase(target); // WAL mode + migrations
  try {
    return { restoredFrom, databasePath: target, safetyCopy, schemaVersion: schemaVersion(restored) };
  } finally {
    restored.close();
  }
}

/**
 * Throws if another connection (normally the running server) has the database open.
 * SQLite only lets a database leave WAL mode when no other connection is using it, so
 * the switch to DELETE mode doubles as a reliable, cross-platform "in use" check.
 * On failure nothing has changed; on success the file is about to be replaced anyway.
 */
function assertNotInUse(db: DB, path: string): void {
  const inUse = new Error(`${path} is open in another process: is the server still running? Stop it and try again.`);
  let mode: unknown;
  try {
    mode = db.pragma('journal_mode = DELETE', { simple: true });
  } catch {
    throw inUse;
  }
  if (mode !== 'delete') throw inUse;
}

function assertIntegrity(db: DB, path: string): void {
  const result = db.pragma('integrity_check', { simple: true });
  if (result !== 'ok') throw new Error(`Integrity check failed for ${path}: ${String(result)}`);
}
