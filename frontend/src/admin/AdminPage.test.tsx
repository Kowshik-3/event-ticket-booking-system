import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE } from '../api/client';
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
    bookingSummary: vi.fn(),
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
    expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ includePast: 'true' }));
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

  describe('deleting an event', () => {
    const noBookings = { total: 0, confirmed: 0, cancelled: 0, confirmedTickets: 0 };

    async function openDelete() {
      const user = userEvent.setup();
      renderWithProviders(<AdminPage />, { user: admin });
      await user.click(await screen.findByRole('button', { name: 'Delete Monsoon Jazz Evening' }));
      return { user, dialog: screen.getByRole('dialog') };
    }

    it('deletes an event without bookings only after confirmation', async () => {
      vi.mocked(api.bookingSummary).mockResolvedValue(noBookings);
      vi.mocked(api.deleteEvent).mockResolvedValue(undefined);
      const { user, dialog } = await openDelete();

      expect(api.bookingSummary).toHaveBeenCalledWith(1);
      expect(await within(dialog).findByText("It has no bookings. This can't be undone.")).toBeInTheDocument();
      expect(api.deleteEvent).not.toHaveBeenCalled();

      vi.mocked(api.listEvents).mockResolvedValue([tughlaq]);
      await user.click(within(dialog).getByRole('button', { name: 'Delete event' }));

      expect(api.deleteEvent).toHaveBeenCalledWith(1);
      expect(await screen.findByText('Deleted Monsoon Jazz Evening.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('does not offer Delete until the booking check has finished', async () => {
      vi.mocked(api.bookingSummary).mockReturnValue(new Promise(() => {}));
      const { dialog } = await openDelete();

      expect(within(dialog).getByText('Checking for bookings…')).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Delete event' })).toBeDisabled();
    });

    it('explains why an event with bookings cannot be deleted, with the counts', async () => {
      vi.mocked(api.bookingSummary).mockResolvedValue({ total: 3, confirmed: 2, cancelled: 1, confirmedTickets: 5 });
      const { user } = await openDelete();

      const dialog = await screen.findByRole('dialog', { name: "This event can't be deleted" });
      expect(dialog).toHaveTextContent('Monsoon Jazz Evening (MONSOON-JAZZ) has 3 bookings (2 confirmed, 1 cancelled).');
      expect(dialog).toHaveTextContent("Events with bookings are kept so customers don't lose their booking records.");
      expect(dialog).toHaveTextContent('5 tickets are currently booked.');
      expect(within(dialog).queryByRole('button', { name: 'Delete event' })).not.toBeInTheDocument();

      await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(api.deleteEvent).not.toHaveBeenCalled();
    });

    it('treats cancelled bookings as records that block deletion', async () => {
      vi.mocked(api.bookingSummary).mockResolvedValue({ total: 1, confirmed: 0, cancelled: 1, confirmedTickets: 0 });
      await openDelete();

      const dialog = await screen.findByRole('dialog', { name: "This event can't be deleted" });
      expect(dialog).toHaveTextContent('has 1 booking (1 cancelled).');
      expect(dialog).toHaveTextContent('Cancelled bookings count too');
      expect(dialog).not.toHaveTextContent('currently booked');
    });

    it('switches to the explanation when someone books while the dialog is open', async () => {
      vi.mocked(api.bookingSummary)
        .mockResolvedValueOnce(noBookings)
        .mockResolvedValueOnce({ total: 1, confirmed: 1, cancelled: 0, confirmedTickets: 2 });
      vi.mocked(api.deleteEvent).mockRejectedValue(
        new ApiError(409, "This event has 1 booking (1 confirmed), so it can't be deleted."),
      );
      const { user, dialog } = await openDelete();
      await within(dialog).findByText("It has no bookings. This can't be undone.");

      await user.click(within(dialog).getByRole('button', { name: 'Delete event' }));

      const blocked = await screen.findByRole('dialog', { name: "This event can't be deleted" });
      expect(blocked).toHaveTextContent('has 1 booking (1 confirmed).');
      expect(screen.queryByText('Deleted Monsoon Jazz Evening.')).not.toBeInTheDocument();
    });

    it('still lets the admin try when the booking check fails (the API enforces the rule)', async () => {
      vi.mocked(api.bookingSummary).mockRejectedValue(new ApiError(0, NETWORK_ERROR_MESSAGE));
      vi.mocked(api.deleteEvent).mockResolvedValue(undefined);
      const { user, dialog } = await openDelete();

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
      expect(within(dialog).getByText(/You can still delete it: events with bookings are never deleted/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Delete event' }));
      expect(api.deleteEvent).toHaveBeenCalledWith(1);
    });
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
