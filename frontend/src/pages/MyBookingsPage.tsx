import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, errorMessage } from '../api/client';
import { api } from '../api/endpoints';
import type { Booking } from '../api/types';
import { useToast } from '../components/Toast';
import { Alert, CategoryTag, DateStub, ErrorPanel } from '../components/ui';
import { bookingRef, formatDateTime, formatPrice, hasStarted, pluralize } from '../lib/format';
import { useDocumentTitle, useNow } from '../lib/hooks';

/** Status badges: text and an icon, so the state doesn't depend on colour (TB-26). */
const STATUS = {
  confirmed: { label: 'CONFIRMED', icon: '✓', spoken: 'confirmed', className: 'bg-emerald-100 text-emerald-800' },
  past: { label: 'EVENT OVER', icon: '•', spoken: 'confirmed, event over', className: 'bg-line text-ink' },
  cancelled: { label: 'CANCELLED', icon: '✕', spoken: 'cancelled', className: 'bg-red-100 text-red-800' },
} as const;

/** A booking can be cancelled while it is confirmed and its event hasn't started. */
export const canCancel = (booking: Booking, now: Date) =>
  booking.status === 'confirmed' && !hasStarted(booking.event.startsAt, now);

export function MyBookingsPage() {
  useDocumentTitle('My bookings');
  const now = useNow();
  const { notify } = useToast();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const latest = useRef(0);
  // A cancelled ticket moves to "Past and cancelled" (a new element): focus it there (TB-20).
  const focusBooking = useRef<number | null>(null);
  useEffect(() => {
    if (focusBooking.current === null || bookings === null) return;
    const ticket = document.querySelector<HTMLElement>(`[data-booking-id="${focusBooking.current}"]`);
    if (ticket) {
      ticket.focus();
      focusBooking.current = null;
    }
  }, [bookings]);

  /** Loads (or reloads) the list. Safe to repeat; only the newest answer is used. */
  const load = useCallback(async () => {
    const requestId = ++latest.current;
    try {
      const list = await api.myBookings();
      if (requestId !== latest.current) return;
      setBookings(list);
      setError(null);
    } catch (err) {
      if (requestId !== latest.current) return;
      // A failed reload keeps the bookings already on screen; a failed first load shows
      // only the error (never "No tickets yet", which would be wrong).
      setError(err);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1; // ignore answers that arrive after leaving the page
    };
  }, [load]);

  function retry() {
    setBookings((current) => (current && current.length ? current : null));
    setError(null);
    return load();
  }

  function onCancelled(updated: Booking) {
    focusBooking.current = updated.id;
    setBookings((list) => list?.map((b) => (b.id === updated.id ? updated : b)) ?? null);
    notify(`Cancelled. ${pluralize(updated.tickets, 'seat')} went back on sale.`);
  }

  const comingUp = (bookings ?? [])
    .filter((b) => b.status === 'confirmed' && !hasStarted(b.event.startsAt, now))
    .sort((a, b) => a.event.startsAt.localeCompare(b.event.startsAt));
  const pastAndCancelled = (bookings ?? []).filter((b) => !comingUp.includes(b));

  return (
    <div>
      <p className="kicker">Your tickets</p>
      <h1 className="mt-1 font-display text-3xl font-semibold sm:text-4xl">My bookings</h1>

      {error != null && (
        <div className="mt-6">
          <ErrorPanel error={error} fallback="We couldn't load your bookings. Please try again." onRetry={retry} />
        </div>
      )}

      {bookings === null ? (
        error == null && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading bookings">
          {[0, 1].map((i) => (
            <div key={i} className="card h-32 animate-pulse" />
          ))}
        </div>
        )
      ) : bookings.length === 0 && error == null ? (
        <div className="mt-8 rounded-xl border-2 border-dashed border-line px-6 py-16 text-center">
          <p className="font-display text-2xl">No tickets yet</p>
          <p className="mt-1 text-sm text-muted">When you book an event, your tickets show up here.</p>
          <Link to="/" className="btn-primary mt-5">
            Find an event
          </Link>
        </div>
      ) : (
        <>
          <BookingSection title="Coming up" bookings={comingUp} now={now} onCancelled={onCancelled} onStale={load} empty="Nothing booked for the days ahead." />
          <BookingSection title="Past and cancelled" bookings={pastAndCancelled} now={now} onCancelled={onCancelled} onStale={load} empty="Nothing here yet." />
        </>
      )}
    </div>
  );
}

