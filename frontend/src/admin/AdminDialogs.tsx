import { useState, type FormEvent } from 'react';
import { errorMessage } from '../api/client';
import type { TicketEvent } from '../api/types';
import { Dialog } from '../components/Dialog';
import { Alert, Field } from '../components/ui';

/** "+ Seats": adds seats to an event (default 50). */
export function AddSeatsDialog({
  event,
  onClose,
  onSubmit,
}: {
  event: TicketEvent;
  onClose: () => void;
  onSubmit: (seats: number) => Promise<void>;
}) {
  const [value, setValue] = useState('50');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const seats = Number(value);
    if (!Number.isInteger(seats) || seats < 1) {
      setError('Enter a whole number of at least 1');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(seats);
    } catch (err) {
      setError(errorMessage(err, 'Could not add seats'));
      setSubmitting(false);
    }
  }

  return (
    <Dialog title="Add seats" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          <span className="font-semibold text-ink">{event.name}</span> has{' '}
          <span className="font-mono">{event.seatsAvailable}</span> seats left.
        </p>
        <Field label="Seats to add" htmlFor="seats">
          <input
            id="seats"
            type="number"
            min={1}
            step={1}
            className="field-input font-mono"
            value={value}
            onChange={(e) => setValue(e.target.value)}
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

/** Delete confirmation, warning that the event's bookings go too. */
export function DeleteEventDialog({
  event,
  onClose,
  onConfirm,
}: {
  event: TicketEvent;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function confirm() {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the event'));
      setSubmitting(false);
    }
  }

  return (
    <Dialog title="Delete event?" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          This permanently deletes <span className="font-semibold">{event.name}</span> (
          <span className="font-mono">{event.code}</span>).
        </p>
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Every booking for this event is removed too. This can't be undone.
        </p>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Keep it
          </button>
          <button type="button" className="btn-danger" onClick={() => void confirm()} disabled={submitting}>
            {submitting ? 'Deleting…' : 'Delete event'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
