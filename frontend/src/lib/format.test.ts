import { describe, expect, it } from 'vitest';
import {
  bookingRef,
  firstName,
  formatPrice,
  fromLocalInputValue,
  hasStarted,
  localDayBoundary,
  pluralize,
  seatsNote,
  toLocalInputValue,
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

describe('date inputs', () => {
  it('round-trips a datetime-local value through ISO', () => {
    const local = '2030-05-01T19:30';
    const iso = fromLocalInputValue(local)!;
    expect(toLocalInputValue(iso)).toBe(local);
    expect(fromLocalInputValue('')).toBeNull();
  });

  it('turns a date into the start or end of that local day', () => {
    const start = new Date(localDayBoundary('2030-05-01', 'start')!);
    const end = new Date(localDayBoundary('2030-05-01', 'end')!);
    expect([start.getDate(), start.getHours(), start.getMinutes()]).toEqual([1, 0, 0]);
    expect([end.getDate(), end.getHours(), end.getMinutes()]).toEqual([1, 23, 59]);
    expect(localDayBoundary('', 'start')).toBeUndefined();
  });
});
