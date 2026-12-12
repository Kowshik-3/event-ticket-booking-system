import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/connection';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, runMigrations, schemaVersion, type Migration } from '../src/db/migrations';
import { SCHEMA_SQL } from '../src/db/schema';

const tables = (db: Database.Database) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map(
    (row) => row.name,
  );

/** A database as created before migrations existed: full schema, user_version 0. */
function createLegacyDatabase(path: string) {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA_SQL);
  db.prepare("INSERT INTO users (name, email, password_hash, role, created_at) VALUES ('Asha', 'asha@example.com', 'hash', 'user', '2030-01-01T00:00:00.000Z')").run();
  db.prepare(
    `INSERT INTO events (code, name, venue, category, description, starts_at, price_cents, seats_available, created_at, updated_at)
     VALUES ('ROCK-1', 'Rock', 'Arena', 'concert', '', '2030-02-01T18:00:00.000Z', 150050, 98, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z')`,
  ).run();
  db.prepare(
    `INSERT INTO bookings (user_id, event_id, tickets, unit_price_cents, total_price_cents, status, booked_at)
     VALUES (1, 1, 2, 150050, 300100, 'confirmed', '2030-01-02T00:00:00.000Z')`,
  ).run();
  expect(schemaVersion(db)).toBe(0);
  db.close();
}

describe('database migrations (PRAGMA user_version)', () => {
  let dir: string;
  let path: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ticketbooth-migrations-'));
    path = join(dir, 'test.db');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('lists migrations numbered 1..n, with the latest version equal to their count', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    expect(LATEST_SCHEMA_VERSION).toBe(MIGRATIONS.length);
  });

  it('creates a new database at the latest version with every table', () => {
    const db = openDatabase(path);
    expect(schemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(tables(db)).toEqual(['bookings', 'events', 'revoked_tokens', 'users']);
    db.close();
  });

  it('adopts a database created before migrations existed without losing data', () => {
    createLegacyDatabase(path);

    const db = openDatabase(path);
    expect(schemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(db.prepare('SELECT email FROM users').all()).toEqual([{ email: 'asha@example.com' }]);
    expect(db.prepare('SELECT code, price_cents, seats_available FROM events').get()).toEqual({
      code: 'ROCK-1',
      price_cents: 150050,
      seats_available: 98,
    });
    expect(db.prepare('SELECT tickets, total_price_cents, status FROM bookings').get()).toEqual({
      tickets: 2,
      total_price_cents: 300100,
      status: 'confirmed',
    });
    db.close();
  });

  it('is safe to run again and again', () => {
    createLegacyDatabase(path);
    for (let i = 0; i < 3; i++) openDatabase(path).close();

    const db = openDatabase(path);
    expect(runMigrations(db)).toEqual({ from: LATEST_SCHEMA_VERSION, to: LATEST_SCHEMA_VERSION, applied: [] });
    expect(db.prepare('SELECT COUNT(*) AS n FROM bookings').get()).toEqual({ n: 1 });
    db.close();
  });

  describe('with future migrations', () => {
    // Numbered after the real ones, so these tests keep working as migrations are added.
    const N = LATEST_SCHEMA_VERSION;
    const addNotes: Migration = {
      version: N + 1,
      name: 'add events.notes',
      up: (db) => db.exec("ALTER TABLE events ADD COLUMN notes TEXT NOT NULL DEFAULT ''"),
    };
    const addIndex: Migration = {
      version: N + 2,
      name: 'index events by venue',
      up: (db) => db.exec('CREATE INDEX idx_events_venue ON events (venue)'),
    };

    it('applies only pending migrations, in order, and keeps existing rows', () => {
      createLegacyDatabase(path);
      const db = openDatabase(path);

      expect(runMigrations(db, [...MIGRATIONS, addNotes])).toEqual({ from: N, to: N + 1, applied: [`${N + 1}: add events.notes`] });
      expect(db.prepare('SELECT code, notes FROM events').get()).toEqual({ code: 'ROCK-1', notes: '' });

      expect(runMigrations(db, [...MIGRATIONS, addNotes, addIndex])).toEqual({
        from: N + 1,
        to: N + 2,
        applied: [`${N + 2}: index events by venue`],
      });
      expect(runMigrations(db, [...MIGRATIONS, addNotes, addIndex]).applied).toEqual([]);
      db.close();
    });

    it('applies every pending migration in one run, from a legacy database', () => {
      createLegacyDatabase(path);
      const db = new Database(path);
      const result = runMigrations(db, [...MIGRATIONS, addNotes]);
      expect(result.from).toBe(0);
      expect(result.to).toBe(N + 1);
      expect(result.applied.map((name) => Number(name.split(':')[0]))).toEqual(Array.from({ length: N + 1 }, (_, i) => i + 1));
      db.close();
    });

    it('rolls back a failing migration completely, keeping earlier ones', () => {
      const db = openDatabase(path);
      const broken: Migration = {
        version: N + 2,
        name: 'half-finished change',
        up: (d) => {
          d.exec('CREATE TABLE half_done (id INTEGER)');
          throw new Error('boom');
        },
      };

      expect(() => runMigrations(db, [...MIGRATIONS, addNotes, broken])).toThrow('boom');
      expect(schemaVersion(db)).toBe(N + 1);
      expect(tables(db)).not.toContain('half_done');
      expect(db.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('events') WHERE name = 'notes'").get()).toEqual({ n: 1 });
      db.close();
    });

    it('rejects migrations that are not numbered 1, 2, 3, …', () => {
      const db = openDatabase(path);
      expect(() => runMigrations(db, [...MIGRATIONS, addIndex])).toThrow('numbered 1, 2, 3');
      expect(schemaVersion(db)).toBe(N);
      db.close();
    });
  });

  describe('migration 2: events with bookings cannot be deleted', () => {
    it('blocks deleting an event with bookings at the database level, keeping the bookings', () => {
      createLegacyDatabase(path);
      const db = openDatabase(path);
      expect(() => db.prepare('DELETE FROM events WHERE id = 1').run()).toThrow('event has bookings');
      expect(db.prepare('SELECT COUNT(*) AS n FROM bookings').get()).toEqual({ n: 1 });
      expect(db.prepare('SELECT COUNT(*) AS n FROM events').get()).toEqual({ n: 1 });
      db.close();
    });

    it('still allows deleting an event without bookings', () => {
      createLegacyDatabase(path);
      const db = openDatabase(path);
      db.prepare('DELETE FROM bookings').run();
      expect(db.prepare('DELETE FROM events WHERE id = 1').run().changes).toBe(1);
      db.close();
    });
  });

  it('refuses to open a database newer than this code, and leaves it untouched', () => {
    const db = openDatabase(path);
    db.pragma(`user_version = ${LATEST_SCHEMA_VERSION + 1}`);
    db.close();

    expect(() => openDatabase(path)).toThrow(`newer than this version of Ticketbooth supports (${LATEST_SCHEMA_VERSION})`);

    const check = new Database(path, { readonly: true });
    expect(schemaVersion(check)).toBe(LATEST_SCHEMA_VERSION + 1);
    check.close();
  });
});
