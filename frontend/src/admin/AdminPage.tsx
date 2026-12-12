import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/endpoints';
import type { EventDetailsInput, EventInput, TicketEvent } from '../api/types';
import { Dialog } from '../components/Dialog';
import { useToast } from '../components/Toast';
import { CategoryTag, ErrorPanel } from '../components/ui';
import { formatDateTime, formatPrice, hasStarted } from '../lib/format';
import { useDocumentTitle, useNow } from '../lib/hooks';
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

  const load = useCallback(async () => {
    try {
      const list = includePast ? await api.searchEvents({ includePast: 'true' }) : await api.listEvents();
      setEvents(list);
      setError(null);
    } catch (err) {
      // A failed reload keeps the table as it was; a failed first load shows no rows
      // (never "No events yet", which would be wrong).
      setError(err);
    }
  }, [includePast]);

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
              onChange={(e) => setIncludePast(e.target.checked)}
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

      <div className="card mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line font-mono text-[11px] tracking-widest text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-semibold">Event</th>
              <th className="px-4 py-3 font-semibold">When</th>
              <th className="px-4 py-3 text-right font-semibold">Price</th>
              <th className="px-4 py-3 text-right font-semibold">Seats left</th>
              <th className="px-4 py-3 text-right font-semibold">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {events === null ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">
                  {error == null ? 'Loading events…' : "Events couldn't be loaded."}
                </td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">
                  No events yet. Create the first one with “+ New event”.
                </td>
              </tr>
            ) : (
              events.map((event) => {
                const past = hasStarted(event.startsAt, now);
                return (
                  <tr key={event.id} className={`border-b border-dashed border-line last:border-0 ${past ? 'bg-paper/60' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <CategoryTag category={event.category} />
                        <span className="font-mono text-[11px] text-muted">{event.code}</span>
                        {past && <span className="font-mono text-[10px] text-muted uppercase">· past</span>}
                      </div>
                      <p className="mt-1 font-semibold">{event.name}</p>
                      <p className="text-xs text-muted">{event.venue}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{formatDateTime(event.startsAt)}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatPrice(event.price)}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {event.seatsAvailable === 0 ? (
                        <span className="font-semibold text-accent">Sold out</span>
                      ) : (
                        event.seatsAvailable.toLocaleString('en-IN')
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1 whitespace-nowrap">
                        <button type="button" className="btn-secondary px-2.5 py-1" onClick={() => setDialog({ kind: 'edit', event })} aria-label={`Edit ${event.name}`}>
                          Edit
                        </button>
                        <button type="button" className="btn-secondary px-2.5 py-1" onClick={() => setDialog({ kind: 'seats', event })} aria-label={`Add seats to ${event.name}`}>
                          + Seats
                        </button>
                        <button
                          type="button"
                          className="btn-secondary px-2.5 py-1 text-red-700 hover:border-red-700"
                          onClick={() => setDialog({ kind: 'delete', event })}
                          aria-label={`Delete ${event.name}`}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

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
