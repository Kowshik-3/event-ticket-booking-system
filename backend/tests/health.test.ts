import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createTestContext, TEST_SECRET, type TestContext } from './helpers';

describe('GET /api/health', () => {
  let ctx: TestContext;
  beforeEach(() => {
    ctx = createTestContext();
  });
  afterEach(() => ctx.close());

  it('returns 200 with the database status, without a token (AC1)', async () => {
    const res = await request(ctx.app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 when the database connection is closed, and logs why', async () => {
    const errors: unknown[][] = [];
    const app = createApp({ db: ctx.db, jwtSecret: TEST_SECRET, logger: { error: (...args) => errors.push(args) } });
    ctx.db.close();

    const res = await request(app).get('/api/health').set('X-Request-Id', 'health-check-1');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', database: 'unreachable' });
    expect(JSON.stringify(res.body)).not.toMatch(/not open|sqlite/i);
    expect(errors).toHaveLength(1);
    expect(errors[0]![0]).toBe('Health check failed: database unreachable');
    expect(errors[0]![1]).toEqual({ requestId: 'health-check-1' });
  });

  it('returns 503 when the schema is missing (e.g. an empty or wrong database file)', async () => {
    const app = createApp({ db: ctx.db, jwtSecret: TEST_SECRET, logger: { error: () => {} } });
    ctx.db.pragma('foreign_keys = OFF');
    ctx.db.exec('DROP TABLE bookings; DROP TABLE events;');

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', database: 'unreachable' });
  });
});
