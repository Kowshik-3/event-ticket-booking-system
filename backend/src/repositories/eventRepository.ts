import type { DB } from '../db/connection';
import type { Category, Event, EventDetailsPatch, EventSearchFilters, NewEvent } from '../domain/types';

interface EventRow {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  starts_at: string;
  price_cents: number;
  seats_available: number;
  created_at: string;
  updated_at: string;
}

const toEvent = (row: EventRow): Event => ({
  id: row.id,
  code: row.code,
  name: row.name,
  venue: row.venue,
  category: row.category,
  description: row.description,
  startsAt: row.starts_at,
  priceCents: row.price_cents,
  seatsAvailable: row.seats_available,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Maps patch fields to their column names. Seat counts are intentionally not listed. */
const PATCHABLE_COLUMNS: Record<keyof EventDetailsPatch, string> = {
  code: 'code',
  name: 'name',
  venue: 'venue',
  category: 'category',
  description: 'description',
  startsAt: 'starts_at',
  priceCents: 'price_cents',
};

/** Escapes LIKE wildcards so `%` and `_` in search text are matched literally. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const containsPattern = (text: string) => `%${escapeLike(text)}%`;

/** All SQL touching the events table, including the guarded seat updates. */
export class EventRepository {
  constructor(private readonly db: DB) {}

  findById(id: number): Event | undefined {
    const row = this.db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow | undefined;
    return row && toEvent(row);
  }

  /** Case-insensitive thanks to the column's NOCASE collation. */
  findByCode(code: string): Event | undefined {
    const row = this.db.prepare('SELECT * FROM events WHERE code = ?').get(code) as EventRow | undefined;
    return row && toEvent(row);
  }

  listUpcoming(now: string): Event[] {
    const rows = this.db
      .prepare('SELECT * FROM events WHERE starts_at > ? ORDER BY starts_at, id')
      .all(now) as EventRow[];
    return rows.map(toEvent);
  }

  /** Every filter given is ANDed together. */
  search(filters: EventSearchFilters, now: string): Event[] {
    const { where, params } = this.whereFor(filters, now);
    const rows = this.db
      .prepare(`SELECT * FROM events ${where} ORDER BY starts_at, id`)
      .all(...params) as EventRow[];
    return rows.map(toEvent);
  }

  /**
   * One page of a search (TB-27), plus the total number of matches. Ordered by start time,
   * then id, so the order is total: pages never overlap or skip rows of the same data.
   */
  searchPage(filters: EventSearchFilters, now: string, page: number, pageSize: number): { items: Event[]; total: number } {
    const { where, params } = this.whereFor(filters, now);
    const { total } = this.db.prepare(`SELECT COUNT(*) AS total FROM events ${where}`).get(...params) as { total: number };
    const rows = this.db
      .prepare(`SELECT * FROM events ${where} ORDER BY starts_at, id LIMIT ? OFFSET ?`)
      .all(...params, pageSize, (page - 1) * pageSize) as EventRow[];
    return { items: rows.map(toEvent), total };
  }

  private whereFor(filters: EventSearchFilters, now: string): { where: string; params: unknown[] } {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.q) {
      clauses.push(
        "(name LIKE ? ESCAPE '\\' OR venue LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\')",
      );
      const pattern = containsPattern(filters.q);
      params.push(pattern, pattern, pattern);
    }
    if (filters.name) {
      clauses.push("name LIKE ? ESCAPE '\\'");
      params.push(containsPattern(filters.name));
    }
    if (filters.venue) {
      clauses.push("venue LIKE ? ESCAPE '\\'");
      params.push(containsPattern(filters.venue));
    }
    if (filters.category) {
      clauses.push('category = ?');
      params.push(filters.category);
    }
    if (filters.from) {
      clauses.push('starts_at >= ?');
      params.push(filters.from);
    }
    if (filters.to) {
      clauses.push('starts_at <= ?');
      params.push(filters.to);
    }
    if (filters.minPriceCents !== undefined) {
      clauses.push('price_cents >= ?');
      params.push(filters.minPriceCents);
    }
    if (filters.maxPriceCents !== undefined) {
      clauses.push('price_cents <= ?');
      params.push(filters.maxPriceCents);
    }
    if (!filters.includePast) {
      clauses.push('starts_at > ?');
      params.push(now);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return { where, params };
  }

  create(event: NewEvent, now: string): Event {
    const result = this.db
      .prepare(
        `INSERT INTO events
           (code, name, venue, category, description, starts_at, price_cents, seats_available, created_at, updated_at)
         VALUES
           (@code, @name, @venue, @category, @description, @startsAt, @priceCents, @seatsAvailable, @now, @now)`,
      )
      .run({ ...event, now });
    return this.findById(Number(result.lastInsertRowid))!;
  }

  update(id: number, patch: EventDetailsPatch, now: string): Event | undefined {
    const entries = (Object.keys(PATCHABLE_COLUMNS) as (keyof EventDetailsPatch)[]).filter(
      (key) => patch[key] !== undefined,
    );
    const assignments = entries.map((key) => `${PATCHABLE_COLUMNS[key]} = @${key}`);
    assignments.push('updated_at = @now');

    const values: Record<string, unknown> = { id, now };
    for (const key of entries) values[key] = patch[key];

    this.db.prepare(`UPDATE events SET ${assignments.join(', ')} WHERE id = @id`).run(values);
    return this.findById(id);
  }

  /** Bookings for the event are removed by the ON DELETE CASCADE foreign key. */
  delete(id: number): boolean {
    return this.db.prepare('DELETE FROM events WHERE id = ?').run(id).changes > 0;
  }

  /**
   * Takes `count` seats in one atomic statement. Returns false (and changes nothing)
   * when fewer than `count` seats are left, so concurrent bookings can never oversell.
   */
  takeSeats(id: number, count: number, now: string): boolean {
    const result = this.db
      .prepare(
        `UPDATE events SET seats_available = seats_available - @count, updated_at = @now
         WHERE id = @id AND seats_available >= @count`,
      )
      .run({ id, count, now });
    return result.changes === 1;
  }

  /** Adds seats back (cancellation) or on top (admin add-seats). */
  addSeats(id: number, count: number, now: string): boolean {
    const result = this.db
      .prepare(
        `UPDATE events SET seats_available = seats_available + @count, updated_at = @now WHERE id = @id`,
      )
      .run({ id, count, now });
    return result.changes === 1;
  }
}
