import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminPage } from '../admin/AdminPage';
import { ApiError, NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE, TIMEOUT_MESSAGE, UNAVAILABLE_MESSAGE } from '../api/client';
import { api } from '../api/endpoints';
import { BookingDialog } from '../components/BookingDialog';
import { admin, customer, makeBooking, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { EventsPage } from './EventsPage';
import { MyBookingsPage } from './MyBookingsPage';

vi.mock('../api/endpoints', () => ({
  api: {
    listEvents: vi.fn(),
    searchEvents: vi.fn(),
    bookEvent: vi.fn(),
    myBookings: vi.fn(),
    getEvent: vi.fn(),
    cancelBooking: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    bookingSummary: vi.fn(),
    addSeats: vi.fn(),
  },
}));

beforeEach(() => serveLatestEvents(api));

/** TB-05: failures read well, offer Retry where repeating is safe, and never repeat actions by themselves. */

const offline = () => new ApiError(0, NETWORK_ERROR_MESSAGE);
const unavailable = () => new ApiError(503, UNAVAILABLE_MESSAGE, [], { kind: 'unavailable' });
const serverError = () => new ApiError(500, SERVER_ERROR_MESSAGE, [], { kind: 'server', requestId: 'abc12345-0000-4000-8000-000000000000' });

const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening', seatsAvailable: 140 });

describe('Events page', () => {
  beforeEach(() => vi.mocked(api.searchEvents).mockResolvedValue([]));

  it('backend down: a friendly message and Try again, which loads the events', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockRejectedValueOnce(unavailable()).mockResolvedValueOnce([jazz]);
    renderWithProviders(<EventsPage />, { user: customer });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(UNAVAILABLE_MESSAGE);
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Monsoon Jazz Evening')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(2);
  });

  it('a server error shows the generic message and a reference, not server details', async () => {
    vi.mocked(api.listEvents).mockRejectedValue(serverError());
    renderWithProviders(<EventsPage />, { user: customer });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(SERVER_ERROR_MESSAGE);
    expect(alert).toHaveTextContent('Reference: abc12345');
  });

  it('an unexpected (non-API) error shows the page\'s own message, never its raw text', async () => {
    vi.mocked(api.listEvents).mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'map')"));
    renderWithProviders(<EventsPage />, { user: customer });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load events. Please try again.");
    expect(alert).not.toHaveTextContent(/undefined|map/);
  });

  it('a failed refresh after a successful booking keeps the list and offers Try again (the booking isn\'t repeated)', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValueOnce([jazz]).mockRejectedValueOnce(offline()).mockResolvedValueOnce([jazz]);
    vi.mocked(api.bookEvent).mockResolvedValue({ booking: makeBooking({ eventId: jazz.id, tickets: 1, event: { name: jazz.name } }), replayed: false });
    renderWithProviders(<EventsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: 'Book Monsoon Jazz Evening' }));
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.getByRole('button', { name: 'Book Monsoon Jazz Evening' })).toBeInTheDocument(); // list kept
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(api.bookEvent).toHaveBeenCalledTimes(1);
  });

  it('when the server replays an earlier booking, the toast says no new booking was made', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([jazz]);
    vi.mocked(api.bookEvent).mockResolvedValue({ booking: makeBooking({ tickets: 2, event: { name: jazz.name } }), replayed: true });
    renderWithProviders(<EventsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: 'Book Monsoon Jazz Evening' }));
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    expect(
      await screen.findByText(/Your earlier booking of 2 tickets for Monsoon Jazz Evening had already gone through, so no new booking was made./),
    ).toBeInTheDocument();
  });

  it('retrying a search repeats the same search', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([jazz]);
    vi.mocked(api.searchEvents).mockRejectedValueOnce(offline()).mockResolvedValueOnce([jazz]);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('Monsoon Jazz Evening');

    await user.type(screen.getByLabelText('Search events'), 'jazz');
    const alert = await screen.findByRole('alert', {}, { timeout: 2000 });
    const failedSearch = vi.mocked(api.searchEvents).mock.calls.at(-1)![0];
    expect(failedSearch).toMatchObject({ q: 'jazz' });
    const callsBefore = vi.mocked(api.searchEvents).mock.calls.length;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(api.searchEvents).toHaveBeenCalledTimes(callsBefore + 1));
    expect(vi.mocked(api.searchEvents).mock.calls.at(-1)![0]).toEqual(failedSearch);
    expect(await screen.findByText('1 event matches')).toBeInTheDocument();
  });
});

