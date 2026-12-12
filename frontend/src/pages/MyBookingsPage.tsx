import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../api/client';
import { api } from '../api/endpoints';
import type { Booking } from '../api/types';
import { useToast } from '../components/Toast';
import { Alert, CategoryTag, DateStub } from '../components/ui';
import { bookingRef, formatDate, formatPrice, hasStarted, pluralize } from '../lib/format';
import { useNow } from '../lib/hooks';

/** A booking can be cancelled while it is confirmed and its event hasn't started. */
export const canCancel = (booking: Booking, now: Date) =>
  booking.status === 'confirmed' && !hasStarted(booking.event.startsAt, now);

export function MyBookingsPage() {
  const now = useNow();
  const { notify } = useToast();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .myBookings()
      .then((list) => active && setBookings(list))
      .catch((err) => {
        if (!active) return;
        setBookings([]);
        setError(errorMessage(err, 'Could not load your bookings'));
      });
    return () => {
      active = false;
    };
  }, []);

  function onCancelled(updated: Booking) {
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

      {error && (
        <div className="mt-6">
          <Alert>{error}</Alert>
        </div>
      )}

      {bookings === null ? (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading bookings">
          {[0, 1].map((i) => (
            <div key={i} className="card h-32 animate-pulse" />
          ))}
        </div>
      ) : bookings.length === 0 && !error ? (
        <div className="mt-8 rounded-xl border-2 border-dashed border-line px-6 py-16 text-center">
          <p className="font-display text-2xl">No tickets yet</p>
          <p className="mt-1 text-sm text-muted">When you book an event, your tickets show up here.</p>
          <Link to="/" className="btn-primary mt-5">
            Find an event
          </Link>
        </div>
      ) : (
        <>
          <BookingSection title="Coming up" bookings={comingUp} now={now} onCancelled={onCancelled} empty="Nothing booked for the days ahead." />
          <BookingSection title="Past and cancelled" bookings={pastAndCancelled} now={now} onCancelled={onCancelled} empty="Nothing here yet." />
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
  empty,
}: {
  title: string;
  bookings: Booking[];
  now: Date;
  onCancelled: (booking: Booking) => void;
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
              <BookingTicket booking={booking} now={now} onCancelled={onCancelled} />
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
}: {
  booking: Booking;
  now: Date;
  onCancelled: (booking: Booking) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelled = booking.status === 'cancelled';

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      onCancelled(await api.cancelBooking(booking.id));
      setConfirming(false);
    } catch (err) {
      setError(errorMessage(err, 'Could not cancel this booking'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card flex overflow-hidden" aria-label={`Booking ${bookingRef(booking.id)}`}>
      <DateStub startsAt={booking.event.startsAt} muted={cancelled} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <CategoryTag category={booking.event.category} />
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest ${
                cancelled ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {cancelled ? 'CANCELLED' : 'CONFIRMED'}
            </span>
          </div>
          <h3 className={`font-display text-lg font-semibold ${cancelled ? 'text-muted line-through' : ''}`}>
            {booking.event.name}
          </h3>
          <p className="text-sm text-muted">{booking.event.venue}</p>
          <p className="mt-1 font-mono text-[11px] text-muted">
            {bookingRef(booking.id)} · booked {formatDate(booking.bookedAt)}
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-dashed border-line pt-3 sm:items-end sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
          <p className="font-mono text-sm">
            {pluralize(booking.tickets, 'ticket')} · <span className="font-semibold">{formatPrice(booking.totalPrice)}</span>
          </p>
          {canCancel(booking, now) &&
            (confirming ? (
              <div className="flex gap-2">
                <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setConfirming(false)} disabled={busy}>
                  Keep it
                </button>
                <button type="button" className="btn-danger px-3 py-1.5" onClick={() => void cancel()} disabled={busy}>
                  {busy ? 'Cancelling…' : 'Yes, cancel'}
                </button>
              </div>
            ) : (
              <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setConfirming(true)}>
                Cancel booking
              </button>
            ))}
          {error && <Alert>{error}</Alert>}
        </div>
      </div>
    </article>
  );
}
