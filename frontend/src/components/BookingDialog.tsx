import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage } from '../api/client';
import { session } from '../auth/session';
import { pendingBookings } from '../lib/pendingBookings';
import { newRequestKey } from '../lib/requestKey';
import { api } from '../api/endpoints';
import type { Booking, TicketEvent } from '../api/types';
import { formatDateTime, formatPrice, pluralize } from '../lib/format';
import { Dialog } from './Dialog';
import { Alert, CategoryTag } from './ui';

/**
 * Mirrors the API's limits (backend/src/domain/limits.ts) to guide the customer. The API
 * enforces them: it refuses a bigger booking, or one that would take a customer past
 * the per-event limit across several bookings, and the dialog shows its explanation.
 */
export const MAX_TICKETS_PER_BOOKING = 10;
export const MAX_TICKETS_PER_CUSTOMER_PER_EVENT = 10;

/** Why the event can't be booked right now, from the latest data. */
type Blocker = 'gone' | 'started' | 'sold-out' | 'customer-limit';

const BLOCKER_MESSAGES: Record<Blocker, string> = {
  gone: 'This event is no longer available.',
  started: 'This event has already started, so it can no longer be booked.',
  'sold-out': 'This event is now sold out.',
  'customer-limit': `You already have ${MAX_TICKETS_PER_CUSTOMER_PER_EVENT} tickets for this event, the most one customer can book.`,
};

/**
 * Ticket stepper plus price summary and confirmation. The seats, price and the customer's
 * own tickets for the event are fetched fresh when the dialog opens and again after the
 * API refuses a booking (409), so the limits and totals shown match the server's.
 * The quantity is always between 1 and min(seats left, 10 per booking, what the
 * customer may still add).
 */
