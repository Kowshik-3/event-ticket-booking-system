import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { Express } from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { openDatabase, type DB } from '../src/db/connection';
import { FakeClock, TEST_SECRET } from './helpers';

const INDEX_HTML = '<!doctype html><title>Ticketbooth</title><div id="root"></div>';

describe('serving the built frontend (STATIC_DIR)', () => {
  let dir: string;
  let db: DB;
  let app: Express;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ticketbooth-static-'));
    const dist = join(dir, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), INDEX_HTML);
    writeFileSync(join(dist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(dist, 'assets', 'index-abc123.js'), 'console.log("app");');

    db = openDatabase(join(dir, 'test.db'));
    app = createApp({
      db,
      clock: new FakeClock(),
      jwtSecret: TEST_SECRET,
      bcryptRounds: 4,
      logger: { error: () => {} },
      staticDir: dist,
    });
  });

  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('serves index.html at / without caching it', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toBe(INDEX_HTML);
  });

  it('serves index.html for client-side routes so reloads work', async () => {
    for (const path of ['/bookings', '/admin', '/login', '/some/unknown/page']) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(200);
      expect(res.text, path).toBe(INDEX_HTML);
    }
  });

  it('serves hashed assets with a long immutable cache', async () => {
    const res = await request(app).get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.text).toBe('console.log("app");');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('serves other static files without a long cache', async () => {
    const res = await request(app).get('/favicon.svg');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('keeps the API working and unknown API routes as JSON 404s', async () => {
    expect((await request(app).get('/api/health')).body).toEqual({ status: 'ok', database: 'ok' });

    const missing = await request(app).get('/api/nope');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: 'No route for GET /api/nope' });

    expect((await request(app).get('/api')).status).toBe(404);
    expect((await request(app).get('/api/events')).status).toBe(401);
  });

  it('does not answer non-GET requests with the page', async () => {
    const res = await request(app).post('/bookings');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'No route for POST /bookings' });
  });

  it('refuses to start when STATIC_DIR has no index.html', () => {
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    expect(() => createApp({ db, jwtSecret: TEST_SECRET, staticDir: empty })).toThrow('STATIC_DIR must contain index.html');
  });

  it('serves nothing extra when STATIC_DIR is not set', async () => {
    const apiOnly = createApp({ db, jwtSecret: TEST_SECRET, bcryptRounds: 4, logger: { error: () => {} } });
    const res = await request(apiOnly).get('/');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'No route for GET /' });
  });
});
