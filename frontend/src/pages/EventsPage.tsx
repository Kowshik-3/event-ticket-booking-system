import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api/endpoints';
import { CATEGORIES, type Booking, type SearchParams, type TicketEvent } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { BookingDialog } from '../components/BookingDialog';
import { EventCard, EventCardSkeleton } from '../components/EventCard';
import { useToast } from '../components/Toast';
import { ErrorPanel } from '../components/ui';
import { CATEGORY_STYLES } from '../lib/categories';
import { firstName, istDayBoundary, pluralize } from '../lib/format';
import { useDocumentTitle, useNow } from '../lib/hooks';
import { asPage } from '../lib/paging';
import { Pagination } from '../components/Pagination';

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

/** Dates from the date pickers are IST days; the API gets exact UTC boundaries. */
export function toSearchParams(filters: Filters): SearchParams {
  return {
    q: filters.q.trim() || undefined,
    category: filters.category || undefined,
    from: istDayBoundary(filters.from, 'start'),
    to: istDayBoundary(filters.to, 'end'),
    minPrice: filters.minPrice.trim() || undefined,
    maxPrice: filters.maxPrice.trim() || undefined,
  };
}

export type FilterErrors = Partial<Record<'from' | 'to' | 'minPrice' | 'maxPrice', string>>;

const PRICE_LIMIT = 1_000_000;

function priceError(raw: string): string | undefined {
  const text = raw.trim();
  if (text === '') return undefined;
  const amount = Number(text);
  if (!Number.isFinite(amount)) return 'Enter a number.';
  if (amount < 0) return "Price can't be negative.";
  if (amount > PRICE_LIMIT) return 'Enter at most ₹10,00,000.';
  return undefined;
}

/** Every problem with the filters at once (empty when valid). Invalid filters are never sent. */
export function validateFilters(filters: Filters): FilterErrors {
  const errors: FilterErrors = {};
  const min = priceError(filters.minPrice);
  const max = priceError(filters.maxPrice);
  if (min) errors.minPrice = min;
  if (max) errors.maxPrice = max;
  if (!min && !max && filters.minPrice.trim() !== '' && filters.maxPrice.trim() !== '' && Number(filters.minPrice) > Number(filters.maxPrice)) {
    errors.maxPrice = "Max price can't be less than min price.";
  }
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (filters.from && !day.test(filters.from)) errors.from = 'Enter a valid date.';
  if (filters.to && !day.test(filters.to)) errors.to = 'Enter a valid date.';
  if (!errors.from && !errors.to && filters.from && filters.to && filters.to < filters.from) {
    errors.to = "The end date can't be before the start date.";
  }
  return errors;
}

/** URL query parameter order; only these filter values ever go into the address. */
const URL_KEYS: (keyof Filters)[] = ['q', 'category', 'from', 'to', 'minPrice', 'maxPrice'];
const MAX_QUERY_LENGTH = 120;

/**
 * Filters from the address (?q=jazz&category=concert&from=2031-01-01&maxPrice=500).
 * Untrusted input: unknown parameters are ignored, text is trimmed and capped, an unknown
 * category, a malformed date or an invalid price is dropped, and only the first value of a
 * repeated parameter counts.
 */
export function filtersFromSearch(search: string): Filters {
  const params = new URLSearchParams(search);
  const read = (key: keyof Filters) => (params.get(key) ?? '').trim();
  const candidate: Filters = {
    q: read('q').slice(0, MAX_QUERY_LENGTH),
    category: (CATEGORIES as readonly string[]).includes(read('category')) ? read('category') : '',
    from: read('from'),
    to: read('to'),
    minPrice: read('minPrice'),
    maxPrice: read('maxPrice'),
  };
  const day = /^\d{4}-\d{2}-\d{2}$/;
  for (const key of ['from', 'to'] as const) {
    if (candidate[key] && (!day.test(candidate[key]) || Number.isNaN(Date.parse(candidate[key])))) candidate[key] = '';
  }
  // Drop whatever is still invalid (e.g. a negative price, or "to" before "from").
  const errors = validateFilters(candidate);
  for (const key of Object.keys(errors) as (keyof FilterErrors)[]) candidate[key] = '';
  return candidate;
}