describe('Booking dialog', () => {
  it('after a failure whose outcome is unknown, Confirm again re-sends the SAME request key (no double booking)', async () => {
    const user = userEvent.setup();
    const booking = makeBooking({ id: 77, eventId: jazz.id, tickets: 2 });
    vi.mocked(api.bookEvent).mockRejectedValueOnce(offline()).mockResolvedValueOnce({ booking, replayed: false });
    const onBooked = vi.fn();
    renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={onBooked} />, { user: customer });

    await user.click(screen.getByRole('button', { name: 'One more ticket' }));
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(alert).toHaveTextContent('Pressing "Confirm booking" again is safe: you won\'t be booked twice.');
    expect(onBooked).not.toHaveBeenCalled();
    expect(api.bookEvent).toHaveBeenCalledTimes(1); // nothing is retried automatically

    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    await waitFor(() => expect(onBooked).toHaveBeenCalledWith(booking, false));
    const [first, second] = vi.mocked(api.bookEvent).mock.calls;
    expect(first).toEqual([jazz.id, 2, expect.any(String)]);
    expect(second).toEqual(first); // same event, tickets and key
  });

  it('each new booking dialog uses a new key (booking again on purpose isn\'t blocked)', async () => {
    const user = userEvent.setup();
    vi.mocked(api.bookEvent).mockResolvedValue({ booking: makeBooking(), replayed: false });
    const first = renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={() => {}} />, { user: customer });
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    first.unmount();
    renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={() => {}} />, { user: customer });
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    const keys = vi.mocked(api.bookEvent).mock.calls.map((call) => call[2]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('a timeout also explains that confirming again is safe', async () => {
    const user = userEvent.setup();
    vi.mocked(api.bookEvent).mockRejectedValue(new ApiError(0, TIMEOUT_MESSAGE, [], { kind: 'timeout' }));
    renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={() => {}} />, { user: customer });
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    expect(await screen.findByRole('alert')).toHaveTextContent(`${TIMEOUT_MESSAGE} We couldn't confirm your booking.`);
  });

  it('a definite refusal (sold out) shows just the server\'s message', async () => {
    const user = userEvent.setup();
    vi.mocked(api.bookEvent).mockRejectedValue(new ApiError(409, 'This event is sold out'));
    renderWithProviders(<BookingDialog event={jazz} onClose={() => {}} onBooked={() => {}} />, { user: customer });
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/^This event is sold out$/);
  });
});

