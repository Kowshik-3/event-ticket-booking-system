import { describe, expect, it } from 'vitest';
import {
  bookingRef,
  firstName,
  formatPrice,
  dateStubParts,
  formatDate,
  formatDateTime,
  fromIstInputValue,
  hasStarted,
  istDayBoundary,
  istToday,
  pluralize,
  seatsNote,
  toIstInputValue,
} from './format';

describe('formatPrice', () => {
  it('shows whole rupees without decimals and Indian grouping', () => {
    expect(formatPrice(1500)).toBe('₹1,500');
    expect(formatPrice(100000)).toBe('₹1,00,000');
    expect(formatPrice(0)).toBe('₹0');
  });

  it('shows paise with two decimals', () => {
    expect(formatPrice(1499.5)).toBe('₹1,499.50');
    expect(formatPrice(4498.5)).toBe('₹4,498.50');
  });
});

describe('seatsNote', () => {
  it('describes plenty, few, one and none', () => {
    expect(seatsNote(60)).toEqual({ text: '60 seats left', low: false });
    expect(seatsNote(10)).toEqual({ text: 'Only 10 seats left', low: true });
    expect(seatsNote(1)).toEqual({ text: 'Only 1 seat left', low: true });
    expect(seatsNote(0)).toEqual({ text: 'No seats left', low: true });
  });
});

describe('small helpers', () => {
  it('pluralizes', () => {
    expect(pluralize(1, 'ticket')).toBe('1 ticket');
    expect(pluralize(2, 'ticket')).toBe('2 tickets');
  });

  it('pads booking references', () => {
    expect(bookingRef(31)).toBe('REF #000031');
  });

  it('takes the first name', () => {
    expect(firstName('  Asha  Rao ')).toBe('Asha');
  });

  it('knows when an event has started', () => {
    const now = new Date('2030-01-01T10:00:00Z');
    expect(hasStarted('2030-01-01T10:00:00Z', now)).toBe(true);
    expect(hasStarted('2030-01-01T10:00:01Z', now)).toBe(false);
  });
});

describe('Indian Standard Time (TB-23)', () => {
  // The runner's own time zone must not matter: these hold in any TZ.
  it('shows UTC instants in IST with the label', () => {
    expect(formatDateTime('2026-12-12T14:30:00.000Z')).toBe('Sat, 12 Dec 2026, 8:00 pm IST');
    expect(dateStubParts('2026-12-12T14:30:00.000Z')).toEqual({ weekday: 'SAT', day: '12', month: 'DEC', time: '8:00 pm' });
    expect(formatDate('2026-12-12T14:30:00.000Z')).toBe('12 Dec 2026');
  });

  it('crosses midnight and the year boundary at 18:30 UTC', () => {
    // 18:29 UTC on 31 Dec is still 23:59 IST on 31 Dec; 18:30 UTC is 00:00 IST on 1 Jan.
    expect(formatDateTime('2026-12-31T18:29:00.000Z')).toBe('Thu, 31 Dec 2026, 11:59 pm IST');
    expect(formatDateTime('2026-12-31T18:30:00.000Z')).toBe('Fri, 1 Jan 2027, 12:00 am IST');
    expect(dateStubParts('2027-01-01T06:30:00.000Z').time).toBe('12:00 pm');
  });

  it('reads and writes datetime-local values as IST, exactly', () => {
    expect(fromIstInputValue('2030-05-01T19:30')).toBe('2030-05-01T14:00:00.000Z');
    expect(fromIstInputValue('2030-01-01T00:15')).toBe('2029-12-31T18:45:00.000Z');
    expect(toIstInputValue('2030-05-01T14:00:00.000Z')).toBe('2030-05-01T19:30');
    expect(toIstInputValue(fromIstInputValue('2031-02-28T23:59')!)).toBe('2031-02-28T23:59');
  });

  it('editing an event without touching the time keeps the stored instant', () => {
    const stored = '2030-07-15T13:45:00.000Z'; // created anywhere
    expect(fromIstInputValue(toIstInputValue(stored))).toBe(stored);
  });

  it('rejects empty, malformed and impossible dates', () => {
    expect(fromIstInputValue('')).toBeNull();
    expect(fromIstInputValue('2030-02-30T10:00')).toBeNull();
    expect(fromIstInputValue('tomorrow')).toBeNull();
  });

  it('a filter day is a whole IST day', () => {
    expect(istDayBoundary('2030-05-01', 'start')).toBe('2030-04-30T18:30:00.000Z');
    expect(istDayBoundary('2030-05-01', 'end')).toBe('2030-05-01T18:29:59.999Z');
    expect(istDayBoundary('', 'start')).toBeUndefined();
    expect(istDayBoundary('05/01/2030', 'end')).toBeUndefined();
  });

  it("today's IST date can be ahead of UTC's", () => {
    expect(istToday(new Date('2030-03-10T19:00:00Z'))).toBe('2030-03-11');
    expect(istToday(new Date('2030-03-10T18:00:00Z'))).toBe('2030-03-10');
  });
});