function BookingSection({
  title,
  bookings,
  now,
  onCancelled,
  onStale,
  empty,
}: {
  title: string;
  bookings: Booking[];
  now: Date;
  onCancelled: (booking: Booking) => void;
  onStale?: () => unknown;
  empty: string;
}) {
  return (
    <section className="mt-8" aria-label={title}>
      <h2 className="mb-3 font-mono text-xs font-semibold tracking-[0.2em] text-muted uppercase">
        {title} <span className="text-ink">({bookings.length})</span>
      </h2>
      {bookings.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {bookings.map((booking) => (
            <li key={booking.id}>
              <BookingTicket booking={booking} now={now} onCancelled={onCancelled} onStale={onStale} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function BookingTicket({
  booking,
  now,
  onCancelled,
  onStale,
}: {
  booking: Booking;
  now: Date;
  onCancelled: (booking: Booking) => void;
  /** Reloads the list, e.g. when the booking changed elsewhere or a cancel's outcome is unknown. */
  onStale?: () => unknown;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelled = booking.status === 'cancelled';
  const over = !cancelled && hasStarted(booking.event.startsAt, now);
  const status = cancelled ? STATUS.cancelled : over ? STATUS.past : STATUS.confirmed;
  const eventName = booking.event.name;
  // Focus (TB-20): into the question when it opens ("Keep it", the safe choice), back to
  // "Cancel booking" when kept, and onto the ticket itself once cancelled.
  const startRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<'keep' | 'start' | null>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === 'keep') keepRef.current?.focus();
    else if (target === 'start') startRef.current?.focus();
  });

  function openConfirm() {
    focusNext.current = 'keep';
    setConfirming(true);
  }
  function keep() {
    focusNext.current = 'start';
    setConfirming(false);
  }

  /**
   * Trying again is safe: the server cancels a booking at most once (a repeat gets 409
   * "already cancelled" and returns no seats twice).
   */
  async function cancel() {
    if (inFlight.current) return; // a second click while the first is on its way
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      onCancelled(await api.cancelBooking(booking.id));
      setConfirming(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Already cancelled (an earlier attempt went through, or another tab) or the event
        // started: show the booking as it really is now.
        setError(err.message);
        setConfirming(false);
        void onStale?.();
      } else if (err instanceof ApiError && err.outcomeUnknown) {
        setError(`${err.message} We've refreshed your bookings: if this one still shows as confirmed, it wasn't cancelled, and trying again is safe.`);
        void onStale?.();
      } else {
        setError(errorMessage(err, "We couldn't cancel this booking. Please try again."));
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <article
      data-booking-id={booking.id}
      tabIndex={-1}
      className="card flex overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      aria-label={`Booking ${bookingRef(booking.id)}: ${eventName}, ${status.spoken}`}
    >
      <DateStub startsAt={booking.event.startsAt} muted={cancelled} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <CategoryTag category={booking.event.category} />
            <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest ${status.className}`}>
              <span aria-hidden="true">{status.icon}</span>
              <span>{status.label}</span>
            </span>
          </div>
          <h3 className={`font-display text-lg font-semibold ${cancelled ? 'text-muted line-through' : ''}`}>
            {booking.event.name}
          </h3>
          <p className="text-sm text-muted">{booking.event.venue}</p>
          {/* Booking history (TB-26): when it was made and, if so, when it was cancelled, in IST. */}
          <dl className="mt-1 font-mono text-[11px] text-muted">
            <div>
              <dt className="sr-only">Reference</dt>
              <dd>{bookingRef(booking.id)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Booked</dt>
              <dd>{formatDateTime(booking.bookedAt)}</dd>
            </div>
            {cancelled && booking.cancelledAt && (
              <div className="flex gap-1 font-semibold text-red-800">
                <dt>Cancelled</dt>
                <dd>{formatDateTime(booking.cancelledAt)}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="flex flex-col gap-2 border-t border-dashed border-line pt-3 sm:items-end sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
          <p className="font-mono text-sm">
            {pluralize(booking.tickets, 'ticket')} · <span className="font-semibold">{formatPrice(booking.totalPrice)}</span>
          </p>
          {canCancel(booking, now) &&
            (confirming ? (
              <div
                role="group"
                aria-label={`Cancel your booking for ${eventName}?`}
                className="flex flex-col gap-2 sm:items-end"
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && !busy) {
                    e.stopPropagation();
                    keep();
                  }
                }}
              >
                <p className="text-sm font-semibold" aria-hidden="true">
                  Cancel this booking?
                </p>
                <div className="flex gap-2">
                  <button
                    ref={keepRef}
                    type="button"
                    className="btn-secondary px-3 py-1.5"
                    onClick={keep}
                    disabled={busy}
                    aria-label={`Keep it: don't cancel ${eventName}`}
                  >
                    Keep it
                  </button>
                  <button
                    type="button"
                    className="btn-danger px-3 py-1.5"
                    onClick={() => void cancel()}
                    disabled={busy}
                    aria-label={busy ? `Cancelling booking for ${eventName}` : `Yes, cancel my booking for ${eventName}`}
                  >
                    {busy ? 'Cancelling…' : 'Yes, cancel'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                ref={startRef}
                type="button"
                className="btn-secondary px-3 py-1.5"
                onClick={openConfirm}
                aria-label={`Cancel booking for ${eventName}`}
              >
                Cancel booking
              </button>
            ))}
          {error && <Alert>{error}</Alert>}
        </div>
      </div>
    </article>
  );
}