describe('My bookings page', () => {
  const upcoming = makeBooking({ id: 31, tickets: 2 });

  it('load failure: friendly message and Try again', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockRejectedValueOnce(offline()).mockResolvedValueOnce([upcoming]);
    renderWithProviders(<MyBookingsPage />, { user: customer });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    // Not mistaken for "no bookings":
    expect(screen.queryByText('No tickets yet')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Coming up' })).not.toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Kolkata Derby')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('cancel with an unknown outcome: explains, refreshes the list, and never cancels again by itself', async () => {
    const user = userEvent.setup();
    const cancelled = { ...upcoming, status: 'cancelled' as const, cancelledAt: new Date().toISOString() };
    // The cancel actually went through on the server; only the answer was lost.
    vi.mocked(api.myBookings).mockResolvedValueOnce([upcoming]).mockResolvedValueOnce([cancelled]);
    vi.mocked(api.cancelBooking).mockRejectedValue(offline());
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    await user.click(screen.getByRole('button', { name: /^Yes, cancel/ }));

    // The refreshed list shows the truth: the booking moved to "Past and cancelled".
    const history = await screen.findByRole('region', { name: 'Past and cancelled' });
    await waitFor(() => expect(within(history).getByText('CANCELLED')).toBeInTheDocument());
    expect(api.myBookings).toHaveBeenCalledTimes(2);
    expect(api.cancelBooking).toHaveBeenCalledTimes(1);
  });

  it('cancel that fails while still confirmed: the message says trying again is safe', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockResolvedValue([upcoming]);
    vi.mocked(api.cancelBooking).mockRejectedValueOnce(unavailable()).mockResolvedValueOnce({ ...upcoming, status: 'cancelled', cancelledAt: new Date().toISOString() });
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    await user.click(screen.getByRole('button', { name: /^Yes, cancel/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      `${UNAVAILABLE_MESSAGE} We've refreshed your bookings: if this one still shows as confirmed, it wasn't cancelled, and trying again is safe.`,
    );

    await user.click(screen.getByRole('button', { name: /^Yes, cancel/ }));
    expect(await screen.findByText(/Cancelled\. 2 seats went back on sale\./)).toBeInTheDocument();
    expect(api.cancelBooking).toHaveBeenCalledTimes(2);
  });

  it('"already cancelled" (an earlier attempt went through) refreshes the list instead of looking like a failure', async () => {
    const user = userEvent.setup();
    const cancelled = { ...upcoming, status: 'cancelled' as const, cancelledAt: new Date().toISOString() };
    vi.mocked(api.myBookings).mockResolvedValueOnce([upcoming]).mockResolvedValueOnce([cancelled]);
    vi.mocked(api.cancelBooking).mockRejectedValue(new ApiError(409, 'This booking is already cancelled'));
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    await user.click(screen.getByRole('button', { name: /^Yes, cancel/ }));

    const history = await screen.findByRole('region', { name: 'Past and cancelled' });
    await waitFor(() => expect(within(history).getByText('CANCELLED')).toBeInTheDocument());
  });
});

describe('Admin page', () => {
  it('load failure: friendly message and Try again', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockRejectedValueOnce(serverError()).mockResolvedValueOnce([jazz]);
    renderWithProviders(<AdminPage />, { user: admin });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(SERVER_ERROR_MESSAGE);
    expect(screen.queryByText(/No events yet/)).not.toBeInTheDocument();
    expect(screen.getByText("Events couldn't be loaded.")).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Monsoon Jazz Evening')).toBeInTheDocument();
  });

  it('a failed refresh after a successful action keeps the table and offers Try again; the action isn\'t repeated', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValueOnce([jazz]).mockRejectedValueOnce(offline()).mockResolvedValueOnce([{ ...jazz, seatsAvailable: 190 }]);
    vi.mocked(api.addSeats).mockResolvedValue({ ...jazz, seatsAvailable: 190 });
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Add seats to Monsoon Jazz Evening' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add seats' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.getByText('Monsoon Jazz Evening')).toBeInTheDocument(); // table kept
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('190')).toBeInTheDocument();
    expect(api.addSeats).toHaveBeenCalledTimes(1);
  });

  it('add seats with an unknown outcome: warns, refreshes the seat count in the dialog, and doesn\'t add again by itself', async () => {
    const user = userEvent.setup();
    // The seats were in fact added; only the answer was lost.
    vi.mocked(api.listEvents).mockResolvedValueOnce([jazz]).mockResolvedValueOnce([{ ...jazz, seatsAvailable: 190 }]);
    vi.mocked(api.addSeats).mockRejectedValue(offline());
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Add seats to Monsoon Jazz Evening' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Add seats' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "We couldn't confirm whether the seats were added. The seat count above has been refreshed: check it before adding seats again.",
    );
    await waitFor(() => expect(within(dialog).getByText('190')).toBeInTheDocument());
    expect(api.addSeats).toHaveBeenCalledTimes(1);
  });

  it('deleting an event that is already gone (404 after a lost answer) closes the dialog with a note', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValueOnce([jazz]).mockResolvedValueOnce([]);
    vi.mocked(api.bookingSummary).mockResolvedValue({ total: 0, confirmed: 0, cancelled: 0, confirmedTickets: 0 });
    vi.mocked(api.deleteEvent).mockRejectedValue(new ApiError(404, 'Event 1 does not exist'));
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Delete Monsoon Jazz Evening' }));
    await user.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Delete event' }));

    expect(await screen.findByText('Monsoon Jazz Evening was already deleted.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/No (upcoming )?events yet/)).toBeInTheDocument();
  });

  it('the booking check before deleting can be retried', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([jazz]);
    vi.mocked(api.bookingSummary)
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ total: 2, confirmed: 2, cancelled: 0, confirmedTickets: 3 });
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Delete Monsoon Jazz Evening' }));
    const dialog = screen.getByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('heading', { name: "This event can't be deleted" })).toBeInTheDocument();
  });

  it('creating an event with an unknown outcome refreshes the list and explains why saving again can\'t duplicate it', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([jazz]);
    vi.mocked(api.createEvent).mockRejectedValue(offline());
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: '+ New event' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Code'), 'NEW-1');
    await user.type(within(dialog).getByLabelText('Name'), 'New Show');
    await user.type(within(dialog).getByLabelText('Venue'), 'Hall');
    await user.type(within(dialog).getByLabelText('Starts at (IST)'), '2031-01-01T19:00');
    await user.type(within(dialog).getByLabelText(/Price/), '100');
    await user.type(within(dialog).getByLabelText(/Seats/), '10');
    await user.click(within(dialog).getByRole('button', { name: /Create event/ }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("saving twice can't create a duplicate");
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(2));
    expect(api.createEvent).toHaveBeenCalledTimes(1);
  });
});
