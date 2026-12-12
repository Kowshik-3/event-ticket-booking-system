import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE } from '../api/client';
import { api } from '../api/endpoints';
import type { TicketEvent } from '../api/types';
import { EventsPage } from '../pages/EventsPage';
import { customer, daysFromNow, deferred, makeBooking, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { BookingDialog } from './BookingDialog';

vi.mock('../api/endpoints', () => ({
  api: { bookEvent: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn(), listEvents: vi.fn(), searchEvents: vi.fn() },
}));

/**
 * TB-06: the dialog works from the server's latest seats, price and the customer's own
 * tickets (fetched on open and after a 409), never from a stale list.
 */

const show = makeEvent({ id: 5, name: 'Rock Night', price: 500, seatsAvailable: 140 });
const onServer = (changes: Partial<TicketEvent>) => ({ ...show, ...changes });
const ok = () => ({ booking: makeBooking({ eventId: show.id }), replayed: false });

beforeEach(() => serveLatestEvents(api));

function open(props: Partial<Parameters<typeof BookingDialog>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onBooked: vi.fn(), onEventChange: vi.fn() };
  renderWithProviders(<BookingDialog event={show} {...handlers} {...props} />, { user: customer });
  return handlers;
}

const confirmButton = () => screen.findByRole('button', { name: 'Confirm booking' });
const ticketsInput = () => screen.getByLabelText('Number of tickets');

async function choose(n: number) {
  const user = userEvent.setup();
  await confirmButton();
  await user.clear(ticketsInput());
  await user.type(ticketsInput(), String(n));
  return user;
}

describe('refresh when the dialog opens', () => {
  it('checks the latest availability first: Confirm waits, then the limits follow the server\'s seats', async () => {
    const latest = deferred<TicketEvent>();
    vi.mocked(api.getEvent).mockReturnValue(latest.promise);
    const { onEventChange } = open();

    expect(screen.getByText('Checking the latest availability…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checking seats…' })).toBeDisabled();

    latest.resolve(onServer({ seatsAvailable: 3 })); // the list said 140
    await confirmButton();
    expect(screen.getByText('3 left in total')).toBeInTheDocument();
    const user = userEvent.setup();
    const more = screen.getByRole('button', { name: 'One more ticket' });
    await user.click(more);
    await user.click(more);
    expect(ticketsInput()).toHaveValue(3);
    expect(more).toBeDisabled();
    expect(onEventChange).toHaveBeenCalledWith(onServer({ seatsAvailable: 3 }));
  });

  it('an event that sold out meanwhile can\'t be booked: no quantity, no Confirm', async () => {
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ seatsAvailable: 0 }));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('This event is now sold out.');
    expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Number of tickets')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to events' })).toBeEnabled();
  });

  it('shows the latest price, and says it changed', async () => {
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ price: 650 }));
    open();
    await confirmButton();
    expect(screen.getByTestId('booking-total')).toHaveTextContent('₹650');
    expect(screen.getByText('The price has changed to ₹650 per ticket since the list was loaded.')).toBeInTheDocument();
  });

  it('counts the customer\'s own tickets: with 7 held, at most 3 more', async () => {
    vi.mocked(api.myBookings).mockResolvedValue([
      makeBooking({ eventId: show.id, tickets: 4 }),
      makeBooking({ eventId: show.id, tickets: 3 }),
      makeBooking({ eventId: show.id, tickets: 5, status: 'cancelled', cancelledAt: daysFromNow(-1) }), // doesn't count
      makeBooking({ eventId: 999, tickets: 6 }), // another event
    ]);
    open();
    await confirmButton();
    expect(screen.getByText('You have 7 tickets for this event, so you can add up to 3 more')).toBeInTheDocument();
    expect(ticketsInput()).toHaveAttribute('max', '3');
  });

  it('with tickets held and few seats left, shows both, and the smaller one is the maximum', async () => {
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ seatsAvailable: 5 }));
    vi.mocked(api.myBookings).mockResolvedValue([makeBooking({ eventId: show.id, tickets: 3 })]);
    open();
    await confirmButton();
    expect(screen.getByText('5 left in total. You have 3 tickets for this event, so you can add up to 7 more')).toBeInTheDocument();
    expect(ticketsInput()).toHaveAttribute('max', '5');
  });

  it('a customer at the 10-ticket limit can\'t book more', async () => {
    vi.mocked(api.myBookings).mockResolvedValue([makeBooking({ eventId: show.id, tickets: 10 })]);
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have 10 tickets for this event, the most one customer can book.');
    expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();
  });

  it('never more than 10 per booking, even with plenty of seats', async () => {
    open();
    const user = await choose(11);
    expect(screen.getByText('Choose between 1 and 10')).toBeInTheDocument();
    expect(await confirmButton()).toBeDisabled();
    await user.tab(); // leaving the field brings it back into range
    expect(ticketsInput()).toHaveValue(10);
  });

  it('a deleted event says it is no longer available', async () => {
    vi.mocked(api.getEvent).mockRejectedValue(new ApiError(404, 'Event 5 does not exist'));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('This event is no longer available.');
    expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();
  });

  it('an event that has started can\'t be booked', async () => {
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ startsAt: daysFromNow(-0.01) }));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('This event has already started, so it can no longer be booked.');
  });

  it('if the check fails, says the numbers may be out of date, still allows booking, and can check again', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getEvent).mockRejectedValueOnce(new ApiError(0, NETWORK_ERROR_MESSAGE)).mockResolvedValueOnce(onServer({ seatsAvailable: 4 }));
    open();
    expect(await screen.findByText(/We couldn't check the latest availability, so these numbers may be out of date\./)).toBeInTheDocument();
    expect(await confirmButton()).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('4 left in total')).toBeInTheDocument();
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();
  });
});

