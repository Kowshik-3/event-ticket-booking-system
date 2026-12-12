import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE } from '../api/client';
import { api } from '../api/endpoints';
import type { TicketEvent, User } from '../api/types';
import { pendingBookings } from '../lib/pendingBookings';
import { customer, makeBooking, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { EventsPage } from '../pages/EventsPage';
import { BookingDialog } from './BookingDialog';

vi.mock('../api/endpoints', () => ({
  api: { bookEvent: vi.fn(), listEvents: vi.fn(), searchEvents: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn() },
}));

beforeEach(() => serveLatestEvents(api));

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
  await ui.click((await screen.findByRole('button', { name: 'Confirm booking' })));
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

  it('the full scenario on the Events page: lost answer, close, reopen, confirm → the first booking comes back, no second booking', async () => {
    const ui = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([jazz]);
    vi.mocked(api.searchEvents).mockResolvedValue([]);
    const firstBooking = makeBooking({ id: 41, eventId: jazz.id, tickets: 2, event: { name: jazz.name } });
    // 1–3: the server books, the browser loses the answer. 5: the server replays booking 41.
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce({ booking: firstBooking, replayed: true });
    renderWithProviders(<EventsPage />, { user: customer });

    await ui.click(await screen.findByRole('button', { name: 'Book Monsoon Jazz Evening' }));
    await ui.click(screen.getByRole('button', { name: 'One more ticket' }));
    await ui.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    await screen.findByRole('alert');
    await ui.click(screen.getByRole('button', { name: 'Not now' })); // 4: closes the dialog
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await ui.click(screen.getByRole('button', { name: 'Book Monsoon Jazz Evening' })); // 5: same event again
    await ui.click(screen.getByRole('button', { name: 'One more ticket' }));
    await ui.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    expect(await screen.findByText(/Your earlier booking of 2 tickets for Monsoon Jazz Evening had already gone through, so no new booking was made./)).toBeInTheDocument();
    const [first, second] = vi.mocked(api.bookEvent).mock.calls;
    expect(second).toEqual(first); // same event, tickets and key
    expect(pendingBookings.peek(customer.id, jazz.id)).toBeNull();
  });

  it('reopened with a different ticket count: the server refuses (409), explains, and the next confirm is a new booking', async () => {
    const ui = userEvent.setup();
    const mismatch = 'This booking request was already completed (1 ticket for Monsoon Jazz Evening). Check My bookings before booking again.';
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(new ApiError(409, mismatch)).mockResolvedValueOnce(ok());
    await attempt(jazz); // 1 ticket, answer lost

    renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={() => {}} />, { user: customer });
    await ui.click(screen.getByRole('button', { name: 'One more ticket' }));
    await ui.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    expect(await screen.findByRole('alert')).toHaveTextContent(mismatch);

    await ui.click((await screen.findByRole('button', { name: 'Confirm booking' }))); // deliberate: books 2 more
    await waitFor(() => expect(api.bookEvent).toHaveBeenCalledTimes(3));
    const keys = sentKeys();
    expect(keys[1]).toBe(keys[0]); // the reopened dialog re-sent the pending key
    expect(keys[2]).not.toBe(keys[0]); // after the refusal, a fresh key
    expect(vi.mocked(api.bookEvent).mock.calls.map((call) => call[1])).toEqual([1, 2, 2]);
  });

  it('if the earlier booking was cancelled meanwhile, says so, books nothing by itself, and the next confirm books anew', async () => {
    const ui = userEvent.setup();
    const cancelled = makeBooking({ id: 41, tickets: 1, status: 'cancelled', cancelledAt: new Date().toISOString() });
    vi.mocked(api.bookEvent).mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce({ booking: cancelled, replayed: true }).mockResolvedValueOnce(ok());
    await attempt(jazz);

    const onBooked = vi.fn();
    renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={onBooked} />, { user: customer });
    await ui.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your earlier booking of 1 ticket for this event was cancelled, so nothing new was booked. Press "Confirm booking" to book again.',
    );
    expect(onBooked).not.toHaveBeenCalled();
    expect(api.bookEvent).toHaveBeenCalledTimes(2);

    await ui.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    await waitFor(() => expect(onBooked).toHaveBeenCalledTimes(1));
    const keys = sentKeys();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
