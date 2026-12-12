import type { DB } from '../db/connection';
import type { Booking, BookingStatus, BookingWithEvent, Category } from '../domain/types';

interface BookingRow {
  id: number;
  user_id: number;
  event_id: number;
  tickets: number;
  unit_price_cents: number;
  total_price_cents: number;
  status: BookingStatus;
  booked_at: string;
  cancelled_at: string | null;
  request_key: string | null;
}

interface BookingWithEventRow extends BookingRow {
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: Category;
  event_starts_at: string;
}

const toBooking = (row: BookingRow): Booking => ({
  id: row.id,
  userId: row.user_id,
  eventId: row.event_id,
  tickets: row.tickets,
  unitPriceCents: row.unit_price_cents,
  totalPriceCents: row.total_price_cents,
  status: row.status,
  bookedAt: row.booked_at,
  cancelledAt: row.cancelled_at,
});

const toBookingWithEvent = (row: BookingWithEventRow): BookingWithEvent => ({
  ...toBooking(row),
  event: {
    id: row.event_id,
    code: row.event_code,
    name: row.event_name,
    venue: row.event_venue,
    category: row.event_category,
    startsAt: row.event_starts_at,
  },
});

const SELECT_WITH_EVENT = `
  SELECT b.*,
         e.code      AS event_code,
         e.name      AS event_name,
         e.venue     AS event_venue,
         e.category  AS event_category,
         e.starts_at AS event_starts_at
  FROM bookings b
  JOIN events e ON e.id = b.event_id`;

/** Booking counts for one event. Cancelled bookings are still customer records. */
export interface BookingSummary {
  total: number;
  confirmed: number;
  cancelled: number;
  /** Tickets held by confirmed bookings. */
  confirmedTickets: number;
}

export interface NewBooking {
  userId: number;
  eventId: number;
  tickets: number;
  unitPriceCents: number;
  totalPriceCents: number;
  bookedAt: string;
  /** The client's Idempotency-Key, if it sent one. */
  requestKey?: string | null;
}

/** All SQL touching the bookings table. */
export class BookingRepository {
  constructor(private readonly db: DB) {}

  create(booking: NewBooking): BookingWithEvent {
    const result = this.db
      .prepare(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price_cents, total_price_cents, status, booked_at, request_key)
         VALUES (@userId, @eventId, @tickets, @unitPriceCents, @totalPriceCents, 'confirmed', @bookedAt, @requestKey)`,
      )
      .run({ ...booking, requestKey: booking.requestKey ?? null });
    return this.findWithEvent(Number(result.lastInsertRowid))!;
  }

  findById(id: number): Booking | undefined {
    const row = this.db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as BookingRow | undefined;
    return row && toBooking(row);
  }

  findWithEvent(id: number): BookingWithEvent | undefined {
    const row = this.db.prepare(`${SELECT_WITH_EVENT} WHERE b.id = ?`).get(id) as
      | BookingWithEventRow
      | undefined;
    return row && toBookingWithEvent(row);
  }

  /** The booking this user created with this Idempotency-Key, if any. */
  findByRequestKey(userId: number, requestKey: string): BookingWithEvent | undefined {
    const row = this.db.prepare(`${SELECT_WITH_EVENT} WHERE b.user_id = ? AND b.request_key = ?`).get(userId, requestKey) as
      | BookingWithEventRow
      | undefined;
    return row && toBookingWithEvent(row);
  }

  /** Newest first. */
  listForUser(userId: number): BookingWithEvent[] {
    const rows = this.db
      .prepare(`${SELECT_WITH_EVENT} WHERE b.user_id = ? ORDER BY b.booked_at DESC, b.id DESC`)
      .all(userId) as BookingWithEventRow[];
    return rows.map(toBookingWithEvent);
  }

  /** Tickets in the user's confirmed bookings for one event. */
  confirmedTicketsForUser(userId: number, eventId: number): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(tickets), 0) AS tickets FROM bookings
         WHERE user_id = ? AND event_id = ? AND status = 'confirmed'`,
      )
      .get(userId, eventId) as { tickets: number };
    return row.tickets;
  }

  /** How many bookings (of each status) reference the event. */
  summaryForEvent(eventId: number): BookingSummary {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(status = 'confirmed'), 0) AS confirmed,
                COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
                COALESCE(SUM(CASE WHEN status = 'confirmed' THEN tickets ELSE 0 END), 0) AS confirmedTickets
         FROM bookings WHERE event_id = ?`,
      )
      .get(eventId) as BookingSummary;
    return row;
  }

  /** Booking summaries for several events in one query; events without bookings get zeros. */
  summariesForEvents(eventIds: number[]): Record<number, BookingSummary> {
    const result: Record<number, BookingSummary> = {};
    for (const id of eventIds) result[id] = { total: 0, confirmed: 0, cancelled: 0, confirmedTickets: 0 };
    if (eventIds.length === 0) return result;
    const rows = this.db
      .prepare(
        `SELECT event_id AS eventId,
                COUNT(*) AS total,
                COALESCE(SUM(status = 'confirmed'), 0) AS confirmed,
                COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
                COALESCE(SUM(CASE WHEN status = 'confirmed' THEN tickets ELSE 0 END), 0) AS confirmedTickets
         FROM bookings WHERE event_id IN (${eventIds.map(() => '?').join(', ')})
         GROUP BY event_id`,
      )
      .all(...eventIds) as (BookingSummary & { eventId: number })[];
    for (const { eventId, ...summary } of rows) result[eventId] = summary;
    return result;
  }

  /**
   * Guarded by `status = 'confirmed'`: returns false if the booking was already
   * cancelled, so seats can never be handed back twice.
   */
  markCancelled(id: number, cancelledAt: string): boolean {
    const result = this.db
      .prepare(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE id = ? AND status = 'confirmed'`,
      )
      .run(cancelledAt, id);
    return result.changes === 1;
  }
}
