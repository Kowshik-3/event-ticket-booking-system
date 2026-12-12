/**
 * Child process for bookingRetry.test.ts: opens its OWN connection to the database file and
 * books with a given Idempotency-Key the moment the parent creates the "go" file, so several
 * processes really race each other (one process can't: better-sqlite3 calls are synchronous).
 * Usage: node --import tsx concurrentBookWorker.ts <dbFile> <goFile> <userId> <eventId> <tickets> <key or "-" for none>
 */
import { existsSync } from 'node:fs';
import { openDatabase } from '../../src/db/connection';
import { systemClock } from '../../src/domain/clock';
import { BookingRepository } from '../../src/repositories/bookingRepository';
import { EventRepository } from '../../src/repositories/eventRepository';
import { BookingService } from '../../src/services/bookingService';

const [dbFile, goFile, userId, eventId, tickets, key] = process.argv.slice(2) as [string, string, string, string, string, string];
const db = openDatabase(dbFile);
const service = new BookingService(db, new EventRepository(db), new BookingRepository(db), systemClock);

process.stdout.write('ready\n');
while (!existsSync(goFile)) {
  // spin: start as close to the other processes as possible
}
try {
  const { booking, replayed } = service.book(Number(userId), Number(eventId), Number(tickets), key === '-' ? undefined : key);
  process.stdout.write(JSON.stringify({ ok: true, id: booking.id, replayed }) + '\n');
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, error: String((error as Error).message) }) + '\n');
} finally {
  db.close();
}