/** The address query for some filters: '' when none are set, otherwise '?…' in a fixed order. */
export function filtersToSearch(filters: Filters): string {
  return buildSearch(filters, 1);
}

/** Events per page (TB-27). */
export const PAGE_SIZE = 12;
const MAX_PAGE = 100_000;

/** The page number in the address (?page=3); 1 when missing or not a sensible number. */
export function pageFromSearch(search: string): number {
  const raw = new URLSearchParams(search).get('page') ?? '';
  const page = /^\d{1,6}$/.test(raw) ? Number(raw) : 1;
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

/** Filters plus page as an address query; page 1 is left out so the plain address stays short. */
export function buildSearch(filters: Filters, page: number): string {
  const params = new URLSearchParams();
  for (const key of URL_KEYS) {
    const value = filters[key].trim();
    if (value) params.set(key, value);
  }
  if (page > 1) params.set('page', String(page));
  const text = params.toString();
  return text ? `?${text}` : '';
}

interface LoadState {
  events: TicketEvent[] | null;
  error: unknown;
  /** The filters `events` were loaded for. */
  query?: string;
  /** Paging (TB-27): all matches, and which page of how many is shown. */
  total?: number;
  page?: number;
  totalPages?: number;
}

export const SEARCH_DEBOUNCE_MS = 300;

/** The dashboard: search and filters, upcoming events, and booking. */
export function EventsPage() {
  useDocumentTitle('Events');
  const { user } = useAuth();
  const { notify } = useToast();
  const now = useNow();

  const location = useLocation();
  const navigate = useNavigate();
  // Filters live in the address, so a reload, Back/Forward and shared links show the same search.
  const [filters, setFilters] = useState<Filters>(() => filtersFromSearch(location.search));
  // Debounced copy used for requests and the address. Back/Forward set it at once (below).
  const [debouncedFilters, setDebouncedFilters] = useState<Filters>(filters);
  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedFilters((previous) => (JSON.stringify(previous) === JSON.stringify(filters) ? previous : filters)),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [filters]);
  const searchRef = useRef(location.search);
  searchRef.current = location.search;
  const debouncedRef = useRef(debouncedFilters);
  debouncedRef.current = debouncedFilters;

  // The address follows the (debounced, valid) filters. Refining the search text replaces
  // the history entry instead of adding one per pause in typing; other changes add one, so
  // Back steps through them. Unknown or invalid parameters are cleaned up without a new entry.
  // New filters go back to page 1 (TB-27); the same filters keep the page.
  useEffect(() => {
    if (Object.keys(validateFilters(debouncedFilters)).length > 0) return;
    const current = searchRef.current;
    const before = filtersFromSearch(current);
    if (filtersToSearch(before) === filtersToSearch(debouncedFilters)) {
      const canonical = buildSearch(debouncedFilters, pageFromSearch(current));
      if (canonical !== current) navigate({ search: canonical }, { replace: true });
      return;
    }
    const refiningText =
      before.q !== '' && debouncedFilters.q.trim() !== '' && URL_KEYS.every((key) => key === 'q' || before[key].trim() === debouncedFilters[key].trim());
    navigate({ search: buildSearch(debouncedFilters, 1) }, { replace: refiningText });
  }, [debouncedFilters, navigate]);

  // Back/Forward (or a link) changed the address: show those filters.
  useEffect(() => {
    const fromUrl = filtersFromSearch(location.search);
    if (filtersToSearch(fromUrl) === filtersToSearch(debouncedRef.current)) return;
    setFilters(fromUrl);
    setDebouncedFilters(fromUrl);
  }, [location.search]);
  const [state, setState] = useState<LoadState>({ events: null, error: null });
  const [refreshKey, setRefreshKey] = useState(0);
  const [booking, setBooking] = useState<TicketEvent | null>(null);
  const latestRequest = useRef(0);
  // A request for new filters is running while earlier results stay on screen (TB-16).
  const [updating, setUpdating] = useState(false);
  // Phones: dates and prices fold away under one button (TB-22). Values stay in the inputs.
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  // The page lives in the address with the filters (TB-27), so it survives reloads and links.
  const page = pageFromSearch(location.search);
  const urlFiltersKey = filtersToSearch(filtersFromSearch(location.search));
  const lastFetch = useRef('');

  useEffect(() => {
    // Invalid filters are shown as field errors and never sent: the current results stay.
    if (Object.keys(validateFilters(debouncedFilters)).length > 0) return;
    // New filters always start at page 1, even before the address has caught up.
    const requestPage = urlFiltersKey === filtersToSearch(debouncedFilters) ? page : 1;
    const filtered = hasFilters(debouncedFilters);
    const params = toSearchParams(debouncedFilters);
    const query = JSON.stringify(filtered ? params : {});
    // The address catching up (page 2 -> 1 after new filters) must not fetch the same page twice.
    const fetchKey = `${query}|${requestPage}|${refreshKey}`;
    if (fetchKey === lastFetch.current) return;
    lastFetch.current = fetchKey;
    // Only the newest request may update the list: answers for out-of-date filters are dropped.
    const requestId = ++latestRequest.current;
    const paging = { page: requestPage, pageSize: PAGE_SIZE };
    const request = filtered
      ? api.searchEvents({ ...params, page: String(paging.page), pageSize: String(paging.pageSize) })
      : api.listEvents(paging);
    setUpdating(true);

    request
      .then((list) => {
        if (requestId !== latestRequest.current) return;
        const result = asPage(list);
        // A page that no longer exists (events deleted or started): show the last one.
        if (result.totalPages > 0 && requestPage > result.totalPages) {
          setUpdating(false);
          navigate({ search: buildSearch(debouncedRef.current, result.totalPages) }, { replace: true });
          return;
        }
        setState({ events: result.items, error: null, query, total: result.total, page: result.page, totalPages: result.totalPages });
        setUpdating(false);
      })
      .catch((error: unknown) => {
        if (requestId !== latestRequest.current) return;
        setUpdating(false);
        // A failed request keeps the results already on screen (marked as earlier results when
        // they were for other filters) next to the error and Try again.
        setState((current) => ({ ...current, events: current.events ?? [], error }));
      });
  }, [debouncedFilters, refreshKey, page, urlFiltersKey, navigate]);

  /** Another page: a new history entry, then focus the results heading for keyboard users. */
  function goToPage(target: number) {
    navigate({ search: buildSearch(debouncedFilters, target) });
    const heading = document.getElementById('results-heading');
    heading?.focus();
    heading?.scrollIntoView?.({ block: 'start' });
  }

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));
  const filtered = hasFilters(filters);
  const loading = state.events === null;
  const total = state.total ?? state.events?.length ?? 0;
  const activeMoreFilters = (['from', 'to', 'minPrice', 'maxPrice'] as const).filter((key) => filters[key].trim() !== '').length;
  const errors = validateFilters(filters);
  const invalid = Object.keys(errors).length > 0;
  const currentQuery = JSON.stringify(filtered ? toSearchParams(filters) : {});
  const showingEarlier = state.error != null && !!state.events?.length && state.query !== undefined && state.query !== currentQuery;
  const fieldProps = (name: keyof FilterErrors) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });
  const fieldError = (name: keyof FilterErrors) =>
    errors[name] ? (
      <p id={`${name}-error`} className="mt-1 text-xs text-red-700">
        {errors[name]}
      </p>
    ) : null;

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
        ? `Your earlier booking of ${pluralize(result.tickets, 'ticket')} for ${result.event.name} had already gone through, so no new booking was made. Book again if you want more.`
        : `Booked ${pluralize(result.tickets, 'ticket')} for ${result.event.name}.`,
      { link: { to: '/bookings', label: 'View in My bookings' } },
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

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" role="group" aria-label="Category">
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

        <button
          type="button"
          className="btn-secondary justify-between sm:hidden"
          aria-expanded={moreFiltersOpen || invalid}
          aria-controls="more-filters"
          onClick={() => setMoreFiltersOpen((open) => !open)}
        >
          <span>
            Dates and prices
            {activeMoreFilters > 0 && <span className="ml-1 font-mono text-xs">({activeMoreFilters} set)</span>}
          </span>
          <span aria-hidden="true">{moreFiltersOpen || invalid ? '▴' : '▾'}</span>
        </button>

        <div id="more-filters" className={`${moreFiltersOpen || invalid ? 'grid' : 'hidden'} grid-cols-2 gap-3 sm:grid md:grid-cols-4`}>
          <div>
            <label htmlFor="from" className="field-label">
              From
            </label>
            <input id="from" type="date" className="field-input" value={filters.from} onChange={(e) => update({ from: e.target.value })} {...fieldProps('from')} />
            {fieldError('from')}
          </div>
          <div>
            <label htmlFor="to" className="field-label">
              To
            </label>
            <input id="to" type="date" className="field-input" value={filters.to} onChange={(e) => update({ to: e.target.value })} {...fieldProps('to')} />
            {fieldError('to')}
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
              {...fieldProps('minPrice')}
            />
            {fieldError('minPrice')}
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
              {...fieldProps('maxPrice')}
            />
            {fieldError('maxPrice')}
          </div>
        </div>
        <p className={`${moreFiltersOpen || invalid ? 'block' : 'hidden'} text-xs text-muted sm:block`}>
          Dates and times are Indian Standard Time (IST).
        </p>
      </section>

      <div className="mt-6 mb-3 flex min-h-6 items-center gap-3 text-sm text-muted" aria-live="polite">
        {invalid && <span>Fix the highlighted filters to update the results.</span>}
        {!invalid && updating && !loading && (
          <span className="inline-flex items-center gap-2" role="status">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-muted border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
            Updating results…
          </span>
        )}
        {!invalid && !updating && !loading && state.error == null && (
          <span data-testid="result-count">
            {filtered
              ? `${pluralize(total, 'event')} ${total === 1 ? 'matches' : 'match'}`
              : `${pluralize(total, 'event')} coming up`}
            {(state.totalPages ?? 0) > 1 &&
              ` · showing ${(state.page! - 1) * PAGE_SIZE + 1}–${(state.page! - 1) * PAGE_SIZE + state.events!.length}`}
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
          {showingEarlier && <p className="mt-2 text-xs text-muted">Showing the results from before this search.</p>}
        </div>
      )}

      <h2 id="results-heading" tabIndex={-1} className="sr-only">
        {filtered ? 'Search results' : 'Upcoming events'}
        {(state.totalPages ?? 0) > 1 ? `, page ${state.page} of ${state.totalPages}` : ''}
      </h2>
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading events">
          {Array.from({ length: 4 }, (_, i) => (
            <EventCardSkeleton key={i} />
          ))}
        </div>
      ) : state.events!.length === 0 ? (
        state.error == null &&
        !updating &&
        (state.query !== '{}' ? (
          // Some filters are set: the events exist, they just don't match.
          <div className="rounded-xl border-2 border-dashed border-line px-6 py-16 text-center">
            <p className="font-display text-xl">Nothing matches your search.</p>
            <p className="mt-1 text-sm text-muted">Try other words, a wider date range or price, or clear the filters.</p>
            <button type="button" className="btn-secondary mt-5" onClick={() => setFilters(EMPTY_FILTERS)}>
              Clear filters
            </button>
          </div>
        ) : (
          // No filters and still nothing: there really are no upcoming events.
          <div className="rounded-xl border-2 border-dashed border-line px-6 py-16 text-center">
            <p className="font-display text-xl">No events coming up yet.</p>
            <p className="mt-1 text-sm text-muted">New events appear here as soon as they're announced. Check back soon.</p>
            {user?.role === 'admin' && (
              <Link to="/admin" className="btn-primary mt-5">
                Create an event
              </Link>
            )}
          </div>
        ))
      ) : (
        <div className="grid gap-4 md:grid-cols-2" aria-busy={updating || undefined}>
          {state.events!.map((event) => (
            <EventCard key={event.id} event={event} now={now} onBook={setBooking} />
          ))}
        </div>
      )}

      {!loading && !invalid && (
        <Pagination page={state.page ?? 1} totalPages={state.totalPages ?? 0} onChange={goToPage} label="Event pages" disabled={updating} />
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
