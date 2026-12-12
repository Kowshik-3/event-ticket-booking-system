import { useState } from 'react';
import { ApiError, errorMessage } from '../api/client';
import { session } from '../auth/session';
import { pendingBookings } from '../lib/pendingBookings';
import { newRequestKey } from '../lib/requestKey';
import { api } from '../api/endpoints';
import type { Booking, TicketEvent } from '../api/types';
import { formatDateTime, formatPrice } from '../lib/format';
import { Dialog } from './Dialog';
import { Alert, CategoryTag } from './ui';

/**
 * Mirrors the API's limits (backend/src/domain/limits.ts) to guide the customer. The API
 * enforces them: it refuses a bigger booking, or one that would take a customer past
 * the per-event limit across several bookings, and the dialog shows its explanation.
 */
export const MAX_TICKETS_PER_BOOKING = 10;
export const MAX_TICKETS_PER_CUSTOMER_PER_EVENT = 10;

/** Ticket stepper (1 … min(seats left, 10)) plus price summary and confirmation. */
export function BookingDialog({
  event,
  onClose,
  onBooked,
}: {
  event: TicketEvent;
  onClose: () => void;
  /** `replayed`: an earlier attempt (whose answer was lost) had already made this booking. */
  onBooked: (booking: Booking, replayed: boolean) => void;
}) {
  const max = Math.max(1, Math.min(event.seatsAvailable, MAX_TICKETS_PER_BOOKING));
  const [value, setValue] = useState('1');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Fallback when no signed-in user is known: one key for as long as this dialog is open.
  const [dialogKey] = useState(newRequestKey);

  const parsed = Number(value);
  const valid = value !== '' && Number.isInteger(parsed) && parsed >= 1 && parsed <= max;
  const tickets = valid ? parsed : 1;
  const clamp = (n: number) => Math.min(max, Math.max(1, n));

  const hint =
    event.seatsAvailable <= MAX_TICKETS_PER_BOOKING
      ? `${event.seatsAvailable} left in total`
      : `Up to ${MAX_TICKETS_PER_CUSTOMER_PER_EVENT} per customer for this event`;

  async function confirm() {
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    // The same key until the outcome is known, even across closing and reopening the
    // dialog: a retry of an attempt that went through returns that booking.
    const user = session.get()?.user;
    try {
      const requestKey = user ? pendingBookings.take(user.id, event.id) : dialogKey;
      const { booking, replayed } = await api.bookEvent(event.id, tickets, requestKey);
      if (user) pendingBookings.settle(user.id, event.id);
      if (replayed && booking.status === 'cancelled') {
        // The earlier attempt did book, but that booking has since been cancelled (e.g. from
        // My bookings after the answer was lost). Nothing new was booked; the key is now
        // forgotten, so confirming again makes a new booking. Never done automatically.
        setError(
          `Your earlier booking of ${booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`} for this event was cancelled, so nothing new was booked. Press "Confirm booking" to book again.`,
        );
        setSubmitting(false);
        return;
      }
      onBooked(booking, replayed);
    } catch (err) {
      // A definite refusal booked nothing: the next attempt starts fresh. Unknown outcomes keep the key.
      if (user && err instanceof ApiError && !err.outcomeUnknown) pendingBookings.settle(user.id, event.id);
      setError(
        err instanceof ApiError && err.outcomeUnknown
          ? `${err.message} We couldn't confirm your booking. Pressing "Confirm booking" again is safe: you won't be booked twice.`
          : errorMessage(err, "We couldn't complete the booking. Please try again."),
      );
      setSubmitting(false);
    }
  }

  return (
    <Dialog title="Book tickets" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void confirm();
        }}
        className="flex flex-col gap-4"
      >
        <div className="rounded-lg border border-line bg-paper/60 p-3">
          <div className="mb-1 flex items-center gap-2">
            <CategoryTag category={event.category} />
            <span className="font-mono text-[11px] text-muted">{event.code}</span>
          </div>
          <p className="font-display text-lg font-semibold">{event.name}</p>
          <p className="text-sm text-muted">{event.venue}</p>
          <p className="mt-1 font-mono text-xs text-muted">{formatDateTime(event.startsAt)}</p>
        </div>

        <div>
          <label htmlFor="tickets" className="field-label">
            Number of tickets
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-secondary h-10 w-10 px-0 text-lg"
              onClick={() => setValue(String(clamp(tickets - 1)))}
              disabled={submitting || tickets <= 1}
              aria-label="One fewer ticket"
            >
              −
            </button>
            <input
              id="tickets"
              type="number"
              inputMode="numeric"
              min={1}
              max={max}
              step={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => setValue(String(clamp(Number.isFinite(parsed) ? Math.round(parsed) : 1)))}
              className="field-input h-10 w-20 text-center font-mono text-base"
              aria-describedby="tickets-hint"
              disabled={submitting}
            />
            <button
              type="button"
              className="btn-secondary h-10 w-10 px-0 text-lg"
              onClick={() => setValue(String(clamp(tickets + 1)))}
              disabled={submitting || tickets >= max}
              aria-label="One more ticket"
            >
              +
            </button>
          </div>
          <p id="tickets-hint" className={`mt-1 text-xs ${valid ? 'text-muted' : 'text-red-700'}`}>
            {valid ? hint : `Choose between 1 and ${max}`}
          </p>
        </div>

        <div className="flex items-baseline justify-between border-t border-dashed border-line pt-3 font-mono">
          <span className="text-sm text-muted">
            {tickets} × {formatPrice(event.price)}
          </span>
          <span className="text-xl font-semibold" data-testid="booking-total">
            {formatPrice(Math.round(event.price * 100 * tickets) / 100)}
          </span>
        </div>

        {error && <Alert>{error}</Alert>}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Not now
          </button>
          <button type="submit" className="btn-primary" disabled={!valid || submitting}>
            {submitting ? 'Booking…' : 'Confirm booking'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
