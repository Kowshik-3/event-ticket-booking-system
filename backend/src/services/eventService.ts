import { isUniqueViolation } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { Event, EventDetailsPatch, EventSearchFilters, NewEvent } from '../domain/types';
import type { EventRepository } from '../repositories/eventRepository';
import { conflict, notFound, validationError } from '../http/errors';

/** Event codes are compared and stored trimmed and upper-cased. */
export const normaliseCode = (code: string) => code.trim().toUpperCase();

const codeInUse = (code: string) =>
  conflict(`Event code ${code} is already in use`, [{ field: 'code', message: 'is already in use' }]);

/** Catalogue rules: unique codes, future dates, partial updates, seat top-ups. */
export class EventService {
  constructor(
    private readonly events: EventRepository,
    private readonly clock: Clock,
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

  delete(id: number): void {
    if (!this.events.delete(id)) throw notFound(`Event ${id} does not exist`);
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