describe('409: someone else booked first', () => {
  it('fewer seats than chosen: explains, refreshes, lowers the selection, and the next confirm sends a valid amount', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(new ApiError(409, 'Only 2 seats left for this event')).mockResolvedValueOnce(ok());
    const { onBooked, onEventChange } = open();
    const user = await choose(5);
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ seatsAvailable: 2 })); // others booked meanwhile
    await user.click(await confirmButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only 2 seats left for this event. We\'ve changed your selection to 2. Check it and confirm again.',
    );
    await waitFor(() => expect(ticketsInput()).toHaveValue(2));
    expect(screen.getByText('2 left in total')).toBeInTheDocument();
    expect(onEventChange).toHaveBeenLastCalledWith(onServer({ seatsAvailable: 2 }));
    expect(screen.getByRole('button', { name: 'One more ticket' })).toBeDisabled();

    await user.click(await confirmButton());
    await waitFor(() => expect(onBooked).toHaveBeenCalled());
    expect(vi.mocked(api.bookEvent).mock.calls.map((call) => call[1])).toEqual([5, 2]);
  });

  it('the last seat went to someone else: says sold out once, and booking is no longer possible', async () => {
    vi.mocked(api.bookEvent).mockRejectedValue(new ApiError(409, 'This event is sold out'));
    vi.mocked(api.getEvent).mockResolvedValueOnce(onServer({ seatsAvailable: 1 })).mockResolvedValue(onServer({ seatsAvailable: 0 }));
    open({ event: onServer({ seatsAvailable: 1 }) });
    const user = userEvent.setup();
    await user.click(await confirmButton());

    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument());
    expect(alert).toHaveTextContent(/^This event is sold out$/);
    expect(api.bookEvent).toHaveBeenCalledTimes(1);
  });

  it('per-customer limit reached elsewhere (e.g. another tab): uses the server\'s numbers to cap the selection', async () => {
    const message = 'You already have 8 tickets for this event. Each customer can book up to 10, so you can add 2 more.';
    vi.mocked(api.bookEvent).mockRejectedValueOnce(
      new ApiError(409, message, [{ field: 'tickets', message: 'at most 2 more for this event' }], {
        customerLimit: { perCustomerPerEvent: 10, alreadyBooked: 8, remaining: 2 },
      }),
    );
    open();
    const user = await choose(4);
    // Even if My bookings can't be fetched now, the 409's own numbers cap the selection.
    vi.mocked(api.myBookings).mockRejectedValue(new ApiError(0, NETWORK_ERROR_MESSAGE));
    await user.click(await confirmButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(`${message} We've changed your selection to 2. Check it and confirm again.`);
    await waitFor(() => expect(ticketsInput()).toHaveValue(2));
  });

  it('after a 409 the next attempt uses a fresh Idempotency-Key (TB-05 unchanged)', async () => {
    vi.mocked(api.bookEvent).mockRejectedValueOnce(new ApiError(409, 'Only 2 seats left for this event')).mockResolvedValueOnce(ok());
    open();
    const user = await choose(3);
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ seatsAvailable: 2 }));
    await user.click(await confirmButton());
    await screen.findByRole('alert');
    await user.click(await confirmButton());
    await waitFor(() => expect(api.bookEvent).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(api.bookEvent).mock.calls.map((call) => call[2]);
    expect(second).not.toBe(first);
  });
});

describe('repeated submissions', () => {
  it('double-clicking Confirm or pressing Enter while booking sends one request', async () => {
    const answer = deferred<ReturnType<typeof ok>>();
    vi.mocked(api.bookEvent).mockReturnValue(answer.promise);
    const { onBooked } = open();
    const user = userEvent.setup();
    const confirm = await confirmButton();
    await user.dblClick(confirm);
    await user.keyboard('{Enter}');
    expect(api.bookEvent).toHaveBeenCalledTimes(1);
    answer.resolve(ok());
    await waitFor(() => expect(onBooked).toHaveBeenCalledTimes(1));
  });
});

describe('the Events page around the dialog', () => {
  it('updates the card behind the dialog with the fresh seats, and reloads the list when the dialog closes', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([show]);
    vi.mocked(api.searchEvents).mockResolvedValue([]);
    vi.mocked(api.getEvent).mockResolvedValue(onServer({ seatsAvailable: 3 }));
    renderWithProviders(<EventsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: 'Book Rock Night' }));
    await confirmButton();
    const card = screen.getByRole('heading', { name: 'Rock Night' }).closest('article')!;
    expect(within(card).getByText('Only 3 seats left')).toBeInTheDocument();

    expect(api.listEvents).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(2));
  });
});
