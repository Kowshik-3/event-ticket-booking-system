import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DB } from '../src/db/connection';
import { systemClock } from '../src/domain/clock';
import { BookingRepository } from '../src/repositories/bookingRepository';
import { EventRepository } from '../src/repositories/eventRepository';
import { BookingService } from '../src/services/bookingService';

/**
 * TB-05 follow-up: requests with the same Idempotency-Key that truly run at the same time,
 * from separate processes with their own database connections (as with several server
 * instances, or a server and a retry racing), still make exactly one booking.
 */
const WORKER = fileURLToPath(new URL('./fixtures/concurrentBookWorker.ts', import.meta.url));
const BACKEND = fileURLToPath(new URL('..', import.meta.url));
const KEY = 'race-key-0001-aaaa-bbbb';

let dir: string;
let dbFile: string;
let db: DB;
let userId: number;
let eventId: number;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tb-race-'));
  dbFile = join(dir, 'race.db');
  db = openDatabase(dbFile);
  const now = new Date().toISOString();
  userId = Number(
    db.prepare(`INSERT INTO users (name, email, password_hash, role, created_at) VALUES ('Racer', 'racer@example.com', 'x', 'user', ?)`).run(now)
      .lastInsertRowid,
  );
  eventId = Number(
    db
      .prepare(
        `INSERT INTO events (code, name, venue, category, starts_at, price_cents, seats_available, created_at, updated_at)
         VALUES ('RACE-1', 'Race Night', 'Hall', 'concert', ?, 10000, 100, ?, ?)`,
      )
      .run(new Date(Date.now() + 30 * 86_400_000).toISOString(), now, now).lastInsertRowid,
  );
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

type Outcome = { ok: true; id: number; replayed: boolean } | { ok: false; error: string };

interface Attempt {
  tickets: number;
  user?: number;
  /** null: no Idempotency-Key. */
  key?: string | null;
}

