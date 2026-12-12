import { useEffect, useRef, useState } from 'react';
import { api } from '../api/endpoints';
import { CATEGORIES, type Booking, type SearchParams, type TicketEvent } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { BookingDialog } from '../components/BookingDialog';
import { EventCard, EventCardSkeleton } from '../components/EventCard';
import { useToast } from '../components/Toast';
import { ErrorPanel } from '../components/ui';
import { CATEGORY_STYLES } from '../lib/categories';
import { firstName, localDayBoundary, pluralize } from '../lib/format';
import { useDebouncedValue, useNow } from '../lib/hooks';

export interface Filters {
  q: string;
  category: string;
  from: string;
  to: string;
  minPrice: string;
  maxPrice: string;
}

export const EMPTY_FILTERS: Filters = { q: '', category: '', from: '', to: '', minPrice: '', maxPrice: '' };

export const hasFilters = (filters: Filters) => Object.values(filters).some((value) => value.trim() !== '');

/** Dates from the date pickers are local days; the API gets exact UTC boundaries. */
export function toSearchParams(filters: Filters): SearchParams {
  return {
    q: filters.q.trim() || undefined,
    category: filters.category || undefined,
    from: localDayBoundary(filters.from, 'start'),
    to: localDayBoundary(filters.to, 'end'),
    minPrice: filters.minPrice.trim() || undefined,
    maxPrice: filters.maxPrice.trim() || undefined,
  };
}

interface LoadState {
  events: TicketEvent[] | null;
  error: unknown;
  /** The filters `events` were loaded for. */
  query?: string;
}

export const SEARCH_DEBOUNCE_MS = 300;

/** The dashboard: search and filters, upcoming events, and booking. */
export function EventsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const now = useNow();

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const debouncedFilters = useDebouncedValue(filters, SEARCH_DEBOUNCE_MS);
  const [state, setState] = useState<LoadState>({ events: null, error: null });
  const [refreshKey, setRefreshKey] = useState(0);
  const [booking, setBooking] = useState<TicketEvent | null>(null);
  const latestRequest = useRef(0);

  useEffect(() => {
    // Only the newest request may update the list: answers for out-of-date filters are dropped.
    const requestId = ++latestRequest.current;
    const filtered = hasFilters(debouncedFilters);
    const params = toSearchParams(debouncedFilters);
    const query = JSON.stringify(filtered ? params : {});
    const request = filtered ? api.searchEvents(params) : api.listEvents();

    request
      .then((events) => {
        if (requestId === latestRequest.current) setState({ events, error: null, query });
      })
      .catch((error: unknown) => {
        if (requestId !== latestRequest.current) return;
        // A failed refresh of the same list (e.g. after booking) keeps it on screen; results
        // for other filters would be misleading, so those are cleared.
        setState((current) => ({ events: current.query === query ? (current.events ?? []) : [], error, query: current.query }));
      });
  }, [debouncedFilters, refreshKey]);

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));
  const filtered = hasFilters(filters);
  const loading = state.events === null;

  // Loading is always safe to repeat. Shows the skeleton again while it runs.
  function retry() {
    setState({ events: null, error: null });
    setRefreshKey((key) => key + 1);
  }

  /** The dialog fetched fresher data for an event: show it on its card straight away. */
  function onEventChange(updated: TicketEvent) {
    setState((current) =>
      current.events ? { ...current, events: current.events.map((e) => (e.id === updated.id ? updated : e)) } : current,
    );
  }

  /** Closing without booking: reload the list, since others may have booked meanwhile. */
  function onDialogClose() {
    setBooking(null);
    setRefreshKey((key) => key + 1);
  }

  function onBooked(result: Booking, replayed: boolean) {
    setBooking(null);
    notify(
      replayed
        ? `Your earlier booking of ${pluralize(result.tickets, 'ticket')} for ${result.event.name} had already gone through, so no new booking was made. See it under My bookings; book again if you want more.`
        : `Booked ${pluralize(result.tickets, 'ticket')} for ${result.event.name}. See them under My bookings.`,
    );
    setRefreshKey((key) => key + 1);
  }

  return (
    <div>
      <p className="kicker">Now booking</p>
      <h1 className="mt-1 font-display text-3xl font-semibold sm:text-4xl">
        What's on next{user ? `, ${firstName(user.name)}` : ''}?
      </h1>

      <section className="card mt-6 flex flex-col gap-4 p-4 sm:p-5" aria-label="Search and filters">
        <div>
          <label htmlFor="search" className="sr-only">
            Search events
          </label>
          <input
            id="search"
            type="search"
            placeholder="Search by event, venue or code…"
            className="field-input py-2.5 text-base"
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
          />
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
          <button
            type="button"
            aria-pressed={filters.category === ''}
            onClick={() => update({ category: '' })}
            className={chipClass(filters.category === '')}
          >
            All
          </button>
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={filters.category === category}
              onClick={() => update({ category: filters.category === category ? '' : category })}
              className={chipClass(filters.category === category)}
            >
              {CATEGORY_STYLES[category].label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div>
            <label htmlFor="from" className="field-label">
              From
            </label>
            <input id="from" type="date" className="field-input" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
          </div>
          <div>
            <label htmlFor="to" className="field-label">
              To
            </label>
            <input id="to" type="date" className="field-input" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
          </div>
          <div>
            <label htmlFor="minPrice" className="field-label">
              Min price (₹)
            </label>
            <input
              id="minPrice"
              type="number"
              min={0}
              inputMode="decimal"
              placeholder="0"
              className="field-input"
              value={filters.minPrice}
              onChange={(e) => update({ minPrice: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="maxPrice" className="field-label">
              Max price (₹)
            </label>
            <input
              id="maxPrice"
              type="number"
              min={0}
              inputMode="decimal"
              placeholder="Any"
              className="field-input"
              value={filters.maxPrice}
              onChange={(e) => update({ maxPrice: e.target.value })}
            />
          </div>
        </div>
      </section>

      <div className="mt-6 mb-3 flex min-h-6 items-center gap-3 text-sm text-muted" aria-live="polite">
        {!loading && state.error == null && (
          <span data-testid="result-count">
            {filtered
              ? `${pluralize(state.events!.length, 'event')} ${state.events!.length === 1 ? 'matches' : 'match'}`
              : `${pluralize(state.events!.length, 'event')} coming up`}
          </span>
        )}
        {filtered && (
          <button type="button" className="btn-link cursor-pointer" onClick={() => setFilters(EMPTY_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>

      {state.error != null && (
        <div className="mb-4">
          <ErrorPanel error={state.error} fallback="We couldn't load events. Please try again." onRetry={retry} />
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading events">
          {Array.from({ length: 4 }, (_, i) => (
            <EventCardSkeleton key={i} />
          ))}
        </div>
      ) : state.events!.length === 0 ? (
        state.error == null && (
          <div className="rounded-xl border-2 border-dashed border-line px-6 py-16 text-center">
            <p className="font-display text-xl">Nothing on that matches.</p>
            <p className="mt-1 text-sm text-muted">Try a different search or clear the filters.</p>
          </div>
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {state.events!.map((event) => (
            <EventCard key={event.id} event={event} now={now} onBook={setBooking} />
          ))}
        </div>
      )}

      {booking && <BookingDialog event={booking} onClose={onDialogClose} onBooked={onBooked} onEventChange={onEventChange} />}
    </div>
  );
}

function chipClass(active: boolean) {
  return `cursor-pointer rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
    active ? 'border-ink bg-ink text-card' : 'border-line bg-white text-ink hover:border-ink'
  }`;
}
