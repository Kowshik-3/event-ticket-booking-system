import { newRequestKey } from './requestKey';

/**
 * The Idempotency-Key of a booking attempt whose outcome isn't known yet, per customer and
 * event. It outlives the dialog (and a page reload, in sessionStorage), so closing the dialog
 * and booking the same event again re-sends the SAME key: if the first attempt went through
 * and only the answer was lost, the server returns that booking instead of making another.
 *
 * Lifecycle:
 * - take(): the pending key, or a new one (stored before the request is sent).
 * - settle(): forget it once the outcome is known: the booking was made (201, or a replay)
 *   or definitely refused (4xx: nothing was booked, and the server doesn't use up the key).
 * - Unknown outcomes (no connection, timeout, 5xx) keep it for the next attempt.
 *
 * Only random ids and event ids are stored, scoped to this tab; the server scopes keys to
 * the customer too. Kept across logout on purpose, so an expired session in the middle of an
 * uncertain booking can't lead to a duplicate after logging in again.
 */
const PREFIX = 'ticketbooth.pendingBooking.';
const memory = new Map<string, string>(); // when sessionStorage isn't available

const slot = (userId: number, eventId: number) => `${PREFIX}${userId}:${eventId}`;

function read(name: string): string | null {
  try {
    return sessionStorage.getItem(name);
  } catch {
    return memory.get(name) ?? null;
  }
}

function write(name: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(name);
    else sessionStorage.setItem(name, value);
  } catch {
    if (value === null) memory.delete(name);
    else memory.set(name, value);
  }
}

export const pendingBookings = {
  take(userId: number, eventId: number): string {
    const name = slot(userId, eventId);
    const existing = read(name);
    if (existing) return existing;
    const key = newRequestKey();
    write(name, key);
    return key;
  },
  peek(userId: number, eventId: number): string | null {
    return read(slot(userId, eventId));
  },
  settle(userId: number, eventId: number) {
    write(slot(userId, eventId), null);
  },
};
