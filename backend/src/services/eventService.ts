import { isUniqueViolation, type DB } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { Event, EventDetailsPatch, EventSearchFilters, NewEvent } from '../domain/types';
import type { BookingRepository, BookingSummary } from '../repositories/bookingRepository';
import type { EventRepository } from '../repositories/eventRepository';
import { conflict, notFound, validationError } from '../http/errors';

/** Event codes are compared and stored trimmed and upper-cased. */
export const normaliseCode = (code: string) => code.trim().toUpperCase();

const codeInUse = (code: string) =>
  conflict(`Event code ${code} is already in use`, [{ field: 'code', message: 'is already in use' }]);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function hasBookings(summary: BookingSummary) {
  const parts = [
    summary.confirmed ? `${summary.confirmed} confirmed` : '',
    summary.cancelled ? `${summary.cancelled} cancelled` : '',
  ].filter(Boolean);
  return conflict(
    `This event has ${plural(summary.total, 'booking')} (${parts.join(', ')}), so it can't be deleted. ` +
      'Events with bookings are kept so customers keep their booking records.',
    undefined,
    { bookings: summary },
  );
}

const isTriggerAbort = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'SQLITE_CONSTRAINT_TRIGGER';

/** Catalogue rules: unique codes, future dates, partial updates, seat top-ups, safe deletes. */
export class EventService {
  constructor(
    private readonly events: EventRepository,
    private readonly clock: Clock,
    private readonly bookings: BookingRepository,
    private readonly db: DB,
  ) {}

  listUpcoming(): Event[] {
    return this.events.listUpcoming(this.nowIso());
  }

  search(filters: EventSearchFilters): Event[] {
    return this.events.search(filters, this.nowIso());
  }

  get(id: number): Event {
    const event = this.events.findById(id);
    if (!event) throw notFound(`Event ${id} does not exist`);
    return event;
  }

  create(input: NewEvent): Event {
    const event = { ...input, code: normaliseCode(input.code) };
    this.assertInFuture(event.startsAt);
    if (this.events.findByCode(event.code)) throw codeInUse(event.code);

    try {
      return this.events.create(event, this.nowIso());
    } catch (error) {
      if (isUniqueViolation(error)) throw codeInUse(event.code);
      throw error;
    }
  }

  update(id: number, patch: EventDetailsPatch): Event {
    const existing = this.get(id);
    const changes: EventDetailsPatch = { ...patch };

    if (changes.code !== undefined) {
      changes.code = normaliseCode(changes.code);
      const holder = this.events.findByCode(changes.code);
      if (holder && holder.id !== id) throw codeInUse(changes.code);
    }
    if (changes.startsAt !== undefined && changes.startsAt !== existing.startsAt) {
      this.assertInFuture(changes.startsAt);
    }

    try {
      return this.events.update(id, changes, this.nowIso())!;
    } catch (error) {
      if (isUniqueViolation(error)) throw codeInUse(changes.code ?? existing.code);
      throw error;
    }
  }

  /** How many bookings an event has, for the admin's delete decision. */
  bookingSummary(id: number): BookingSummary {
    this.get(id);
    return this.bookings.summaryForEvent(id);
  }

  /**
   * Deletes an event only when no booking (confirmed or cancelled) references it, so
   * customers never lose their booking records. The check and the delete run in one
   * transaction; a database trigger (migration 2) is the last line of defence.
   */
  delete(id: number): void {
    this.db.transaction(() => {
      this.get(id);
      const summary = this.bookings.summaryForEvent(id);
      if (summary.total > 0) throw hasBookings(summary);
      try {
        this.events.delete(id);
      } catch (error) {
        if (isTriggerAbort(error)) throw hasBookings(this.bookings.summaryForEvent(id));
        throw error;
      }
    })();
  }

  /** Also how a sold-out event is reopened for booking. */
  addSeats(id: number, seats: number): Event {
    this.get(id);
    this.events.addSeats(id, seats, this.nowIso());
    return this.get(id);
  }

  private assertInFuture(startsAt: string): void {
    if (new Date(startsAt).getTime() <= this.clock.now().getTime()) {
      throw validationError([{ field: 'startsAt', message: 'Event date must be in the future' }]);
    }
  }

  private nowIso(): string {
    return this.clock.now().toISOString();
  }
}
