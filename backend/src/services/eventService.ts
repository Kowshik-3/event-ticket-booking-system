import { isUniqueViolation, type DB } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { Event, EventDetailsPatch, EventSearchFilters, NewEvent } from '../domain/types';
import type { BookingRepository, BookingSummary } from '../repositories/bookingRepository';
import type { EventRepository } from '../repositories/eventRepository';
import { conflict, notFound, validationError, type FieldError } from '../http/errors';

/** Event codes are compared and stored trimmed and upper-cased. */
export const normaliseCode = (code: string) => code.trim().toUpperCase();

const CODE_IN_USE: FieldError = { field: 'code', message: 'is already in use' };
const codeInUse = (code: string) => conflict(`Event code ${code} is already in use`, [CODE_IN_USE]);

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
/** A page of results: `items` is empty past the last page; `totalPages` is 0 when nothing matches. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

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

  /** A page of upcoming events (no filters) or of a search (TB-27). */
  searchPage(filters: EventSearchFilters, page: number, pageSize: number): Page<Event> {
    const { items, total } = this.events.searchPage(filters, this.nowIso(), page, pageSize);
    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  get(id: number): Event {
    const event = this.events.findById(id);
    if (!event) throw notFound(`Event ${id} does not exist`);
    return event;
  }

  create(input: NewEvent): Event {
    const event = { ...input, code: normaliseCode(input.code) };
    this.assertBusinessRules(event.code, [
      this.pastDateIssue(event.startsAt),
      this.events.findByCode(event.code) ? CODE_IN_USE : null,
    ]);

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

    let codeTaken = false;
    if (changes.code !== undefined) {
      changes.code = normaliseCode(changes.code);
      const holder = this.events.findByCode(changes.code);
      codeTaken = holder !== undefined && holder.id !== id;
    }
    const dateChanged = changes.startsAt !== undefined && changes.startsAt !== existing.startsAt;
    this.assertBusinessRules(changes.code ?? existing.code, [
      dateChanged ? this.pastDateIssue(changes.startsAt!) : null,
      codeTaken ? CODE_IN_USE : null,
    ]);

    try {
      return this.events.update(id, changes, this.nowIso())!;
    } catch (error) {
      if (isUniqueViolation(error)) throw codeInUse(changes.code ?? existing.code);
      throw error;
    }
  }

  /** How many bookings an event has, for the admin's delete decision. */
  /** Admin list: booked seats for the events on screen (unknown ids just get zeros). */
  bookingSummaries(ids: number[]): Record<number, BookingSummary> {
    return this.bookings.summariesForEvents(ids);
  }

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

  private pastDateIssue(startsAt: string): FieldError | null {
    return new Date(startsAt).getTime() <= this.clock.now().getTime() ? { field: 'startsAt', message: 'Event date must be in the future' } : null;
  }

  /**
   * Reports every business-rule problem at once, so the admin can fix them together.
   * One problem keeps its usual answer (409 for a taken code, 400 for a past date);
   * several come back as one 400 listing each field.
   */
  private assertBusinessRules(code: string, found: (FieldError | null)[]): void {
    const issues = found.filter((issue): issue is FieldError => issue !== null);
    if (issues.length === 0) return;
    if (issues.length === 1 && issues[0] === CODE_IN_USE) throw codeInUse(code);
    throw validationError(issues);
  }

  private nowIso(): string {
    return this.clock.now().toISOString();
  }
}