export function BookingDialog({
  event: initialEvent,
  onClose,
  onBooked,
  onEventChange,
}: {
  event: TicketEvent;
  onClose: () => void;
  /** `replayed`: an earlier attempt (whose answer was lost) had already made this booking. */
  onBooked: (booking: Booking, replayed: boolean) => void;
  /** Called with fresher event data (seats, price), so the page behind can show it too. */
  onEventChange?: (event: TicketEvent) => void;
}) {
  const [event, setEvent] = useState(initialEvent);
  const [gone, setGone] = useState(false);
  /** Tickets in the customer's confirmed bookings for this event; null while unknown. */
  const [held, setHeld] = useState<number | null>(null);
  const [checking, setChecking] = useState(true);
  const [checkFailed, setCheckFailed] = useState(false);
  const [value, setValue] = useState('1');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Fallback when no signed-in user is known: one key for as long as this dialog is open.
  const [dialogKey] = useState(newRequestKey);

  const onEventChangeRef = useRef(onEventChange);
  onEventChangeRef.current = onEventChange;
  const latestCheck = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Fetches the event's latest seats and price, and the customer's tickets for it. */
  const refresh = useCallback(async () => {
    const check = ++latestCheck.current;
    const isCurrent = () => mounted.current && check === latestCheck.current;
    setChecking(true);
    const user = session.get()?.user;
    const [fresh, mine] = await Promise.allSettled([
      api.getEvent(initialEvent.id),
      user ? api.myBookings() : Promise.resolve(null),
    ]);
    if (!isCurrent()) return;

    if (fresh.status === 'fulfilled') {
      setEvent(fresh.value);
      setGone(false);
      setCheckFailed(false);
      onEventChangeRef.current?.(fresh.value);
    } else if (fresh.reason instanceof ApiError && fresh.reason.status === 404) {
      setGone(true);
    } else {
      setCheckFailed(true); // keep what we have; the server still enforces every rule
    }
    if (mine.status === 'fulfilled' && mine.value) {
      setHeld(
        mine.value
          .filter((b) => b.eventId === initialEvent.id && b.status === 'confirmed')
          .reduce((sum, b) => sum + b.tickets, 0),
      );
    }
    setChecking(false);
  }, [initialEvent.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const customerRemaining = held === null ? MAX_TICKETS_PER_CUSTOMER_PER_EVENT : Math.max(0, MAX_TICKETS_PER_CUSTOMER_PER_EVENT - held);
  const max = Math.min(event.seatsAvailable, MAX_TICKETS_PER_BOOKING, customerRemaining);
  const blocker: Blocker | null = gone
    ? 'gone'
    : new Date(event.startsAt).getTime() <= Date.now()
      ? 'started'
      : event.seatsAvailable === 0
        ? 'sold-out'
        : customerRemaining === 0
          ? 'customer-limit'
          : null;

  const parsed = Number(value);
  const inRange = value !== '' && Number.isInteger(parsed) && parsed >= 1 && parsed <= Math.max(1, max);
  const tickets = inRange ? parsed : 1;
  const clamp = (n: number) => Math.min(Math.max(1, max), Math.max(1, n));

  // When fresher numbers lower the maximum, bring the chosen quantity down with them and
  // say why, so an amount the server would refuse is never sent again.
  const [adjustedTo, setAdjustedTo] = useState<number | null>(null);
  useEffect(() => {
    if (blocker || max < 1) return;
    const current = Number(value);
    if (value !== '' && Number.isInteger(current) && current > max) {
      setValue(String(max));
      setAdjustedTo(max);
    }
    // Only react to new limits, not to typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max, blocker]);

  const valid = blocker === null && inRange;
  const priceChanged = event.price !== initialEvent.price;

  const seatsHint = event.seatsAvailable <= MAX_TICKETS_PER_BOOKING ? `${event.seatsAvailable} left in total` : null;
  const hint =
    held !== null && held > 0
      ? [seatsHint, `You have ${pluralize(held, 'ticket')} for this event, so you can add up to ${customerRemaining} more`].filter(Boolean).join('. ')
      : (seatsHint ?? `Up to ${MAX_TICKETS_PER_CUSTOMER_PER_EVENT} per customer for this event`);

  async function confirm() {
    if (!valid || submitting || checking) return;
    setSubmitting(true);
    setError(null);
    setAdjustedTo(null);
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
          `Your earlier booking of ${pluralize(booking.tickets, 'ticket')} for this event was cancelled, so nothing new was booked. Press "Confirm booking" to book again.`,
        );
        setSubmitting(false);
        return;
      }
      onBooked(booking, replayed);
    } catch (err) {
      // A definite refusal booked nothing: the next attempt starts fresh. Unknown outcomes keep the key.
      if (user && err instanceof ApiError && !err.outcomeUnknown) pendingBookings.settle(user.id, event.id);
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
        // Someone else booked first, the customer's limit was reached elsewhere, or the event
        // changed: show the server's reason and fetch the numbers it decided on.
        setError(err.status === 404 ? BLOCKER_MESSAGES.gone : err.message);
        if (err.status === 404) setGone(true);
        if (err.customerLimit) setHeld(err.customerLimit.alreadyBooked);
        setSubmitting(false);
        await refresh();
        return;
      }
      setError(
        err instanceof ApiError && err.outcomeUnknown
          ? `${err.message} We couldn't confirm your booking. Pressing "Confirm booking" again is safe: you won't be booked twice.`
          : errorMessage(err, "We couldn't complete the booking. Please try again."),
      );
      setSubmitting(false);
    }
  }

  // Messages, from the latest numbers. The server's reason (error) comes first; the blocker
  // line is skipped when that reason already says the same thing.
  const blockerMessage =
    blocker && !(error && (error === BLOCKER_MESSAGES[blocker] || /sold out|can't add more/i.test(error))) ? BLOCKER_MESSAGES[blocker] : null;
  const adjustedMessage =
    adjustedTo === null || blocker
      ? null
      : adjustedTo === event.seatsAvailable && adjustedTo < MAX_TICKETS_PER_BOOKING
        ? `Only ${pluralize(adjustedTo, 'seat')} ${adjustedTo === 1 ? 'is' : 'are'} left now, so we've changed your selection to ${adjustedTo}. Check it and confirm again.`
        : `You can add ${adjustedTo} more for this event, so we've changed your selection to ${adjustedTo}. Check it and confirm again.`;

  return (
    <Dialog title="Book tickets" onClose={onClose} busy={submitting} describedBy="booking-event-summary">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void confirm();
        }}
        className="flex flex-col gap-4"
      >
        <div id="booking-event-summary" className="rounded-lg border border-line bg-paper/60 p-3">
          <div className="mb-1 flex items-center gap-2">
            <CategoryTag category={event.category} />
            <span className="font-mono text-[11px] text-muted">{event.code}</span>
          </div>
          <p className="font-display text-lg font-semibold">{event.name}</p>
          <p className="text-sm text-muted">{event.venue}</p>
          <p className="mt-1 font-mono text-xs text-muted">{formatDateTime(event.startsAt)}</p>
          <p className="mt-1 text-xs text-muted" aria-live="polite">
            {checking ? 'Checking the latest availability…' : ''}
          </p>
        </div>

        {checkFailed && !checking && (
          <p className="text-xs text-muted">
            We couldn't check the latest availability, so these numbers may be out of date. You can still book: we'll tell you
            if the seats have gone.{' '}
            <button type="button" className="cursor-pointer underline" onClick={() => void refresh()}>
              Check again
            </button>
          </p>
        )}

        {blocker === null && (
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
                data-autofocus
                type="number"
                inputMode="numeric"
                min={1}
                max={max}
                step={1}
                value={value}
                onChange={(e) => {
                  setAdjustedTo(null);
                  setValue(e.target.value);
                }}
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
            <p id="tickets-hint" className={`mt-1 text-xs ${inRange ? 'text-muted' : 'text-red-700'}`}>
              {inRange ? hint : `Choose between 1 and ${max}`}
            </p>
          </div>
        )}

        {blocker === null && (
          <div className="flex items-baseline justify-between border-t border-dashed border-line pt-3 font-mono">
            <span className="text-sm text-muted">
              {tickets} × {formatPrice(event.price)}
            </span>
            <span className="text-xl font-semibold" data-testid="booking-total">
              {formatPrice(Math.round(event.price * 100 * tickets) / 100)}
            </span>
          </div>
        )}
        {blocker === null && priceChanged && (
          <p className="text-xs text-muted">
            The price has changed to {formatPrice(event.price)} per ticket since the list was loaded.
          </p>
        )}

        {adjustedMessage && !error && <p className="text-sm text-ink">{adjustedMessage}</p>}
        {(error || blockerMessage) && (
          <Alert>
            {[
              error,
              // After a refusal the server's reason already gives the numbers; just say what changed.
              error && adjustedTo !== null && !blocker ? `We've changed your selection to ${adjustedTo}. Check it and confirm again.` : null,
              blockerMessage,
            ]
              .filter((part): part is string => Boolean(part))
              .map((part, _i, parts) => (parts.length > 1 && !/[.!?]$/.test(part) ? `${part}.` : part))
              .join(' ')}
          </Alert>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            {blocker ? 'Back to events' : 'Not now'}
          </button>
          {blocker === null && (
            <button type="submit" className="btn-primary" disabled={!valid || submitting || checking}>
              {submitting ? 'Booking…' : checking ? 'Checking seats…' : 'Confirm booking'}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
