import { describe, expect, it } from 'vitest';
import { dateAt } from '../src/scripts/seedData';
import { searchQuerySchema as searchSchema } from '../src/routes/schemas';

/** TB-23: the API keeps UTC; sample events are set in Indian Standard Time on any server. */
describe('IST times (TB-23)', () => {
  it('seeds events at the IST wall-clock time, whatever the server zone', () => {
    const now = new Date('2030-03-10T12:00:00Z'); // 17:30 IST on 10 Mar
    expect(dateAt(now, 0, 19, 30)).toBe('2030-03-10T14:00:00.000Z'); // 19:30 IST
    expect(dateAt(now, 3, 10, 0)).toBe('2030-03-13T04:30:00.000Z');
  });

  it('uses the IST date for "today" near midnight', () => {
    const lateUtc = new Date('2030-03-10T19:00:00Z'); // already 00:30 IST on 11 Mar
    expect(dateAt(lateUtc, 0, 20, 0)).toBe('2030-03-11T14:30:00.000Z');
    expect(dateAt(new Date('2030-12-31T18:30:00Z'), 0, 9, 0)).toBe('2031-01-01T03:30:00.000Z');
  });

  it('search accepts IST day boundaries and compares them as instants', () => {
    const parsed = searchSchema.parse({ from: '2030-05-01T00:00:00+05:30', to: '2030-05-01T23:59:59.999+05:30' });
    expect(parsed.from).toBe('2030-04-30T18:30:00.000Z');
    expect(parsed.to).toBe('2030-05-01T18:29:59.999Z');
  });
});
