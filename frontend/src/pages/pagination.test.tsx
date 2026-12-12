import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import type { Page, Paging, SearchParams, TicketEvent } from '../api/types';
import { AdminPage, ADMIN_PAGE_SIZE } from '../admin/AdminPage';
import { AuthProvider } from '../auth/AuthContext';
import { session } from '../auth/session';
import { ToastProvider } from '../components/Toast';
import { asPage, pageNumbers } from '../lib/paging';
import { admin, customer, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { EventsPage, PAGE_SIZE, buildSearch, pageFromSearch } from './EventsPage';
import { EMPTY_FILTERS } from './EventsPage';

vi.mock('../api/endpoints', () => ({
  api: {
    listEvents: vi.fn(),
    searchEvents: vi.fn(),
    getEvent: vi.fn(),
    myBookings: vi.fn(),
    me: vi.fn(),
    bookingSummaries: vi.fn(),
  },
}));

/** TB-27: pages from the API, the page in the address, reset on new filters. */
const ALL = Array.from({ length: 30 }, (_, i) => makeEvent({ id: i + 1, name: `Show ${i + 1}`, category: i % 2 ? 'sports' : 'concert' }));

/** A fake paged API over `events`, like the server: ordered, sliced, with totals. */
function pageOf(events: TicketEvent[], page: number, pageSize: number): Page<TicketEvent> {
  return { items: events.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: events.length, totalPages: Math.ceil(events.length / pageSize) };
}
function serve(events: TicketEvent[]) {
  vi.mocked(api.listEvents).mockImplementation(async (paging?: Paging) => (paging ? pageOf(events, paging.page, paging.pageSize) : events));
  vi.mocked(api.searchEvents).mockImplementation(async (params: SearchParams) => {
    const matching = events.filter((e) => !params.category || e.category === params.category);
    return pageOf(matching, Number(params.page ?? 1), Number(params.pageSize ?? 12));
  });
}

let nav: NavigateFunction;
function Probe() {
  const location = useLocation();
  nav = useNavigate();
  return <output data-testid="address">{location.search}</output>;
}
function renderAt(url: string) {
  session.set({ user: customer });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <ToastProvider>
          <EventsPage />
          <Probe />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}
const address = () => screen.getByTestId('address').textContent;
const pages = () => screen.getByRole('navigation', { name: 'Event pages' });

beforeEach(() => {
  serve(ALL);
  serveLatestEvents(api);
});

describe('helpers', () => {
  it('reads and writes the page safely', () => {
    expect(pageFromSearch('?page=3')).toBe(3);
    for (const bad of ['', '?page=0', '?page=-2', '?page=abc', '?page=1.5', '?page=9999999']) expect(pageFromSearch(bad)).toBe(1);
    expect(buildSearch({ ...EMPTY_FILTERS, q: 'jazz' }, 2)).toBe('?q=jazz&page=2');
    expect(buildSearch(EMPTY_FILTERS, 1)).toBe('');
  });

  it('page numbers: first, last and neighbours, with gaps', () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageNumbers(10, 10)).toEqual([1, null, 9, 10]);
  });

  it('an array (older server) is one page', () => {
    expect(asPage([1, 2])).toEqual({ items: [1, 2], page: 1, pageSize: 2, total: 2, totalPages: 1 });
    expect(asPage([]).totalPages).toBe(0);
  });
});

describe('events pages (TB-27)', () => {
  it('asks for one page, shows the total and moves through pages with the address', async () => {
    const user = userEvent.setup();
    renderAt('/');
    expect(await screen.findByText('30 events coming up · showing 1–12')).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenLastCalledWith({ page: 1, pageSize: PAGE_SIZE });
    expect(screen.getAllByRole('article')).toHaveLength(12);
    expect(within(pages()).getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(pages()).getByRole('button', { name: /Next/ }));
    expect(await screen.findByText('Show 13')).toBeInTheDocument();
    expect(address()).toBe('?page=2');
    expect(screen.queryByText('Show 12')).not.toBeInTheDocument(); // no duplicates from page 1
    expect(screen.getByText('30 events coming up · showing 13–24')).toBeInTheDocument();
    expect(document.getElementById('results-heading')).toHaveFocus();

    await user.click(within(pages()).getByRole('button', { name: 'Page 3' }));
    expect(await screen.findByText('Show 30')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(6);
    expect(within(pages()).getByRole('button', { name: /Next/ })).toBeDisabled();

    act(() => nav(-1)); // Back
    expect(await screen.findByText('Show 13')).toBeInTheDocument();
    expect(address()).toBe('?page=2');
  });

  it('a reload or shared link opens that page', async () => {
    renderAt('/?category=sports&page=2');
    expect(await screen.findByText('15 events match · showing 13–15')).toBeInTheDocument();
    expect(api.searchEvents).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'sports', page: '2', pageSize: '12' }));
  });

  it('new filters go back to page 1, with one request (not one for the old page too)', async () => {
    const user = userEvent.setup();
    renderAt('/?page=3');
    await screen.findByText('Show 30');
    vi.mocked(api.searchEvents).mockClear();
    vi.mocked(api.listEvents).mockClear();

    await user.click(screen.getByRole('button', { name: 'Sports' }));
    await waitFor(() => expect(address()).toBe('?category=sports'));
    expect(await screen.findByText('15 events match · showing 1–12')).toBeInTheDocument();
    expect(api.searchEvents).toHaveBeenCalledTimes(1);
    expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ page: '1' }));
    expect(api.listEvents).not.toHaveBeenCalled();
  });

  it('a page that no longer exists shows the last page instead of an empty list', async () => {
    renderAt('/?page=9');
    expect(await screen.findByText('Show 30')).toBeInTheDocument();
    await waitFor(() => expect(address()).toBe('?page=3'));
    expect(screen.queryByText('Nothing matches your search.')).not.toBeInTheDocument();
  });

  it('one page of results: no page controls', async () => {
    serve(ALL.slice(0, 5));
    renderAt('/');
    expect(await screen.findByText('5 events coming up')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Event pages' })).not.toBeInTheDocument();
  });
});

describe('admin pages (TB-27)', () => {
  beforeEach(() => vi.mocked(api.bookingSummaries).mockResolvedValue({}));

  it('pages the admin list and asks for counts only for the events shown', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 60 }, (_, i) => makeEvent({ id: i + 1, name: `Gig ${i + 1}` }));
    serve(many);
    renderWithProviders(<AdminPage />, { user: admin });
    expect(await screen.findByText('60 events, page 1 of 3')).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenLastCalledWith({ page: 1, pageSize: ADMIN_PAGE_SIZE });
    expect(api.bookingSummaries).toHaveBeenLastCalledWith(many.slice(0, 25).map((e) => e.id));

    await user.click(within(screen.getByRole('navigation', { name: 'Event list pages' })).getByRole('button', { name: 'Page 3' }));
    expect(await screen.findByText('Gig 60')).toBeInTheDocument();
    expect(screen.queryByText('Gig 1')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Include past events'));
    await waitFor(() => expect(api.searchEvents).toHaveBeenLastCalledWith(expect.objectContaining({ includePast: 'true', page: '1' })));
  });
});
