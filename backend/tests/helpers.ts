import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app';
import { openDatabase, type DB } from '../src/db/connection';
import type { Clock } from '../src/domain/clock';
import { UserRepository } from '../src/repositories/userRepository';

export const TEST_SECRET = 'test-secret-for-vitest-only';
const DAY = 24 * 60 * 60 * 1000;

/** A clock tests can move forward. Starts on 1 Jan 2030, 09:00 UTC. */
export class FakeClock implements Clock {
  private current: number;

  constructor(start = '2030-01-01T09:00:00.000Z') {
    this.current = Date.parse(start);
  }

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current += ms;
  }

  set(iso: string): void {
    this.current = Date.parse(iso);
  }

  /** ISO time `days` days from the clock's now. */
  inDays(days: number): string {
    return new Date(this.current + days * DAY).toISOString();
  }
}

export interface TestContext {
  app: Express;
  db: DB;
  dbPath: string;
  clock: FakeClock;
  /** Re-opens the same database file (used to prove persistence). */
  reopen(): void;
  close(): void;
}

/** A fresh app backed by its own SQLite file in a temp folder. */
export function createTestContext(): TestContext {
  const dir = mkdtempSync(join(tmpdir(), 'ticketbooth-test-'));
  const dbPath = join(dir, 'test.db');
  const clock = new FakeClock();
  const silentLogger = { error: () => {} };

  const build = (db: DB) =>
    createApp({ db, clock, jwtSecret: TEST_SECRET, jwtExpiresIn: '8h', bcryptRounds: 4, logger: silentLogger });

  const ctx: TestContext = {
    db: openDatabase(dbPath),
    dbPath,
    clock,
    app: undefined as unknown as Express,
    reopen() {
      ctx.db.close();
      ctx.db = openDatabase(dbPath);
      ctx.app = build(ctx.db);
    },
    close() {
      if (ctx.db.open) ctx.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  ctx.app = build(ctx.db);
  return ctx;
}

export interface Session {
  /** The JWT, taken from the HttpOnly session cookie (login responses don't put it in the body). */
  token: string;
  csrfToken: string;
  user: { id: number; name: string; email: string; role: string };
}

/** The cookies a response set, by name. */
export function responseCookies(res: { headers: Record<string, unknown> }): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const line of ([] as string[]).concat((res.headers['set-cookie'] as string[] | undefined) ?? [])) {
    const [pair] = line.split(';');
    const eq = pair!.indexOf('=');
    cookies[pair!.slice(0, eq)] = decodeURIComponent(pair!.slice(eq + 1));
  }
  return cookies;
}

/** A Session from a login or registration response (token from its session cookie, __Host- prefixed over HTTPS). */
export function sessionFrom(res: { headers: Record<string, unknown>; body: { user: Session['user']; csrfToken: string } }): Session {
  const cookies = responseCookies(res);
  const token = cookies.tb_session ?? cookies['__Host-tb_session'];
  if (!token) throw new Error('no session cookie in the response');
  return { token, csrfToken: res.body.csrfToken, user: res.body.user };
}

let userCounter = 0;

/** Registers a customer through the API. */
export async function registerUser(
  app: Express,
  overrides: Partial<{ name: string; email: string; password: string }> = {},
): Promise<Session> {
  userCounter += 1;
  const body = {
    name: 'Asha Rao',
    email: `user${userCounter}-${Date.now()}@example.com`,
    password: 'correct-horse',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return sessionFrom(res);
}

/** Inserts an admin directly (the API can't create one) and logs in through the API. */
export async function createAdmin(ctx: TestContext, email = 'boss@example.com'): Promise<Session> {
  const users = new UserRepository(ctx.db);
  if (!users.findByEmail(email)) {
    users.create({
      name: 'Box Office',
      email,
      passwordHash: bcrypt.hashSync('admin-password', 4),
      role: 'admin',
      createdAt: ctx.clock.now().toISOString(),
    });
  }
  const res = await request(ctx.app).post('/api/auth/login').send({ email, password: 'admin-password' });
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status}`);
  return sessionFrom(res);
}

/**
 * Logs a test user in again. Needed after moving the fake clock past the 8-hour
 * token lifetime. Uses the default passwords of `registerUser` and `createAdmin`.
 */
export async function relogin(ctx: TestContext, session: Session): Promise<Session> {
  const password = session.user.role === 'admin' ? 'admin-password' : 'correct-horse';
  const res = await request(ctx.app).post('/api/auth/login').send({ email: session.user.email, password });
  if (res.status !== 200) throw new Error(`relogin failed: ${res.status}`);
  return sessionFrom(res);
}

export const bearer = (session: Session | string) =>
  `Bearer ${typeof session === 'string' ? session : session.token}`;

let codeCounter = 0;

/** A valid create-event body, 30 days after the fake clock's now. */
export function eventPayload(clock: FakeClock, overrides: Record<string, unknown> = {}) {
  codeCounter += 1;
  return {
    code: `EVT-${codeCounter}`,
    name: 'Rock Night',
    venue: 'Stadium Arena, Mumbai',
    category: 'concert',
    description: 'Loud guitars.',
    startsAt: clock.inDays(30),
    price: 500,
    seatsAvailable: 120,
    ...overrides,
  };
}

/** Creates an event through the API as an admin and returns the response body. */
export async function createEvent(
  ctx: TestContext,
  admin: Session,
  overrides: Record<string, unknown> = {},
) {
  const res = await request(ctx.app)
    .post('/api/events')
    .set('Authorization', bearer(admin))
    .send(eventPayload(ctx.clock, overrides));
  if (res.status !== 201) throw new Error(`create event failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: number; code: string; seatsAvailable: number; price: number; startsAt: string };
}

export async function getEvent(ctx: TestContext, session: Session, id: number) {
  const res = await request(ctx.app).get(`/api/events/${id}`).set('Authorization', bearer(session));
  return res.body as { seatsAvailable: number; price: number; name: string };
}

export async function book(ctx: TestContext, session: Session, eventId: number, tickets: unknown) {
  return request(ctx.app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', bearer(session))
    .send({ tickets });
}
