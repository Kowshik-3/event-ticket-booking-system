import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createAdmin, createEvent, createTestContext, type Session, type TestContext } from './helpers';

/** TB-27: optional paging on the event lists; the plain array stays for existing clients. */
describe('event list pagination (TB-27)', () => {
  let ctx: TestContext;
  let admin: Session;
  let ids: number[];
  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
    ids = [];
    // 7 events; two share a start time, so the id tiebreak matters.
    for (const [i, days] of [5, 1, 3, 3, 9, 2, 7].entries()) {
      const e = await createEvent(ctx, admin, { startsAt: ctx.clock.inDays(days), name: `Show ${i}`, price: 100 * (i + 1) });
      ids.push(e.id);
    }
  });
  afterEach(() => ctx.close());

  const get = (path: string) => request(ctx.app).get(path).set('Authorization', bearer(admin));

  it('without page/pageSize: the full array, unchanged', async () => {
    const res = await get('/api/events');
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(7);
    expect(Array.isArray((await get('/api/events/search?q=Show')).body)).toBe(true);
  });

  it('pages cover every event exactly once, in start-time order with an id tiebreak', async () => {
    const all = (await get('/api/events')).body.map((e: { id: number }) => e.id);
    const seen: number[] = [];
    for (let page = 1; page <= 3; page += 1) {
      const res = await get(`/api/events?page=${page}&pageSize=3`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page, pageSize: 3, total: 7, totalPages: 3 });
      seen.push(...res.body.items.map((e: { id: number }) => e.id));
    }
    expect(seen).toEqual(all);
    expect(new Set(seen).size).toBe(7);
  });

  it('a page past the end is empty, not an error; no matches give totalPages 0', async () => {
    const past = await get('/api/events?page=9&pageSize=3');
    expect(past.body).toEqual({ items: [], page: 9, pageSize: 3, total: 7, totalPages: 3 });
    const none = await get('/api/events/search?q=nothing-like-this&page=1');
    expect(none.body).toEqual({ items: [], page: 1, pageSize: 12, total: 0, totalPages: 0 });
  });

  it('filters and paging work together: total counts the matches, not all events', async () => {
    const res = await get('/api/events/search?minPrice=300&pageSize=2&page=2');
    expect(res.body.total).toBe(5); // prices 300..700
    expect(res.body.totalPages).toBe(3);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items.every((e: { price: number }) => e.price >= 300)).toBe(true);
  });

  it('a deleted event shifts later pages without duplicates', async () => {
    const before = (await get('/api/events?page=2&pageSize=3')).body.items.map((e: { id: number }) => e.id);
    const firstPage = (await get('/api/events?page=1&pageSize=3')).body.items;
    await request(ctx.app).delete(`/api/events/${firstPage[0].id}`).set('Authorization', bearer(admin));
    const after = (await get('/api/events?page=1&pageSize=3')).body;
    expect(after.total).toBe(6);
    expect(after.items.map((e: { id: number }) => e.id)).toContain(before[0]); // moved up a page
  });

  it.each([
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=abc', 'page'],
    ['pageSize=51', 'pageSize'],
    ['pageSize=0', 'pageSize'],
    ['page=1&page=2', 'page'],
  ])('rejects %s with a 400 on %s', async (query, field) => {
    const res = await get(`/api/events?${query}`);
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { field: string }) => d.field)).toContain(field);
  });

  it('bad filters and bad paging are reported together', async () => {
    const res = await get('/api/events/search?minPrice=-1&pageSize=500');
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { field: string }) => d.field).sort()).toEqual(['minPrice', 'pageSize']);
  });
});
