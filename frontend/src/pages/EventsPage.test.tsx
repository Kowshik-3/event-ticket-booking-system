import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import type { TicketEvent } from '../api/types';
import { customer, deferred, makeBooking, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { EventsPage, toSearchParams, EMPTY_FILTERS } from './EventsPage';

vi.mock('../api/endpoints', () => ({
  api: { listEvents: vi.fn(), searchEvents: vi.fn(), bookEvent: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn() },
}));

const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening' });
const derby = makeEvent({ id: 2, name: 'Kolkata Derby', price: 350, seatsAvailable: 2, category: 'sports' });
const tughlaq = makeEvent({ id: 3, name: 'Tughlaq', seatsAvailable: 0, category: 'theatre' });

describe('EventsPage', () => {
  beforeEach(() => {
    serveLatestEvents(api);
    vi.mocked(api.listEvents).mockResolvedValue([jazz, derby, tughlaq]);
  });

  it('greets the user and lists upcoming events from /api/events', async () => {
    renderWithProviders(<EventsPage />, { user: customer });

    expect(screen.getByRole('heading', { name: "What's on next, Asha?" })).toBeInTheDocument();
    expect(screen.getAllByTestId('event-skeleton')).toHaveLength(4);
    expect(await screen.findByText('3 events coming up')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kolkata Derby' })).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(1);
    expect(api.searchEvents).not.toHaveBeenCalled();
  });

  it('searches through /api/events/search once typing pauses', async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchEvents).mockResolvedValue([jazz]);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('3 events coming up');

    await user.type(screen.getByLabelText('Search events'), 'jazz');

    expect(await screen.findByText('1 event matches')).toBeInTheDocument();
    expect(api.searchEvents).toHaveBeenCalledTimes(1);
    expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ q: 'jazz' }));
    expect(screen.queryByRole('heading', { name: 'Kolkata Derby' })).not.toBeInTheDocument();
  });

  it('filters by category chip and clears filters', async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchEvents).mockResolvedValue([derby]);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('3 events coming up');

    await user.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Sports' }));
    expect(await screen.findByText('1 event matches')).toBeInTheDocument();
    expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ category: 'sports' }));

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('3 events coming up')).toBeInTheDocument();
  });

  it('ignores responses for out-of-date filters', async () => {
    const user = userEvent.setup();
    const slowSearch = deferred<TicketEvent[]>();
    vi.mocked(api.searchEvents).mockReturnValueOnce(slowSearch.promise);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('3 events coming up');

    await user.type(screen.getByLabelText('Search events'), 'opera');
    await waitFor(() => expect(api.searchEvents).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(2));
    await screen.findByText('3 events coming up');

    slowSearch.resolve([]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText('3 events coming up')).toBeInTheDocument();
    expect(screen.queryByText('Nothing matches your search.')).not.toBeInTheDocument();
  });

  it('shows the empty state when nothing matches (E22)', async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchEvents).mockResolvedValue([]);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('3 events coming up');

    await user.type(screen.getByLabelText('Search events'), 'opera');

    expect(await screen.findByText('Nothing matches your search.')).toBeInTheDocument();
    expect(screen.getByText('0 events match')).toBeInTheDocument();
  });

  it('shows the server message when loading fails (E26)', async () => {
    vi.mocked(api.listEvents).mockRejectedValue(new ApiError(0, 'Could not reach the server.'));
    renderWithProviders(<EventsPage />, { user: customer });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
  });

  it('books tickets, shows a toast and refreshes the list (S1)', async () => {
    const user = userEvent.setup();
    vi.mocked(api.bookEvent).mockResolvedValue({
      booking: makeBooking({ tickets: 2, event: { name: 'Kolkata Derby' } }),
      replayed: false,
    });
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('3 events coming up');
    vi.mocked(api.listEvents).mockResolvedValue([jazz, { ...derby, seatsAvailable: 0 }, tughlaq]);

    await user.click(screen.getByRole('button', { name: 'Book Kolkata Derby' }));
    await user.click(screen.getByRole('button', { name: 'One more ticket' }));
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    expect(
      await screen.findByText('Booked 2 tickets for Kolkata Derby.', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Sold out: Kolkata Derby' })).toBeDisabled();
  });

  it('turns date filters into whole IST days, in any browser time zone (TB-23)', () => {
    const params = toSearchParams({ ...EMPTY_FILTERS, from: '2030-05-01', to: '2030-05-02', maxPrice: '1000' });
    expect(params.from).toBe('2030-04-30T18:30:00.000Z'); // 00:00 IST on 1 May
    expect(params.to).toBe('2030-05-02T18:29:59.999Z'); // 23:59:59.999 IST on 2 May
    expect(params.maxPrice).toBe('1000');
    expect(params.q).toBeUndefined();
  });
});
