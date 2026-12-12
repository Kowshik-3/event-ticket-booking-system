import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE } from '../api/client';
import { api } from '../api/endpoints';
import type { TicketEvent, User } from '../api/types';
import { pendingBookings } from '../lib/pendingBookings';
import { customer, makeBooking, makeEvent, renderWithProviders } from '../test/utils';
import { BookingDialog } from './BookingDialog';

vi.mock('../api/endpoints', () => ({ api: { bookEvent: vi.fn() } }));

/**
 * Regression (TB-05 follow-up): the server made the booking but the answer was lost, and the
 * customer closes the dialog and books the same event again instead of pressing Confirm in
 * the original dialog. The reopened dialog must send the same Idempotency-Key, or the server
 * would see a new request and book twice.
 */

const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening' });
const derby = makeEvent({ id: 2, name: 'Kolkata Derby' });
const otherCustomer: User = { id: 3, name: 'Ravi Sen', email: 'ravi@example.com', role: 'user' };
const lostAnswer = () => new ApiError(0, NETWORK_ERROR_MESSAGE);
const ok = (replayed = false) => ({ booking: makeBooking(), replayed });

async function attempt(event: TicketEvent, user: User = customer) {
  const onBooked = vi.fn();
  const view = renderWithProviders(<BookingDialog event={event} onClose={() => {}} onBooked={onBooked} />, { user });
  const ui = userEvent.setup();
  await ui.click(screen.getByRole('button', { name: 'Confirm booking' }));
  // Settled: booked, or an error is shown.
  await waitFor(() => expect(onBooked.mock.calls.length > 0 || screen.queryByRole('alert') !== null).toBe(true));
  view.unmount(); // closed, by the customer or because it succeeded
}

const sentKeys = () => vi.mocked(api.bookEvent).mock.calls.map((call) => call[2]);

describe('reopening the booking dialog after a lost answer', () => {
  it('reuses the pending key, so the server returns the first booking instead of booking twice', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(ok(true));
    await attempt(jazz);
    await attempt(jazz);

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it('keeps reusing it through several uncertain attempts (no connection, timeout, 5xx)', async () => {
    vi.mocked(api.bookEvent)
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiError(500, SERVER_ERROR_MESSAGE, [], { kind: 'server' }))
      .mockResolvedValueOnce(ok(true));
    await attempt(jazz);
    await attempt(jazz);
    await attempt(jazz);
    expect(new Set(sentKeys()).size).toBe(1);
  });

  it('forgets the key once the booking is confirmed: booking the event again on purpose makes a new booking', async () => {
    vi.mocked(api.bookEvent).mockResolvedValue(ok());
    await attempt(jazz);
    await attempt(jazz);
    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
    expect(pendingBookings.peek(customer.id, jazz.id)).toBeNull();
  });

  it('forgets the key after a definite refusal (nothing was booked)', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(new ApiError(409, 'Only 1 seat left for this event')).mockResolvedValueOnce(ok());
    await attempt(jazz);
    await attempt(jazz);
    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it('is scoped to the event: an uncertain attempt for one event doesn\'t affect booking another', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer()).mockResolvedValue(ok());
    await attempt(jazz);
    await attempt(derby);
    const [jazzKey, derbyKey] = sentKeys();
    expect(derbyKey).not.toBe(jazzKey);
    expect(pendingBookings.peek(customer.id, jazz.id)).toBe(jazzKey); // still pending for Jazz
  });

  it('is scoped to the customer: another account in the same tab gets its own key', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer()).mockResolvedValue(ok());
    await attempt(jazz, customer);
    await attempt(jazz, otherCustomer);
    const [mine, theirs] = sentKeys();
    expect(theirs).not.toBe(mine);
  });

  it('survives a page reload (kept in sessionStorage, which holds only the random key)', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer());
    await attempt(jazz);
    const stored = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i)!).map((name) => [name, sessionStorage.getItem(name)]);
    expect(stored).toEqual([[`ticketbooth.pendingBooking.${customer.id}:${jazz.id}`, sentKeys()[0]]]);
  });
});
