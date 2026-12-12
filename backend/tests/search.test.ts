import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  bearer,
  createAdmin,
  createEvent,
  createTestContext,
  registerUser,
  relogin,
  type Session,
  type TestContext,
} from './helpers';

describe('GET /api/events/search', () => {
  let ctx: TestContext;
  let customer: Session;
  const ids: Record<string, number> = {};

  beforeEach(async () => {
    ctx = createTestContext();
    const admin = await createAdmin(ctx);
    customer = await registerUser(ctx.app);
    // Fake clock "now" is 2030-01-01T09:00Z.
    const make = async (key: string, overrides: Record<string, unknown>) => {
      ids[key] = (await createEvent(ctx, admin, overrides)).id;
    };
    await make('jazz', { code: 'JAZZ-1', name: 'Mumbai Jazz Night', venue: 'NCPA, Mumbai', category: 'concert', price: 800, startsAt: '2030-01-10T14:00:00.000Z' });
    await make('rock', { code: 'ROCK-1', name: 'Rock Fest', venue: 'Arena, Mumbai', category: 'concert', price: 1500, startsAt: '2030-01-05T14:00:00.000Z' });
    await make('comedy', { code: 'LOL-1', name: 'Stand-up Special', venue: 'Laugh Club, Mumbai', category: 'comedy', price: 300, startsAt: '2030-01-03T14:00:00.000Z' });
    await make('conf', { code: 'CONF-1', name: '100% Front-end', venue: 'Convention Centre, Bengaluru', category: 'conference', price: 999.99, startsAt: '2030-01-20T04:00:00.000Z' });
    await make('match', { code: 'DERBY_9', name: 'City Derby', venue: 'Salt Lake Stadium, Kolkata', category: 'sports', price: 350, startsAt: '2030-01-02T13:00:00.000Z' });
  });
  afterEach(() => ctx.close());

  const search = (query: string) =>
    request(ctx.app).get(`/api/events/search${query}`).set('Authorization', bearer(customer));
  const idsOf = (body: { id: number }[]) => body.map((e) => e.id);

  it('returns every upcoming event, soonest first, with no filters', async () => {
    const res = await search('');
    expect(res.status).toBe(200);
    expect(idsOf(res.body)).toEqual([ids.match, ids.comedy, ids.rock, ids.jazz, ids.conf]);
  });

  it('combines venue and maxPrice with AND (S3)', async () => {
    const res = await search('?venue=mumbai&maxPrice=1000');
    expect(idsOf(res.body)).toEqual([ids.comedy, ids.jazz]);
  });

  it('matches q against name, venue or code, case-insensitively', async () => {
    expect(idsOf((await search('?q=JAZZ')).body)).toEqual([ids.jazz]);
    expect(idsOf((await search('?q=kolkata')).body)).toEqual([ids.match]);
    expect(idsOf((await search('?q=lol-1')).body)).toEqual([ids.comedy]);
  });

  it('filters by name', async () => {
    expect(idsOf((await search('?name=fest')).body)).toEqual([ids.rock]);
  });

  it('filters by category', async () => {
    expect(idsOf((await search('?category=concert')).body)).toEqual([ids.rock, ids.jazz]);
  });

  it('rejects an unknown category with 400', async () => {
    const res = await search('?category=circus');
    expect(res.status).toBe(400);
    expect(res.body.details[0].field).toBe('category');
  });

  it('filters by an inclusive price range', async () => {
    expect(idsOf((await search('?minPrice=350&maxPrice=999.99')).body)).toEqual([ids.match, ids.jazz, ids.conf]);
  });

  it('filters by date range, with a bare "to" date covering the whole day', async () => {
    const res = await search('?from=2030-01-03&to=2030-01-10');
    expect(idsOf(res.body)).toEqual([ids.comedy, ids.rock, ids.jazz]);
  });

  it('accepts full date-times for the range', async () => {
    const res = await search('?from=2030-01-03T15:00:00Z&to=2030-01-10T13:59:59Z');
    expect(idsOf(res.body)).toEqual([ids.rock]);
  });

  it('treats % and _ literally (E23, S3)', async () => {
    // No venue contains a literal "%", so a wildcard-style "%" must match nothing.
    expect((await search('?venue=%25')).body).toEqual([]);
    expect(idsOf((await search('?name=%25')).body)).toEqual([ids.conf]);
    expect(idsOf((await search('?q=100%25')).body)).toEqual([ids.conf]);
    expect(idsOf((await search('?q=derby_')).body)).toEqual([ids.match]);
    expect((await search('?q=_')).body.length).toBe(1);
  });

  it('returns [] when nothing matches (E22)', async () => {
    const res = await search('?q=opera');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('excludes past events unless includePast=true', async () => {
    ctx.clock.set('2030-01-04T00:00:00.000Z');
    customer = await relogin(ctx, customer);
    expect(idsOf((await search('')).body)).toEqual([ids.rock, ids.jazz, ids.conf]);
    expect(idsOf((await search('?includePast=true')).body)).toEqual([ids.match, ids.comedy, ids.rock, ids.jazz, ids.conf]);
    expect(idsOf((await search('?includePast=false')).body)).toEqual([ids.rock, ids.jazz, ids.conf]);
  });

  it('rejects minPrice > maxPrice with 400 (E21)', async () => {
    const res = await search('?minPrice=500&maxPrice=100');
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('cannot be greater than maxPrice');
  });

  it('rejects from > to with 400 (E21)', async () => {
    const res = await search('?from=2030-02-01&to=2030-01-01');
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('cannot be after "to"');
  });

  it.each([
    ['minPrice', '?minPrice=-1'],
    ['maxPrice', '?maxPrice=cheap'],
    ['from', '?from=yesterday'],
    ['includePast', '?includePast=yes'],
  ])('rejects an invalid %s with 400', async (field, query) => {
    const res = await search(query);
    expect(res.status).toBe(400);
    expect(res.body.details[0].field).toBe(field);
  });

  it('ignores empty filter values', async () => {
    const res = await search('?q=&category=&minPrice=');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(5);
  });
});
