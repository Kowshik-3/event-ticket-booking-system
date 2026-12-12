import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage } from '../api/client';
import { api } from '../api/endpoints';
import type { BookingSummary, TicketEvent } from '../api/types';
import { pluralize } from '../lib/format';
import { Dialog } from '../components/Dialog';
import { Alert, ErrorPanel, Field } from '../components/ui';

/** "+ Seats": adds seats to an event (default 50). */
export function AddSeatsDialog({
  event,
  onClose,
  onSubmit,
  onUncertain,
}: {
  event: TicketEvent;
  onClose: () => void;
  onSubmit: (seats: number) => Promise<void>;
  /** Reloads the events, when we can't tell whether the seats were added. */
  onUncertain?: () => unknown;
}) {
  const [value, setValue] = useState('50');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const seats = Number(value);
    if (value.trim() === '' || !Number.isInteger(seats) || seats < 1) {
      setFieldError('Enter a whole number of at least 1');
      inputRef.current?.focus();
      return;
    }
    if (seats > 1_000_000) {
      setFieldError('Add at most 1,000,000 seats at a time');
      inputRef.current?.focus();
      return;
    }
    setFieldError(undefined);
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(seats);
    } catch (err) {
      if (err instanceof ApiError && err.outcomeUnknown) {
        // Adding seats isn't safe to repeat blindly: the first request may have worked.
        setError(
          `${err.message} We couldn't confirm whether the seats were added. The seat count above has been refreshed: check it before adding seats again.`,
        );
        void onUncertain?.();
      } else {
        setError(errorMessage(err, "We couldn't add the seats. Please try again."));
      }
      setSubmitting(false);
    }
  }

  return (
    <Dialog title="Add seats" onClose={onClose} busy={submitting} describedBy="add-seats-summary">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <p id="add-seats-summary" className="text-sm text-muted">
          <span className="font-semibold text-ink">{event.name}</span> has{' '}
          <span className="font-mono">{event.seatsAvailable}</span> seats left.
        </p>
        <Field label="Seats to add" htmlFor="seats" error={fieldError} required>
          <input
            ref={inputRef}
            id="seats"
            type="number"
            min={1}
            step={1}
            className="field-input font-mono"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setFieldError(undefined);
            }}
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Adding…' : 'Add seats'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** "Booking"/"bookings" with the confirmed / cancelled breakdown, e.g. "3 bookings (2 confirmed, 1 cancelled)". */
export function describeBookings(summary: BookingSummary): string {
  const parts = [
    summary.confirmed ? `${summary.confirmed} confirmed` : '',
    summary.cancelled ? `${summary.cancelled} cancelled` : '',
  ].filter(Boolean);
  return `${pluralize(summary.total, 'booking')} (${parts.join(', ')})`;
}

/**
 * Delete confirmation. First checks the event's bookings: an event with any booking
 * (confirmed or cancelled) can't be deleted, so customers keep their records, and the
 * dialog explains why instead of offering the delete. The API enforces the same rule.
 */
export function DeleteEventDialog({
  event,
  onClose,
  onConfirm,
  onAlreadyDeleted,
}: {
  event: TicketEvent;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  /** The event is gone already (an earlier attempt worked, or another admin deleted it). */
  onAlreadyDeleted?: () => void;
}) {
  const [summary, setSummary] = useState<BookingSummary | null>(null);
  const [checkError, setCheckError] = useState<unknown>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .bookingSummary(event.id)
      .then((result) => active && setSummary(result))
      .catch((err: unknown) => active && setCheckError(err));
    return () => {
      active = false;
    };
  }, [event.id, checkAttempt]);

  function retryCheck() {
    setCheckError(null);
    setCheckAttempt((n) => n + 1);
  }

  async function confirm() {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404 && onAlreadyDeleted) {
        onAlreadyDeleted();
        return;
      }
      setError(
        err instanceof ApiError && err.outcomeUnknown
          ? `${err.message} Trying again is safe: an event is only ever deleted once.`
          : errorMessage(err, "We couldn't delete the event. Please try again."),
      );
      setSubmitting(false);
      // Someone booked in the meantime: refresh the counts so the dialog explains it.
      if (err instanceof ApiError && err.status === 409) {
        api.bookingSummary(event.id).then(setSummary, () => {});
      }
    }
  }

  const blocked = summary !== null && summary.total > 0;
  const checking = summary === null && checkError == null;
  const eventLabel = (
    <>
      <span className="font-semibold">{event.name}</span> (<span className="font-mono">{event.code}</span>)
    </>
  );

  if (blocked) {
    return (
      <Dialog title="This event can't be deleted" onClose={onClose} describedBy="delete-blocked-summary">
        <div className="flex flex-col gap-4">
          <p id="delete-blocked-summary" className="text-sm">
            {eventLabel} has <span className="font-semibold">{describeBookings(summary)}</span>.
          </p>
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Events with bookings are kept so customers don't lose their booking records. Cancelled bookings count too,
            because they still appear in customers' booking history.
          </p>
          {summary.confirmedTickets > 0 && (
            <p className="text-sm text-muted">
              {pluralize(summary.confirmedTickets, 'ticket')} {summary.confirmedTickets === 1 ? 'is' : 'are'} currently
              booked.
            </p>
          )}
          <div className="flex justify-end">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Got it
            </button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Delete event?" onClose={onClose} busy={submitting} describedBy="delete-summary">
      <div className="flex flex-col gap-4">
        <p id="delete-summary" className="text-sm">This permanently deletes {eventLabel}.</p>
        {checking ? (
          <p className="text-sm text-muted" role="status">
            Checking for bookings…
          </p>
        ) : checkError != null ? (
          <>
            <ErrorPanel error={checkError} fallback="We couldn't check this event's bookings." onRetry={retryCheck} retryLabel="Check again" />
            <p className="text-sm text-muted">You can still delete it: events with bookings are never deleted, so nothing is lost.</p>
          </>
        ) : (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            It has no bookings. This can't be undone.
          </p>
        )}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Keep it
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={() => void confirm()}
            disabled={submitting || checking}
          >
            {submitting ? 'Deleting…' : 'Delete event'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
