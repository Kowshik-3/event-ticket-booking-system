import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/endpoints';
import type { BookingSummary, EventDetailsInput, EventInput, TicketEvent } from '../api/types';
import { Dialog } from '../components/Dialog';
import { useToast } from '../components/Toast';
import { CategoryTag, ErrorPanel } from '../components/ui';
import { formatDateTime, formatPrice, hasStarted, pluralize } from '../lib/format';
import { useDocumentTitle, useMediaQuery, useNow } from '../lib/hooks';
import { asPage } from '../lib/paging';
import { Pagination } from '../components/Pagination';

/** Events per admin page (TB-27). */
export const ADMIN_PAGE_SIZE = 25;
import { AddSeatsDialog, DeleteEventDialog } from './AdminDialogs';
import { EventForm } from './EventForm';

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; event: TicketEvent }
  | { kind: 'seats'; event: TicketEvent }
  | { kind: 'delete'; event: TicketEvent }
  | null;

/** Box office: list, create, edit, delete events and add seats. */
export function AdminPage() {
  useDocumentTitle('Manage events');
  const { notify } = useToast();
  const now = useNow();
  const [includePast, setIncludePast] = useState(false);
  const [events, setEvents] = useState<TicketEvent[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [updating, setUpdating] = useState(false);
  // One layout at a time: cards below 768px, the table from there (TB-15).
  const wide = useMediaQuery('(min-width: 768px)', true);
  // Booked seats per event (TB-15). Optional: if it can't be loaded the list still works.
  const [summaries, setSummaries] = useState<Record<number, BookingSummary> | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    setUpdating(true);
    try {
      const paging = { page, pageSize: ADMIN_PAGE_SIZE };
      const result = asPage(
        includePast
          ? await api.searchEvents({ includePast: 'true', page: String(page), pageSize: String(ADMIN_PAGE_SIZE) })
          : await api.listEvents(paging),
      );
      // This page is gone (the last event on it was deleted): show the new last page.
      if (result.totalPages > 0 && page > result.totalPages) {
        setPage(result.totalPages);
        return;
      }
      const list = result.items;
      setEvents(list);
      setTotalPages(result.totalPages);
      setTotal(result.total);
      setError(null);
      const ids = list.map((event) => event.id).slice(0, 100);
      // Kept apart from the list: a failure here only hides the "Booked" figures.
      if (ids.length) {
        Promise.resolve()
          .then(() => api.bookingSummaries(ids))
          .then(setSummaries, () => setSummaries(null));
      }
    } catch (err) {
      // A failed reload keeps the table as it was; a failed first load shows no rows
      // (never "No events yet", which would be wrong).
      setError(err);
    } finally {
      setUpdating(false);
    }
  }, [includePast, page]);

  function retry() {
    setEvents((current) => (current && current.length ? current : null));
    setError(null);
    return load();
  }

  /** The dialog's event as it is in the (possibly just reloaded) list. */
  const fresh = (event: TicketEvent) => events?.find((e) => e.id === event.id) ?? event;

  useEffect(() => {
    void load();
  }, [load]);

  const close = () => setDialog(null);

  async function create(body: EventInput | EventDetailsInput) {
    const created = await api.createEvent(body as EventInput);
    close();
    notify(`Created ${created.name} (${created.code}).`);
    await load();
  }

  async function update(event: TicketEvent, body: EventDetailsInput) {
    const updated = await api.updateEvent(event.id, body);
    close();
    notify(`Saved changes to ${updated.name}.`);
    await load();
  }

  async function addSeats(event: TicketEvent, seats: number) {
    const updated = await api.addSeats(event.id, seats);
    close();
    notify(`Added ${seats} seats to ${updated.name}. ${updated.seatsAvailable} now available.`);
    await load();
  }

  async function remove(event: TicketEvent) {
    await api.deleteEvent(event.id);
    close();
    notify(`Deleted ${event.name}.`);
    await load();
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">Box office</p>
          <h1 className="mt-1 font-display text-3xl font-semibold sm:text-4xl">Manage events</h1>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent"
              checked={includePast}
              onChange={(e) => {
                setIncludePast(e.target.checked);
                setPage(1);
              }}
            />
            Include past events
          </label>
          <button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'create' })}>
            + New event
          </button>
        </div>
      </div>

      {error != null && (
        <div className="mt-6">
          <ErrorPanel error={error} fallback="We couldn't load events. Please try again." onRetry={retry} />
        </div>
      )}

      <p className="mt-6 min-h-5 text-sm text-muted" aria-live="polite">
        {updating && events !== null ? 'Updating the list…' : events?.length ? `${total.toLocaleString('en-IN')} ${total === 1 ? 'event' : 'events'}${totalPages > 1 ? `, page ${page} of ${totalPages}` : ''}` : ''}
      </p>

      {events === null ? (
        <div className="card mt-2 px-4 py-10 text-center text-muted" aria-busy={error == null}>
          {error == null ? 'Loading events…' : "Events couldn't be loaded."}
        </div>
      ) : events.length === 0 ? (
        <div className="mt-2 rounded-xl border-2 border-dashed border-line px-6 py-12 text-center">
          <p className="font-display text-xl">{includePast ? 'No events yet.' : 'No upcoming events yet.'}</p>
          <p className="mt-1 text-sm text-muted">
            {includePast
              ? 'Create the first one with “+ New event”.'
              : 'Create one with “+ New event”, or tick “Include past events” to see older ones.'}
          </p>
        </div>
      ) : !wide ? (
        // Phones and small tablets (TB-15): one card per event, actions always on screen.
        <ul className="mt-2 flex flex-col gap-3" aria-label="Events">
          {events.map((event) => {
            const past = hasStarted(event.startsAt, now);
            return (
              <li key={event.id} className={`card p-4 ${past ? 'bg-paper/60' : ''}`}>
                <EventHeading event={event} past={past} />
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-xs">
                  <dt className="text-muted">When</dt>
                  <dd>{formatDateTime(event.startsAt)}</dd>
                  <dt className="text-muted">Price</dt>
                  <dd>{formatPrice(event.price)}</dd>
                  <dt className="text-muted">Booked</dt>
                  <dd>{bookedText(summaries?.[event.id])}</dd>
                  <dt className="text-muted">Seats left</dt>
                  <dd>{seatsLeft(event)}</dd>
                </dl>
                <EventActions event={event} onOpen={setDialog} className="mt-4 grid grid-cols-3 gap-2" />
              </li>
            );
          })}
        </ul>
      ) : (
        // From 768px: the table.
        <div className="card mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Events, with booked seats and actions</caption>
            <thead className="border-b border-line font-mono text-[11px] tracking-widest text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Event</th>
                <th scope="col" className="px-4 py-3 font-semibold">When</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Price</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Booked</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Seats left</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => {
                const past = hasStarted(event.startsAt, now);
                return (
                  <tr key={event.id} className={`border-b border-dashed border-line last:border-0 ${past ? 'bg-paper/60' : ''}`}>
                    <td className="px-4 py-3">
                      <EventHeading event={event} past={past} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs lg:whitespace-nowrap">{formatDateTime(event.startsAt)}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatPrice(event.price)}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{bookedText(summaries?.[event.id])}</td>
                    <td className="px-4 py-3 text-right font-mono">{seatsLeft(event)}</td>
                    <td className="px-4 py-3">
                      <EventActions event={event} onOpen={setDialog} className="flex flex-wrap justify-end gap-1 lg:flex-nowrap" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {events !== null && events.length > 0 && (
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label="Event list pages" disabled={updating} />
      )}

      {dialog?.kind === 'create' && (
        <Dialog title="New event" onClose={close} wide>
          <EventForm onSubmit={create} onCancel={close} onUncertain={load} />
        </Dialog>
      )}
      {dialog?.kind === 'edit' && (
        <Dialog title={`Edit ${dialog.event.code}`} onClose={close} wide>
          <EventForm event={dialog.event} onSubmit={(body) => update(dialog.event, body as EventDetailsInput)} onCancel={close} />
        </Dialog>
      )}
      {dialog?.kind === 'seats' && (
        <AddSeatsDialog
          event={fresh(dialog.event)}
          onClose={close}
          onSubmit={(seats) => addSeats(dialog.event, seats)}
          onUncertain={load}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteEventDialog
          event={dialog.event}
          onClose={close}
          onConfirm={() => remove(dialog.event)}
          onAlreadyDeleted={() => {
            close();
            notify(`${dialog.event.name} was already deleted.`);
            void load();
          }}
        />
      )}
    </div>
  );
}

function EventHeading({ event, past }: { event: TicketEvent; past: boolean }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <CategoryTag category={event.category} />
        <span className="font-mono text-[11px] text-muted">{event.code}</span>
        {past && <span className="font-mono text-[10px] text-muted uppercase">· past</span>}
      </div>
      <p className="mt-1 font-semibold">{event.name}</p>
      <p className="text-xs text-muted">{event.venue}</p>
    </>
  );
}

function seatsLeft(event: TicketEvent) {
  return event.seatsAvailable === 0 ? (
    <span className="font-semibold text-accent">Sold out</span>
  ) : (
    event.seatsAvailable.toLocaleString('en-IN')
  );
}

/** "12 seats (3 bookings)" confirmed, or "—" while the counts are unknown. */
function bookedText(summary: BookingSummary | undefined): string {
  if (!summary) return '—';
  return `${pluralize(summary.confirmedTickets, 'seat')} (${pluralize(summary.confirmed, 'booking')})`;
}

function EventActions({
  event,
  onOpen,
  className,
}: {
  event: TicketEvent;
  onOpen: (state: DialogState) => void;
  className: string;
}) {
  return (
    <div className={className}>
      <button type="button" className="btn-secondary px-2.5 py-1" onClick={() => onOpen({ kind: 'edit', event })} aria-label={`Edit ${event.name}`}>
        Edit
      </button>
      <button type="button" className="btn-secondary px-2.5 py-1" onClick={() => onOpen({ kind: 'seats', event })} aria-label={`Add seats to ${event.name}`}>
        + Seats
      </button>
      <button
        type="button"
        className="btn-secondary px-2.5 py-1 text-red-700 hover:border-red-700"
        onClick={() => onOpen({ kind: 'delete', event })}
        aria-label={`Delete ${event.name}`}
      >
        Delete
      </button>
    </div>
  );
}
