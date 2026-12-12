import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { backupDatabase, backupTimestamp, inspectBackup, restoreDatabase } from '../src/db/backup';
import { openDatabase, type DB } from '../src/db/connection';
import { LATEST_SCHEMA_VERSION, schemaVersion } from '../src/db/migrations';
import { SCHEMA_SQL } from '../src/db/schema';
import { bearer, book, createAdmin, createEvent, createTestContext, registerUser, TEST_SECRET, type TestContext } from './helpers';

const count = (db: DB, table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('database backup and restore', () => {
  let ctx: TestContext;
  let dir: string;

  beforeEach(() => {
    ctx = createTestContext();
    dir = mkdtempSync(join(tmpdir(), 'ticketbooth-backup-'));
  });
  afterEach(() => {
    ctx.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Real data through the API: an admin, a customer, an event and a booking. */
  async function seed() {
    const admin = await createAdmin(ctx);
    const customer = await registerUser(ctx.app);
    const event = await createEvent(ctx, admin, { seatsAvailable: 10, price: 1499.5 });
    await book(ctx, customer, event.id, 3);
    return { admin, customer, event };
  }

  it('writes a consistent, self-contained, integrity-checked copy while the database is open', async () => {
    await seed();
    const file = join(dir, 'nested', 'backup.db');

    const info = await backupDatabase(ctx.db, file);

    expect(info).toEqual({ path: file, bytes: expect.any(Number), schemaVersion: LATEST_SCHEMA_VERSION });
    expect(info.bytes).toBeGreaterThan(0);
    expect(readdirSync(join(dir, 'nested'))).toEqual(['backup.db']); // no -wal, -shm or .partial
    const copy = new Database(file, { readonly: true });
    expect(copy.pragma('journal_mode', { simple: true })).toBe('delete');
    expect(count(copy, 'users')).toBe(2);
    expect(copy.prepare('SELECT tickets, total_price_cents FROM bookings').get()).toEqual({ tickets: 3, total_price_cents: 449850 });
    copy.close();
  });

  it('does not overwrite an existing backup file', async () => {
    const file = join(dir, 'backup.db');
    writeFileSync(file, 'keep me');
    await expect(backupDatabase(ctx.db, file)).rejects.toThrow('already exists');
  });

  it('restores a backup into a new database file that the app can use', async () => {
    const { customer, event } = await seed();
    const file = join(dir, 'backup.db');
    await backupDatabase(ctx.db, file);

    const target = join(dir, 'restored', 'ticketbooth.db');
    const result = await restoreDatabase(file, target);
    expect(result).toEqual({
      restoredFrom: expect.objectContaining({ path: file }),
      databasePath: target,
      safetyCopy: undefined,
      schemaVersion: LATEST_SCHEMA_VERSION,
    });

    const restored = openDatabase(target);
    try {
      const app = createApp({ db: restored, clock: ctx.clock, jwtSecret: TEST_SECRET, bcryptRounds: 4 });
      const res = await request(app).get('/api/bookings/me').set('Authorization', bearer(customer));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({ eventId: event.id, tickets: 3, totalPrice: 4498.5 });
      expect(restored.pragma('journal_mode', { simple: true })).toBe('wal');
    } finally {
      restored.close();
    }
  });

  it('replaces an existing database, keeping a pre-restore safety copy of it', async () => {
    await seed();
    const file = join(dir, 'backup.db');
    await backupDatabase(ctx.db, file);

    // Later changes that the restore should undo.
    const target = ctx.dbPath;
    await registerUser(ctx.app);
    expect(count(ctx.db, 'users')).toBe(3);
    ctx.db.close();

    const result = await restoreDatabase(file, target);

    const restored = openDatabase(target);
    expect(count(restored, 'users')).toBe(2);
    restored.close();
    expect(result.safetyCopy).toMatch(/\.pre-restore-\d{4}-\d{2}-\d{2}T[\d-]+Z$/);
    const safety = new Database(result.safetyCopy!, { readonly: true });
    expect(count(safety, 'users')).toBe(3);
    safety.close();
  });

  it('upgrades a backup made before migrations existed', async () => {
    const legacy = join(dir, 'legacy.db');
    const old = new Database(legacy);
    old.exec(SCHEMA_SQL);
    old.prepare("INSERT INTO users (name, email, password_hash, role, created_at) VALUES ('Old', 'old@example.com', 'h', 'user', '2029-01-01T00:00:00.000Z')").run();
    old.close();

    const target = join(dir, 'ticketbooth.db');
    const result = await restoreDatabase(legacy, target);

    expect(result.restoredFrom.schemaVersion).toBe(0);
    expect(result.schemaVersion).toBe(LATEST_SCHEMA_VERSION);
    const restored = new Database(target, { readonly: true });
    expect(restored.prepare('SELECT email FROM users').all()).toEqual([{ email: 'old@example.com' }]);
    restored.close();
  });

  describe('refuses unusable backups and leaves the database untouched', () => {
    async function expectRefused(file: string, message: string) {
      ctx.db.close();
      await expect(restoreDatabase(file, ctx.dbPath)).rejects.toThrow(message);
      const db = new Database(ctx.dbPath, { readonly: true });
      expect(count(db, 'users')).toBe(1);
      db.close();
      expect(readdirSync(join(ctx.dbPath, '..')).some((f) => f.includes('pre-restore'))).toBe(false);
    }

    beforeEach(async () => {
      await registerUser(ctx.app);
    });

    it('a missing file', async () => {
      await expectRefused(join(dir, 'nope.db'), 'Backup file not found');
    });

    it('a file that is not a database', async () => {
      const file = join(dir, 'junk.db');
      writeFileSync(file, 'this is not sqlite '.repeat(100));
      await expectRefused(file, 'Not a readable SQLite database');
    });

    it('a SQLite database that is not Ticketbooth', async () => {
      const file = join(dir, 'other.db');
      const other = new Database(file);
      other.exec('CREATE TABLE notes (id INTEGER)');
      other.close();
      await expectRefused(file, 'Not a Ticketbooth database');
    });

    it('a backup from a newer version', async () => {
      const file = join(dir, 'future.db');
      await backupDatabase(ctx.db, file);
      const future = new Database(file);
      future.pragma(`user_version = ${LATEST_SCHEMA_VERSION + 1}`);
      future.close();
      await expectRefused(file, 'newer than this version');
    });
  });

  it('refuses to restore while the database is open elsewhere (the server is running), changing nothing', async () => {
    await registerUser(ctx.app);
    const file = join(dir, 'backup.db');
    await backupDatabase(ctx.db, file);
    await registerUser(ctx.app);

    // ctx.db is still open, just like the running server's connection.
    await expect(restoreDatabase(file, ctx.dbPath)).rejects.toThrow('is the server still running?');

    expect(count(ctx.db, 'users')).toBe(2);
    expect(ctx.db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(readdirSync(join(ctx.dbPath, '..')).some((f) => f.includes('pre-restore'))).toBe(false);
    expect((await registerUser(ctx.app)).token).toBeTruthy(); // the "server" keeps working
  });

  it('refuses to restore a file onto itself', async () => {
    await expect(restoreDatabase(ctx.dbPath, ctx.dbPath)).rejects.toThrow('same file');
  });

  it('reports backup details with inspectBackup', async () => {
    const file = join(dir, 'b.db');
    await backupDatabase(ctx.db, file);
    expect(inspectBackup(file)).toEqual({ path: file, bytes: expect.any(Number), schemaVersion: LATEST_SCHEMA_VERSION });
    expect(schemaVersion(ctx.db)).toBe(LATEST_SCHEMA_VERSION);
  });

  it('makes file-name-safe timestamps', () => {
    expect(backupTimestamp(new Date('2026-12-12T10:15:02.120Z'))).toBe('2026-12-12T10-15-02-120Z');
    expect(existsSync(dir)).toBe(true);
  });
});
