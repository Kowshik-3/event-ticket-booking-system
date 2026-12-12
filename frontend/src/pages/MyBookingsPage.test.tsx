import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { customer, daysFromNow, makeBooking, renderWithProviders } from '../test/utils';
import { MyBookingsPage } from './MyBookingsPage';

vi.mock('../api/endpoints', () => ({ api: { myBookings: vi.fn(), cancelBooking: vi.fn() } }));

const upcoming = makeBooking({ id: 31, tickets: 2, totalPrice: 700 });
const past = makeBooking({ id: 12, event: { name: 'Old Gig', startsAt: daysFromNow(-3) } });
const cancelled = makeBooking({ id: 20, status: 'cancelled', cancelledAt: daysFromNow(-1), event: { name: 'Called Off' } });

describe('MyBookingsPage', () => {
  it('splits bookings into "Coming up" and "Past and cancelled"', async () => {
    vi.mocked(api.myBookings).mockResolvedValue([upcoming, past, cancelled]);
    renderWithProviders(<MyBookingsPage />, { user: customer });

    const comingUp = await screen.findByRole('region', { name: 'Coming up' });
    const history = screen.getByRole('region', { name: 'Past and cancelled' });

    expect(within(comingUp).getByText('Kolkata Derby')).toBeInTheDocument();
    expect(within(comingUp).getByText('REF #000031', { exact: false })).toBeInTheDocument();
    expect(within(comingUp).getByText('CONFIRMED')).toBeInTheDocument();
    expect(within(comingUp).getByText('₹700')).toBeInTheDocument();
    expect(within(history).getByText('Old Gig')).toBeInTheDocument();
    expect(within(history).getByText('Called Off')).toHaveClass('line-through');
    expect(within(history).getByText('CANCELLED')).toBeInTheDocument();
  });

  it('offers Cancel only for confirmed bookings of future events', async () => {
    vi.mocked(api.myBookings).mockResolvedValue([upcoming, past, cancelled]);
    renderWithProviders(<MyBookingsPage />, { user: customer });
    await screen.findByText('Kolkata Derby');

    expect(screen.getAllByRole('button', { name: /^Cancel booking/ })).toHaveLength(1);
  });

  it('cancels after a second "Yes, cancel" click and moves the ticket (S4)', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockResolvedValue([upcoming]);
    vi.mocked(api.cancelBooking).mockResolvedValue({ ...upcoming, status: 'cancelled', cancelledAt: new Date().toISOString() });
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    expect(api.cancelBooking).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Keep it/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Yes, cancel/ }));

    expect(api.cancelBooking).toHaveBeenCalledWith(31);
    expect(await screen.findByText('Cancelled. 2 seats went back on sale.')).toBeInTheDocument();
    const history = screen.getByRole('region', { name: 'Past and cancelled' });
    expect(within(history).getByText('CANCELLED')).toBeInTheDocument();
  });

  it('"Keep it" backs out without cancelling', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockResolvedValue([upcoming]);
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    await user.click(screen.getByRole('button', { name: /^Keep it/ }));

    expect(screen.getByRole('button', { name: /^Cancel booking/ })).toBeInTheDocument();
    expect(api.cancelBooking).not.toHaveBeenCalled();
  });

  it('shows a refusal from the server on the ticket', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockResolvedValue([upcoming]);
    vi.mocked(api.cancelBooking).mockRejectedValue(
      new ApiError(409, 'This event has already started, so the booking can no longer be cancelled'),
    );
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    await user.click(screen.getByRole('button', { name: /^Yes, cancel/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('can no longer be cancelled');
  });

  it('shows an empty state with a way to find events', async () => {
    vi.mocked(api.myBookings).mockResolvedValue([]);
    renderWithProviders(<MyBookingsPage />, { user: customer });

    expect(await screen.findByText('No tickets yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find an event' })).toHaveAttribute('href', '/');
  });
});
