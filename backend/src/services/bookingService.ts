import { isUniqueViolation, type DB } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { BookingWithEvent } from '../domain/types';
import type { BookingRepository } from '../repositories/bookingRepository';
import type { EventRepository } from '../repositories/eventRepository';
import { MAX_TICKETS_PER_CUSTOMER_PER_EVENT } from '../domain/limits';
import { conflict, forbidden, notFound } from '../http/errors';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** 409 explaining the per-customer limit, with machine-readable numbers for the UI. */
function overCustomerLimit(alreadyBooked: number) {
  const limit = MAX_TICKETS_PER_CUSTOMER_PER_EVENT;
  const remaining = Math.max(0, limit - alreadyBooked);
  const message =
    remaining === 0
      ? `You already have ${plural(alreadyBooked, 'ticket')} for this event. Each customer can book up to ${limit}, so you can't add more.`
      : `You already have ${plural(alreadyBooked, 'ticket')} for this event. Each customer can book up to ${limit}, so you can add ${remaining} more.`;
  return conflict(message, [{ field: 'tickets', message: `at most ${remaining} more for this event` }], {
    limit: { perCustomerPerEvent: limit, alreadyBooked, remaining },
  });
}

export interface BookResult {
  booking: BookingWithEvent;
  /** True when this was a retry of an earlier request with the same Idempotency-Key. */
  replayed: boolean;
}

const seatsLeftMessage = (seats: number) =>
  `Only ${seats} ${seats === 1 ? 'seat' : 'seats'} left for this event`;

/**
 * Booking and cancellation. Each runs in a single database transaction, and every
 * seat change is a guarded UPDATE, so seats never go below zero, a failed booking
 * changes nothing, and a cancellation can only return its seats once.
 */
export class BookingService {
  constructor(
    private readonly db: DB,
    private readonly events: EventRepository,
    private readonly bookings: BookingRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * The per-booking limit is checked by the request schema; the per-customer limit here,
   * inside the transaction, so parallel requests can't both squeeze under it. IMMEDIATE
   * takes the write lock before reading, which also keeps it true across processes.
   */
  book(userId: number, eventId: number, tickets: number, requestKey?: string): BookResult {
    try {
      return this.bookOnce(userId, eventId, tickets, requestKey);
    } catch (error) {
      // Last line of defence: BEGIN IMMEDIATE already serialises same-key requests, even
      // across processes, but if the unique (user, request key) index ever rejects a second
      // insert, nothing was written (the transaction rolled back): answer as a replay.
      if (requestKey && isUniqueViolation(error)) return this.bookOnce(userId, eventId, tickets, requestKey);
      throw error;
    }
  }

  private bookOnce(userId: number, eventId: number, tickets: number, requestKey?: string): BookResult {
    return this.db.transaction((): BookResult => {
      // A retry of a request that already succeeded (e.g. the response was lost) gets
      // the original booking back instead of booking again. Checked first: the original
      // booking itself may now make the limit or seat checks fail.
      if (requestKey) {
        const earlier = this.bookings.findByRequestKey(userId, requestKey);
        if (earlier) {
          if (earlier.eventId !== eventId || earlier.tickets !== tickets) {
            throw conflict(
              `This booking request was already completed (${plural(earlier.tickets, 'ticket')} for ${earlier.event.name}). Check My bookings before booking again.`,
            );
          }
          return { booking: earlier, replayed: true };
        }
      }

      const now = this.clock.now();
      const event = this.events.findById(eventId);
      if (!event) throw notFound(`Event ${eventId} does not exist`);

      if (new Date(event.startsAt).getTime() <= now.getTime()) {
        throw conflict('This event has already started, so it can no longer be booked');
      }
      const alreadyBooked = this.bookings.confirmedTicketsForUser(userId, eventId);
      if (alreadyBooked + tickets > MAX_TICKETS_PER_CUSTOMER_PER_EVENT) {
        throw overCustomerLimit(alreadyBooked);
      }
      if (event.seatsAvailable === 0) {
        throw conflict('This event is sold out');
      }
      if (!this.events.takeSeats(eventId, tickets, now.toISOString())) {
        const current = this.events.findById(eventId)?.seatsAvailable ?? 0;
        throw conflict(current === 0 ? 'This event is sold out' : seatsLeftMessage(current));
      }

      const booking = this.bookings.create({
        userId,
        eventId,
        tickets,
        unitPriceCents: event.priceCents,
        totalPriceCents: event.priceCents * tickets,
        bookedAt: now.toISOString(),
        requestKey: requestKey ?? null,
      });
      return { booking, replayed: false };
    }).immediate();
  }

  listForUser(userId: number): BookingWithEvent[] {
    return this.bookings.listForUser(userId);
  }

  cancel(userId: number, bookingId: number): BookingWithEvent {
    return this.db.transaction(() => {
      const now = this.clock.now();
      const booking = this.bookings.findWithEvent(bookingId);
      if (!booking) throw notFound(`Booking ${bookingId} does not exist`);

      // Ownership is strict: admins cannot cancel other people's bookings either.
      if (booking.userId !== userId) throw forbidden('You can only cancel your own bookings');
      if (booking.status !== 'confirmed') throw conflict('This booking is already cancelled');
      if (new Date(booking.event.startsAt).getTime() <= now.getTime()) {
        throw conflict('This event has already started, so the booking can no longer be cancelled');
      }

      if (!this.bookings.markCancelled(bookingId, now.toISOString())) {
        throw conflict('This booking is already cancelled');
      }
      this.events.addSeats(booking.eventId, booking.tickets, now.toISOString());

      return this.bookings.findWithEvent(bookingId)!;
    })();
  }
}
