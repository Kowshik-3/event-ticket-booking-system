import bcrypt from 'bcryptjs';
import type { DB } from '../db/connection';
import type { Clock } from '../domain/clock';
import { rupeesToPaise } from '../domain/money';
import type { Category } from '../domain/types';
import { EventRepository } from '../repositories/eventRepository';
import { UserRepository } from '../repositories/userRepository';

export interface SeedAdmin {
  email: string;
  password: string;
  name: string;
}

export interface SeedResult {
  adminCreated: boolean;
  eventsCreated: string[];
  eventsSkipped: string[];
}

interface SampleEvent {
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  price: number;
  seats: number;
  daysFromNow: number;
  hour: number;
  minute: number;
}

/** Fictional sample events. Dates are relative to the day the seed runs. */
export const SAMPLE_EVENTS: SampleEvent[] = [
  {
    code: 'OPEN-MIC-14',
    name: 'Open Mic Night #14',
    venue: 'The Laugh Store, Mumbai',
    category: 'comedy',
    description: 'Ten new comics, five minutes each, one very forgiving crowd. Hosted by the house MC.',
    price: 299,
    seats: 60,
    daysFromNow: 3,
    hour: 20,
    minute: 0,
  },
  {
    code: 'MONSOON-JAZZ',
    name: 'Monsoon Jazz Evening',
    venue: 'Harbour Hall, Mumbai',
    category: 'concert',
    description: 'A quartet playing standards and originals inspired by the rains. Seated, with a short interval.',
    price: 850,
    seats: 140,
    daysFromNow: 6,
    hour: 19,
    minute: 30,
  },
  {
    code: 'TUGHLAQ',
    name: 'Tughlaq',
    venue: 'Rangmanch Theatre, Bengaluru',
    category: 'theatre',
    description: 'A revival of the classic historical play in two acts. This run is fully booked.',
    price: 400,
    seats: 0,
    daysFromNow: 9,
    hour: 19,
    minute: 30,
  },
  {
    code: 'REACT-BLR',
    name: 'React Bengaluru Conf',
    venue: 'Lakeside Convention Centre, Bengaluru',
    category: 'conference',
    description: 'A one-day community conference on React, server components and front-end testing.',
    price: 499,
    seats: 80,
    daysFromNow: 12,
    hour: 10,
    minute: 0,
  },
  {
    code: 'POTTERY-101',
    name: 'Wheel Pottery for Beginners',
    venue: 'Mitti Studio, Pune',
    category: 'workshop',
    description: 'A hands-on three-hour session on the wheel. Clay, aprons and firing included.',
    price: 1800,
    seats: 12,
    daysFromNow: 15,
    hour: 11,
    minute: 0,
  },
  {
    code: 'DERBY-25',
    name: 'Kolkata Derby',
    venue: 'Salt Lake Stadium, Kolkata',
    category: 'sports',
    description: 'The big city football derby. Last few seats in the east stand.',
    price: 350,
    seats: 2,
    daysFromNow: 18,
    hour: 19,
    minute: 0,
  },
  {
    code: 'HILLS-ROCK',
    name: 'Hills Rock Festival',
    venue: 'Pine Valley Grounds, Shillong',
    category: 'concert',
    description: 'An open-air afternoon of rock bands from across the north-east. Gates open at 1 pm.',
    price: 2499,
    seats: 900,
    daysFromNow: 40,
    hour: 15,
    minute: 0,
  },
];

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * `daysFromNow` days after today in India, at the given Indian Standard Time (UTC+05:30),
 * as a UTC ISO string. Independent of the server's own time zone, so a seed run on a UTC
 * host still gives "7:30 pm" events (TB-23).
 */
export function dateAt(now: Date, daysFromNow: number, hour: number, minute: number): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  ist.setUTCDate(ist.getUTCDate() + daysFromNow);
  const day = `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
  return new Date(`${day}T${pad(hour)}:${pad(minute)}:00+05:30`).toISOString();
}

/**
 * Creates the first admin and the sample events. Safe to run more than once:
 * an existing admin email or event code is left untouched.
 */
export function seedDatabase(db: DB, clock: Clock, admin: SeedAdmin, bcryptRounds = 10): SeedResult {
  const users = new UserRepository(db);
  const events = new EventRepository(db);
  const now = clock.now();
  const nowIso = now.toISOString();
  const result: SeedResult = { adminCreated: false, eventsCreated: [], eventsSkipped: [] };

  db.transaction(() => {
    const email = admin.email.trim().toLowerCase();
    if (!users.findByEmail(email)) {
      users.create({
        name: admin.name,
        email,
        passwordHash: bcrypt.hashSync(admin.password, bcryptRounds),
        role: 'admin',
        createdAt: nowIso,
      });
      result.adminCreated = true;
    }

    for (const sample of SAMPLE_EVENTS) {
      if (events.findByCode(sample.code)) {
        result.eventsSkipped.push(sample.code);
        continue;
      }
      events.create(
        {
          code: sample.code,
          name: sample.name,
          venue: sample.venue,
          category: sample.category,
          description: sample.description,
          startsAt: dateAt(now, sample.daysFromNow, sample.hour, sample.minute),
          priceCents: rupeesToPaise(sample.price),
          seatsAvailable: sample.seats,
        },
        nowIso,
      );
      result.eventsCreated.push(sample.code);
    }
  })();

  return result;
}
