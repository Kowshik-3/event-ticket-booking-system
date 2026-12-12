/**
 * Baseline database schema: migration 1 in ./migrations.ts. FROZEN: never edit this to
 * change the schema; add a new migration instead, so existing databases are upgraded.
 *
 * Constraints back up the business rules enforced in the services:
 * unique (case-insensitive) emails and event codes, seat counts that can never go
 * negative, and bookings that disappear with their event.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at    TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  name            TEXT    NOT NULL,
  venue           TEXT    NOT NULL,
  category        TEXT    NOT NULL CHECK (category IN ('concert', 'conference', 'sports', 'theatre', 'comedy', 'workshop')),
  description     TEXT    NOT NULL DEFAULT '',
  starts_at       TEXT    NOT NULL,
  price_cents     INTEGER NOT NULL CHECK (price_cents >= 0),
  seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events (starts_at, id);

CREATE TABLE IF NOT EXISTS bookings (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id          INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  tickets           INTEGER NOT NULL CHECK (tickets >= 1),
  unit_price_cents  INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  total_price_cents INTEGER NOT NULL CHECK (total_price_cents >= 0),
  status            TEXT    NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  booked_at         TEXT    NOT NULL,
  cancelled_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id, booked_at);
CREATE INDEX IF NOT EXISTS idx_bookings_event ON bookings (event_id);
`;
