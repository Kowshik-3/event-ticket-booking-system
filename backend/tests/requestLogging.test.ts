import request from 'supertest';
import type { Express } from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { RequestLogEntry } from '../src/http/requestLogging';
import { bearer, createTestContext, registerUser, TEST_SECRET, type TestContext } from './helpers';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('request ids and request logs', () => {
  let ctx: TestContext;
  let app: Express;
  let entries: RequestLogEntry[];
  let errors: unknown[][];

  beforeEach(() => {
    ctx = createTestContext();
    entries = [];
    errors = [];
    app = createApp({
      db: ctx.db,
      clock: ctx.clock,
      jwtSecret: TEST_SECRET,
      bcryptRounds: 4,
      logger: { error: (...args) => errors.push(args) },
      requestLog: (entry) => entries.push(entry),
    });
  });
  afterEach(() => ctx.close());

  const onlyEntry = () => {
    expect(entries).toHaveLength(1);
    return entries[0]!;
  };

  it('gives every response a fresh X-Request-Id and logs one structured entry', async () => {
    const res = await request(app).get('/api/nope');

    const id = res.headers['x-request-id'];
    expect(id).toMatch(UUID);
    const entry = onlyEntry();
    expect(entry).toEqual({
      time: expect.any(String),
      level: 'warn',
      msg: 'request',
      requestId: id,
      method: 'GET',
      path: '/api/nope',
      status: 404,
      durationMs: expect.any(Number),
    });
    expect(Number.isNaN(Date.parse(entry.time))).toBe(false);
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('uses a new id for every request', async () => {
    const a = await request(app).get('/api/nope');
    const b = await request(app).get('/api/nope');
    expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
  });

  it('reuses a safe incoming X-Request-Id (e.g. from a proxy)', async () => {
    const res = await request(app).get('/api/nope').set('X-Request-Id', 'edge-01.abc_DEF-9');
    expect(res.headers['x-request-id']).toBe('edge-01.abc_DEF-9');
    expect(onlyEntry().requestId).toBe('edge-01.abc_DEF-9');
  });

  it.each([
    ['spaces and quotes', 'bad id "x"'],
    ['JSON-breaking characters', '{"level":"error"}'],
    ['an over-long value', 'a'.repeat(129)],
  ])('replaces an unsafe incoming id with %s', async (_label, unsafe) => {
    const res = await request(app).get('/api/nope').set('X-Request-Id', unsafe);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(onlyEntry().requestId).toMatch(UUID);
  });

  it('logs the user id for authenticated requests, and info for success', async () => {
    const user = await registerUser(app);
    entries = [];

    await request(app).get('/api/bookings/me').set('Authorization', bearer(user));

    expect(onlyEntry()).toMatchObject({ level: 'info', method: 'GET', path: '/api/bookings/me', status: 200, userId: user.user.id });
  });

  it('never logs passwords, tokens, emails, request bodies or query strings', async () => {
    const password = 'super-secret-password-123';
    const email = 'private.person@example.com';
    const user = await registerUser(app, { email, password });
    await request(app).post('/api/auth/login').send({ email, password });
    await request(app).post('/api/auth/login').send({ email, password: 'wrong-password-456' });
    await request(app).get('/api/events/search?q=hidden-search-text&maxPrice=999').set('Authorization', bearer(user));
    await request(app).get('/api/events').set('Authorization', 'Bearer forged.token.value');

    const logged = JSON.stringify(entries);
    for (const secret of [password, 'wrong-password-456', email, user.token, 'forged.token.value', 'hidden-search-text', 'maxPrice', 'Bearer']) {
      expect(logged, secret).not.toContain(secret);
    }
    expect(entries.map((e) => [e.method, e.path, e.status])).toEqual([
      ['POST', '/api/auth/register', 201],
      ['POST', '/api/auth/login', 200],
      ['POST', '/api/auth/login', 401],
      ['GET', '/api/events/search', 200],
      ['GET', '/api/events', 401],
    ]);
  });

  it('logs 5xx responses at error level and includes the request id in the error log and body', async () => {
    ctx.db.exec('DROP TABLE bookings');
    const user = await registerUser(app);
    entries = [];

    const res = await request(app).get('/api/bookings/me').set('Authorization', bearer(user));

    const id = res.headers['x-request-id'];
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong on our side', requestId: id });
    expect(onlyEntry()).toMatchObject({ level: 'error', status: 500, requestId: id });
    expect(errors).toHaveLength(1);
    expect(errors[0]![0]).toBe('Unhandled error');
    expect(errors[0]![1]).toEqual({ requestId: id, method: 'GET', path: '/api/bookings/me' });
  });

  it('skips successful health checks but logs failing ones', async () => {
    await request(app).get('/api/health');
    expect(entries).toHaveLength(0);

    ctx.db.close();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(onlyEntry()).toMatchObject({ level: 'error', path: '/api/health', status: 503 });
  });

  it('exposes X-Request-Id to the browser through CORS', async () => {
    const res = await request(app).get('/api/nope').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-expose-headers']).toBe('X-Request-Id');
  });

  it('writes no request logs when no sink is configured', async () => {
    const res = await request(ctx.app).get('/api/nope');
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(entries).toHaveLength(0);
  });
});
