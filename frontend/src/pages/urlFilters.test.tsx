import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import { session } from '../auth/session';
import { AuthProvider } from '../auth/AuthContext';
import { ToastProvider } from '../components/Toast';
import { customer, makeEvent, serveLatestEvents } from '../test/utils';
import { EMPTY_FILTERS, EventsPage, filtersFromSearch, filtersToSearch } from './EventsPage';

vi.mock('../api/endpoints', () => ({
  api: { listEvents: vi.fn(), searchEvents: vi.fn(), bookEvent: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn(), me: vi.fn() },
}));

/** TB-09: filters live in the address: reloads, Back/Forward and shared links work. */
const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening' });
const derby = makeEvent({ id: 2, name: 'Kolkata Derby', price: 350, category: 'sports' });

let nav: NavigateFunction;
let history: string[] = [];
function Probe() {
  const location = useLocation();
  nav = useNavigate();
  history.push(location.search);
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

beforeEach(() => {
  history = [];
  serveLatestEvents(api);
  vi.mocked(api.me).mockResolvedValue({ user: customer } as never);
  vi.mocked(api.listEvents).mockResolvedValue([jazz, derby]);
  vi.mocked(api.searchEvents).mockResolvedValue([derby]);
});

describe('parsing and writing the address', () => {
  it('round-trips every filter in a fixed order', () => {
    const filters = { q: 'derby', category: 'sports', from: '2031-01-01', to: '2031-02-01', minPrice: '100', maxPrice: '500' };
    const search = filtersToSearch(filters);
    expect(search).toBe('?q=derby&category=sports&from=2031-01-01&to=2031-02-01&minPrice=100&maxPrice=500');
    expect(filtersFromSearch(search)).toEqual(filters);
    expect(filtersToSearch(EMPTY_FILTERS)).toBe('');
  });

  it('treats the address as untrusted: drops unknown, malformed and invalid values', () => {
    expect(
      filtersFromSearch('?category=<script>&from=yesterday&to=2031-13-45&minPrice=-5&maxPrice=abc&token=secret&role=admin'),
    ).toEqual(EMPTY_FILTERS);
    expect(filtersFromSearch('?from=2031-02-10&to=2031-02-01')).toEqual({ ...EMPTY_FILTERS, from: '2031-02-10' });
    expect(filtersFromSearch('?minPrice=500&maxPrice=100')).toEqual({ ...EMPTY_FILTERS, minPrice: '500' });
    expect(filtersFromSearch(`?q=${'x'.repeat(500)}`).q).toHaveLength(120);
    expect(filtersFromSearch('?q=a&q=b').q).toBe('a');
  });
});

describe('Events page and the address', () => {
  it('a shared or reloaded URL restores the filters and searches with them', async () => {
    renderAt('/?q=derby&category=sports&maxPrice=500');
    expect(await screen.findByText('1 event matches')).toBeInTheDocument();
    expect(screen.getByLabelText('Search events')).toHaveValue('derby');
    expect(screen.getByRole('button', { name: 'Sports' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Max price (₹)')).toHaveValue(500);
    expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ q: 'derby', category: 'sports', maxPrice: '500' }));
    expect(api.listEvents).not.toHaveBeenCalled();
  });

  it('cleans unsafe parameters out of the address without adding a history entry', async () => {
    renderAt('/?q=derby&token=abc123&minPrice=-1');
    await waitFor(() => expect(address()).toBe('?q=derby'));
    act(() => nav(-1));
    // Replaced, not pushed: there is nothing to go back to inside the page.
    expect(address()).toBe('?q=derby');
  });

  it('typing a search writes it to the address once per pause, refining replaces instead of adding entries', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await screen.findByText('2 events coming up');
    await user.type(screen.getByLabelText('Search events'), 'der');
    await waitFor(() => expect(address()).toBe('?q=der'));
    await user.type(screen.getByLabelText('Search events'), 'by');
    await waitFor(() => expect(address()).toBe('?q=derby'));

    act(() => nav(-1)); // one step back leaves the search entirely
    await waitFor(() => expect(address()).toBe(''));
    expect(screen.getByLabelText('Search events')).toHaveValue('');
    expect(await screen.findByText('2 events coming up', {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('Back and Forward step through filter changes and update the page', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await screen.findByText('2 events coming up');
    await user.click(screen.getByRole('button', { name: 'Sports' }));
    await waitFor(() => expect(address()).toBe('?category=sports'));
    await user.type(screen.getByLabelText('Max price (₹)'), '500');
    await waitFor(() => expect(address()).toBe('?category=sports&maxPrice=500'));

    act(() => nav(-1));
    await waitFor(() => expect(screen.getByLabelText('Max price (₹)')).toHaveValue(null));
    expect(address()).toBe('?category=sports');
    expect(screen.getByRole('button', { name: 'Sports' })).toHaveAttribute('aria-pressed', 'true');

    act(() => nav(1));
    await waitFor(() => expect(screen.getByLabelText('Max price (₹)')).toHaveValue(500));
    expect(address()).toBe('?category=sports&maxPrice=500');
  });

  it('invalid filters never reach the address', async () => {
    const user = userEvent.setup();
    renderAt('/?minPrice=100');
    await screen.findByText('1 event matches');
    await user.type(screen.getByLabelText('Max price (₹)'), '50');
    expect(await screen.findByText("Max price can't be less than min price.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 450));
    expect(address()).toBe('?minPrice=100');
  });

  it('Clear filters empties the address and shows the full list', async () => {
    const user = userEvent.setup();
    renderAt('/?q=derby');
    await screen.findByText('1 event matches');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('2 events coming up', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(address()).toBe('');
  });
});
