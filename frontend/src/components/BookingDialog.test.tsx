import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import type { Booking } from '../api/types';
import { deferred, makeBooking, makeEvent, serveLatestEvents } from '../test/utils';
import { BookingDialog } from './BookingDialog';

vi.mock('../api/endpoints', () => ({ api: { bookEvent: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn() } }));

beforeEach(() => serveLatestEvents(api));

const derby = makeEvent({ id: 7, name: 'Kolkata Derby', price: 350, seatsAvailable: 2, category: 'sports' });

describe('BookingDialog', () => {
  it('keeps the stepper between 1 and the seats left (AC19)', async () => {
    const user = userEvent.setup();
    render(<BookingDialog event={derby} onClose={vi.fn()} onBooked={vi.fn()} />);

    const input = screen.getByLabelText('Number of tickets');
    const less = screen.getByRole('button', { name: 'One fewer ticket' });
    const more = screen.getByRole('button', { name: 'One more ticket' });

    expect(input).toHaveValue(1);
    expect(less).toBeDisabled();
    await user.click(more);
    expect(input).toHaveValue(2);
    expect(more).toBeDisabled();
    expect(screen.getByText('2 left in total')).toBeInTheDocument();
  });

  it('caps a booking at 10 tickets even when more seats are left', async () => {
    const user = userEvent.setup();
    render(<BookingDialog event={makeEvent({ seatsAvailable: 500 })} onClose={vi.fn()} onBooked={vi.fn()} />);

    const more = screen.getByRole('button', { name: 'One more ticket' });
    for (let i = 0; i < 12; i++) if (!(more as HTMLButtonElement).disabled) await user.click(more);

    expect(screen.getByLabelText('Number of tickets')).toHaveValue(10);
    expect(screen.getByText('Up to 10 per customer for this event')).toBeInTheDocument();
  });

  it('blocks a typed value above the maximum', async () => {
    const user = userEvent.setup();
    render(<BookingDialog event={derby} onClose={vi.fn()} onBooked={vi.fn()} />);

    const input = screen.getByLabelText('Number of tickets');
    await user.clear(input);
    await user.type(input, '5');

    expect(screen.getByText('Choose between 1 and 2')).toBeInTheDocument();
    expect((await screen.findByRole('button', { name: 'Confirm booking' }))).toBeDisabled();
  });

  it('shows the price breakdown and books the chosen number', async () => {
    const user = userEvent.setup();
    const booking = makeBooking({ tickets: 2, totalPrice: 700 });
    const pending = deferred<{ booking: Booking; replayed: boolean }>();
    vi.mocked(api.bookEvent).mockReturnValue(pending.promise);
    const onBooked = vi.fn();
    render(<BookingDialog event={derby} onClose={vi.fn()} onBooked={onBooked} />);

    await user.click(screen.getByRole('button', { name: 'One more ticket' }));
    expect(screen.getByText('2 × ₹350')).toBeInTheDocument();
    expect(screen.getByTestId('booking-total')).toHaveTextContent('₹700');

    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));
    expect(screen.getByRole('button', { name: 'Booking…' })).toBeDisabled();
    expect(api.bookEvent).toHaveBeenCalledWith(7, 2, expect.any(String));

    pending.resolve({ booking, replayed: false });
    await vi.waitFor(() => expect(onBooked).toHaveBeenCalledWith(booking, false));
  });

  it('explains the per-customer limit when the server refuses (tickets already held)', async () => {
    const user = userEvent.setup();
    const message = 'You already have 8 tickets for this event. Each customer can book up to 10, so you can add 2 more.';
    vi.mocked(api.bookEvent).mockRejectedValue(new ApiError(409, message));
    render(<BookingDialog event={makeEvent({ seatsAvailable: 500 })} onClose={vi.fn()} onBooked={vi.fn()} />);

    const more = screen.getByRole('button', { name: 'One more ticket' });
    for (let i = 0; i < 4; i++) await user.click(more);
    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    expect(api.bookEvent).toHaveBeenCalledWith(expect.any(Number), 5, expect.any(String));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('shows a refusal from the server inside the dialog', async () => {
    const user = userEvent.setup();
    vi.mocked(api.bookEvent).mockRejectedValue(new ApiError(409, 'Only 1 seat left for this event'));
    render(<BookingDialog event={derby} onClose={vi.fn()} onBooked={vi.fn()} />);

    await user.click((await screen.findByRole('button', { name: 'Confirm booking' })));

    expect(await screen.findByRole('alert')).toHaveTextContent('Only 1 seat left for this event');
    expect((await screen.findByRole('button', { name: 'Confirm booking' }))).toBeEnabled();
  });

  it('closes with "Not now", Escape or a click on the backdrop', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<BookingDialog event={derby} onClose={onClose} onBooked={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('dialog-backdrop'));

    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