/** Starts one process per attempt (a number is a ticket count), waits until all are ready, then lets them book at once. */
async function race(attempts: (number | Attempt)[]): Promise<Outcome[]> {
  const goFile = join(dir, 'go');
  const children = attempts.map((entry) => {
    const { tickets, user = userId, key = KEY } = typeof entry === 'number' ? { tickets: entry } : entry;
    return spawn(process.execPath, ['--import', 'tsx', WORKER, dbFile, goFile, String(user), String(eventId), String(tickets), key ?? '-'], {
      cwd: BACKEND,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  });
  const outputs = children.map(
    (child) =>
      new Promise<{ lines: string[]; stderr: string }>((resolve) => {
        let out = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => (out += chunk));
        child.stderr.on('data', (chunk) => (stderr += chunk));
        child.on('close', () => resolve({ lines: out.trim().split('\n'), stderr }));
      }),
  );
  const ready = children.map(
    (child) =>
      new Promise<void>((resolve) => {
        child.stdout.on('data', (chunk: Buffer) => {
          if (chunk.toString().includes('ready')) resolve();
        });
      }),
  );
  await Promise.all(ready);
  writeFileSync(goFile, '');
  const results = await Promise.all(outputs);
  return results.map(({ lines, stderr }) => {
    const last = lines.at(-1) ?? '';
    if (!last.startsWith('{')) throw new Error(`worker failed: ${stderr}`);
    return JSON.parse(last) as Outcome;
  });
}

describe('same-key booking requests running in parallel processes', () => {
  it('make exactly one booking; every request gets that booking back', async () => {
    const outcomes = await race([3, 3, 3, 3, 3, 3]);

    expect(outcomes.every((o) => o.ok)).toBe(true);
    const ok = outcomes as Extract<Outcome, { ok: true }>[];
    expect(new Set(ok.map((o) => o.id)).size).toBe(1);
    expect(ok.filter((o) => !o.replayed)).toHaveLength(1);

    const rows = db.prepare('SELECT tickets, request_key FROM bookings').all();
    expect(rows).toEqual([{ tickets: 3, request_key: KEY }]);
    expect(db.prepare('SELECT seats_available AS n FROM events WHERE id = ?').get(eventId)).toEqual({ n: 97 });
  }, 60_000);

  it('with different ticket counts: still one booking; the others get it back or a 409, never a second booking', async () => {
    const outcomes = await race([1, 2, 3, 1, 2, 3]);

    const rows = db.prepare('SELECT id, tickets FROM bookings').all() as { id: number; tickets: number }[];
    expect(rows).toHaveLength(1);
    const [booking] = rows;
    for (const o of outcomes) {
      if (o.ok) expect(o.id).toBe(booking!.id);
      else expect(o.error).toMatch(/^This booking request was already completed/);
    }
    expect(outcomes.filter((o) => o.ok && !o.replayed)).toHaveLength(1);
    expect(db.prepare('SELECT seats_available AS n FROM events WHERE id = ?').get(eventId)).toEqual({ n: 100 - booking!.tickets });
  }, 60_000);
});

describe('the last seats, wanted by several customers at once (TB-06)', () => {
  it('6 customers in separate processes racing for the last seat: one gets it, the others are told it sold out', async () => {
    db.prepare('UPDATE events SET seats_available = 1 WHERE id = ?').run(eventId);
    const now = new Date().toISOString();
    const insert = db.prepare(`INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, 'x', 'user', ?)`);
    const users = Array.from({ length: 6 }, (_, i) => Number(insert.run(`Fan ${i}`, `fan${i}@example.com`, now).lastInsertRowid));

    const outcomes = await race(users.map((user, i) => ({ user, tickets: 1, key: i % 2 === 0 ? `fan-key-${i}-xxxx` : null })));

    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    for (const o of outcomes) if (!o.ok) expect(o.error).toBe('This event is sold out');
    expect(db.prepare('SELECT COUNT(*) AS n FROM bookings').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT seats_available AS n FROM events WHERE id = ?').get(eventId)).toEqual({ n: 0 });
  }, 60_000);

  it('asking for more than is left while others race: never oversold, refusals give the seats really left', async () => {
    db.prepare('UPDATE events SET seats_available = 5 WHERE id = ?').run(eventId);
    const now = new Date().toISOString();
    const insert = db.prepare(`INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, 'x', 'user', ?)`);
    const users = Array.from({ length: 4 }, (_, i) => Number(insert.run(`Fan ${i}`, `fan${i}@example.com`, now).lastInsertRowid));

    const outcomes = await race(users.map((user) => ({ user, tickets: 3, key: null })));

    const sold = (db.prepare('SELECT COALESCE(SUM(tickets), 0) AS n FROM bookings').get() as { n: number }).n;
    expect(outcomes.filter((o) => o.ok)).toHaveLength(1); // 3 + 3 > 5
    expect(sold).toBe(3);
    for (const o of outcomes) if (!o.ok) expect(o.error).toBe('Only 2 seats left for this event');
    expect(db.prepare('SELECT seats_available AS n FROM events WHERE id = ?').get(eventId)).toEqual({ n: 2 });
  }, 60_000);
});

describe('the unique (user, request key) index as last line of defence', () => {
  it('a second insert it rejects is answered as a replay, not an error, and writes nothing', () => {
    const events = new EventRepository(db);
    const bookings = new BookingRepository(db);
    const service = new BookingService(db, events, bookings, systemClock);
    const first = service.book(userId, eventId, 2, KEY);

    // Simulate a racing writer the key lookup didn't see: the first lookup misses.
    const realLookup = bookings.findByRequestKey.bind(bookings);
    let calls = 0;
    bookings.findByRequestKey = (user, key) => (++calls === 1 ? undefined : realLookup(user, key));

    const second = service.book(userId, eventId, 2, KEY);
    expect(second).toEqual({ booking: first.booking, replayed: true });
    expect(db.prepare('SELECT COUNT(*) AS n FROM bookings').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT seats_available AS n FROM events WHERE id = ?').get(eventId)).toEqual({ n: 98 });
  });
});
