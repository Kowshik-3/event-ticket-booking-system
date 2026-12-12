import type Database from 'better-sqlite3';
import { SCHEMA_SQL } from './schema';

type DB = Database.Database;

/**
 * One step of the database schema, identified by the version it upgrades to.
 *
 * Rules (they are what make migrations safe):
 * - Never edit or reorder a migration once it has shipped: add a new one instead.
 * - Versions are 1, 2, 3, … with no gaps; the database's PRAGMA user_version records
 *   the last one applied.
 * - Each migration runs in its own transaction together with the version bump, so it is
 *   applied completely or not at all. Don't use statements that can't run inside a
 *   transaction (VACUUM, PRAGMA foreign_keys/journal_mode).
 */
export interface Migration {
  version: number;
  name: string;
  up(db: DB): void;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'baseline schema (users, events, bookings)',
    // IF NOT EXISTS lets databases created before migrations existed (user_version 0,
    // tables already present) adopt version 1 without any change to their data.
    up: (db) => db.exec(SCHEMA_SQL),
  },
  {
    version: 2,
    name: 'keep bookings: block deleting events that have bookings',
    // bookings.event_id is ON DELETE CASCADE (migration 1). This trigger runs before that
    // cascade and aborts the delete, so no code path can erase customers' bookings by
    // deleting their event. (A trigger avoids rebuilding the bookings table.)
    up: (db) =>
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS events_keep_bookings
        BEFORE DELETE ON events
        WHEN EXISTS (SELECT 1 FROM bookings WHERE event_id = OLD.id)
        BEGIN
          SELECT RAISE(ABORT, 'event has bookings');
        END;
      `),
  },
  {
    version: 3,
    name: 'revoked sessions: tokens ended by logout',
    // One row per logged-out token (its jti), kept until the token would have expired
    // anyway; rows past expires_at (Unix seconds) are pruned on logout.
    up: (db) =>
      db.exec(`
        CREATE TABLE IF NOT EXISTS revoked_tokens (
          jti        TEXT    PRIMARY KEY,
          expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires ON revoked_tokens (expires_at);
      `),
  },
  {
    version: 4,
    name: 'booking request keys: a retried booking request returns the first booking',
    // The client sends one Idempotency-Key per booking attempt. Unique per user, so the
    // same key can never create a second booking, even from parallel retries. Existing
    // bookings keep NULL (partial index: NULLs don't count).
    up: (db) =>
      db.exec(`
        ALTER TABLE bookings ADD COLUMN request_key TEXT;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_user_request_key
          ON bookings (user_id, request_key) WHERE request_key IS NOT NULL;
      `),
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS.length;

export function schemaVersion(db: DB): number {
  return db.pragma('user_version', { simple: true }) as number;
}

export interface MigrationResult {
  from: number;
  to: number;
  applied: string[];
}

/**
 * Brings the database up to the latest schema version. Safe to run any number of
 * times and from several processes: each step takes the write lock (BEGIN IMMEDIATE)
 * and re-checks the version before applying, so no step can run twice.
 * Refuses to touch a database that is newer than this code.
 */
export function runMigrations(db: DB, migrations: readonly Migration[] = MIGRATIONS): MigrationResult {
  validateMigrations(migrations);
  const latest = migrations.length;
  const from = schemaVersion(db);
  if (from > latest) {
    throw new Error(
      `Database schema version ${from} is newer than this version of Ticketbooth supports (${latest}). ` +
        'Upgrade the application, or restore a backup made with this version.',
    );
  }

  const applied: string[] = [];
  for (const migration of migrations) {
    if (migration.version <= from) continue;
    const step = db.transaction(() => {
      if (schemaVersion(db) >= migration.version) return false;
      migration.up(db);
      db.pragma(`user_version = ${migration.version}`);
      return true;
    });
    if (step.immediate()) applied.push(`${migration.version}: ${migration.name}`);
  }
  return { from, to: schemaVersion(db), applied };
}

function validateMigrations(migrations: readonly Migration[]): void {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(`Migrations must be numbered 1, 2, 3, … in order; found version ${migration.version} at position ${index + 1}`);
    }
  });
}
