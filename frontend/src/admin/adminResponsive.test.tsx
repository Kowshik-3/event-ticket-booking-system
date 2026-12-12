import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import { admin, daysFromNow, makeEvent, renderWithProviders } from '../test/utils';
import { AdminPage } from './AdminPage';

vi.mock('../api/endpoints', () => ({
  api: { listEvents: vi.fn(), searchEvents: vi.fn(), bookingSummaries: vi.fn(), bookingSummary: vi.fn() },
}));

/** TB-15: cards on phones with every action on screen; booked seats shown in both layouts. */
const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening', seatsAvailable: 120 });
const derby = makeEvent({ id: 2, name: 'Kolkata Derby', seatsAvailable: 0, startsAt: daysFromNow(9) });

function setWidth(wide: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: wide, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
}

beforeEach(() => {
  vi.mocked(api.listEvents).mockResolvedValue([jazz, derby]);
  vi.mocked(api.bookingSummaries).mockResolvedValue({
    1: { total: 3, confirmed: 2, cancelled: 1, confirmedTickets: 5 },
    2: { total: 1, confirmed: 1, cancelled: 0, confirmedTickets: 40 },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('admin events list (TB-15)', () => {
  it('phones: one card per event with booked seats, seats left and all three actions', async () => {
    setWidth(false);
    renderWithProviders(<AdminPage />, { user: admin });
    const list = await screen.findByRole('list', { name: 'Events' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(await within(cards[0]!).findByText('5 seats (2 bookings)')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Sold out')).toBeInTheDocument();
    for (const name of ['Edit Kolkata Derby', 'Add seats to Kolkata Derby', 'Delete Kolkata Derby']) {
      expect(within(cards[1]!).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(api.bookingSummaries).toHaveBeenCalledWith([1, 2]);
  });

  it('wider screens: a table with a Booked column', async () => {
    setWidth(true);
    renderWithProviders(<AdminPage />, { user: admin });
    const table = await screen.findByRole('table', { name: 'Events, with booked seats and actions' });
    expect(within(table).getByRole('columnheader', { name: 'Booked' })).toBeInTheDocument();
    expect(await within(table).findByText('40 seats (1 booking)')).toBeInTheDocument();
  });

  it('if the counts fail, the list still works and shows "—"', async () => {
    const user = userEvent.setup();
    vi.mocked(api.bookingSummaries).mockRejectedValue(new Error('down'));
    renderWithProviders(<AdminPage />, { user: admin });
    await screen.findByText('Monsoon Jazz Evening');
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Monsoon Jazz Evening' }));
    expect(screen.getByRole('dialog', { name: 'Edit EVT-1' })).toBeInTheDocument();
  });

  it('empty list: different words for "no upcoming events" and "no events at all"', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listEvents).mockResolvedValue([]);
    vi.mocked(api.searchEvents).mockResolvedValue([]);
    renderWithProviders(<AdminPage />, { user: admin });
    expect(await screen.findByText('No upcoming events yet.')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Include past events'));
    expect(await screen.findByText('No events yet.')).toBeInTheDocument();
  });
});
