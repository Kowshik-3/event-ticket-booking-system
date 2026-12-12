import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import { admin, daysFromNow, makeEvent, renderWithProviders } from '../test/utils';
import { AdminPage } from './AdminPage';

vi.mock('../api/endpoints', () => ({
  api: {
    listEvents: vi.fn(),
    searchEvents: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    addSeats: vi.fn(),
  },
}));

const jazz = makeEvent({ id: 1, code: 'MONSOON-JAZZ', name: 'Monsoon Jazz Evening', seatsAvailable: 140 });
const tughlaq = makeEvent({ id: 3, code: 'TUGHLAQ', name: 'Tughlaq', seatsAvailable: 0, category: 'theatre' });

describe('AdminPage', () => {
  beforeEach(() => {
    vi.mocked(api.listEvents).mockResolvedValue([jazz, tughlaq]);
  });

  it('lists events with "Sold out" for empty ones', async () => {
    renderWithProviders(<AdminPage />, { user: admin });

    const row = (await screen.findByText('Tughlaq')).closest('tr')!;
    expect(within(row).getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByText('MONSOON-JAZZ')).toBeInTheDocument();
  });

  it('includes past events through the search endpoint when ticked', async () => {
    const user = userEvent.setup();
    const old = makeEvent({ id: 9, name: 'Last Year', startsAt: daysFromNow(-30) });
    vi.mocked(api.searchEvents).mockResolvedValue([old, jazz]);
    renderWithProviders(<AdminPage />, { user: admin });
    await screen.findByText('Tughlaq');

    await user.click(screen.getByLabelText('Include past events'));

    expect(await screen.findByText('Last Year')).toBeInTheDocument();
    expect(api.searchEvents).toHaveBeenCalledWith({ includePast: 'true' });
  });

  it('adds seats (default 50) and confirms with a toast', async () => {
    const user = userEvent.setup();
    vi.mocked(api.addSeats).mockResolvedValue({ ...tughlaq, seatsAvailable: 50 });
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Add seats to Tughlaq' }));
    expect(screen.getByLabelText('Seats to add')).toHaveValue(50);
    await user.click(screen.getByRole('button', { name: 'Add seats' }));

    expect(api.addSeats).toHaveBeenCalledWith(3, 50);
    expect(await screen.findByText('Added 50 seats to Tughlaq. 50 now available.')).toBeInTheDocument();
  });

  it('deletes only after confirmation and warns about bookings', async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteEvent).mockResolvedValue(undefined);
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Delete Monsoon Jazz Evening' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Every booking for this event is removed too.');
    expect(api.deleteEvent).not.toHaveBeenCalled();

    vi.mocked(api.listEvents).mockResolvedValue([tughlaq]);
    await user.click(within(dialog).getByRole('button', { name: 'Delete event' }));

    expect(api.deleteEvent).toHaveBeenCalledWith(1);
    expect(await screen.findByText('Deleted Monsoon Jazz Evening.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the edit form prefilled and saves changes', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateEvent).mockResolvedValue({ ...jazz, name: 'Monsoon Jazz Late Show' });
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: 'Edit Monsoon Jazz Evening' }));
    const name = screen.getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Monsoon Jazz Late Show');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(api.updateEvent).toHaveBeenCalledWith(1, { name: 'Monsoon Jazz Late Show' });
    expect(await screen.findByText('Saved changes to Monsoon Jazz Late Show.')).toBeInTheDocument();
  });

  it('closes a dialog with Escape', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminPage />, { user: admin });

    await user.click(await screen.findByRole('button', { name: '+ New event' }));
    expect(screen.getByRole('dialog', { name: 'New event' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
