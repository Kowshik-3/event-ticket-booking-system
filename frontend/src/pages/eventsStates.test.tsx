import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import type { TicketEvent } from '../api/types';
import { admin, customer, deferred, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { EventsPage } from './EventsPage';

vi.mock('../api/endpoints', () => ({
  api: { listEvents: vi.fn(), searchEvents: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn(), bookEvent: vi.fn() },
}));

const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening', category: 'concert', price: 850 });
const derby = makeEvent({ id: 2, name: 'Kolkata Derby', category: 'sports', price: 350 });

beforeEach(() => {
  vi.mocked(api.listEvents).mockResolvedValue([jazz, derby]);
  serveLatestEvents(api);
});

describe('loading and empty states (TB-16)', () => {
  it('no filters and no events: says there are none yet (admins get a link to create one)', async () => {
    vi.mocked(api.listEvents).mockResolvedValue([]);
    renderWithProviders(<EventsPage />, { user: admin });
    expect(await screen.findByText('No events coming up yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an event' })).toHaveAttribute('href', '/admin');
    expect(screen.queryByText('Nothing matches your search.')).not.toBeInTheDocument();
  });

  it('filters that match nothing: says so and offers Clear filters, which brings the list back', async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchEvents).mockResolvedValue([]);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(await screen.findByText('Nothing matches your search.')).toBeInTheDocument();
    expect(screen.queryByText('No events coming up yet.')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' }).at(-1)!);
    expect(await screen.findByText('2 events coming up')).toBeInTheDocument();
  });

  it('while new results load, the old ones stay with "Updating results…" (and no misleading empty state)', async () => {
    const user = userEvent.setup();
    const pending = deferred<TicketEvent[]>();
    vi.mocked(api.searchEvents).mockReturnValue(pending.promise);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');

    await user.click(screen.getByRole('button', { name: 'Sports' }));
    expect(await screen.findByText('Updating results…')).toBeInTheDocument();
    expect(screen.getByText('Monsoon Jazz Evening')).toBeInTheDocument();
    expect(screen.queryByTestId('result-count')).not.toBeInTheDocument();

    await act(async () => pending.resolve([derby]));
    expect(await screen.findByText('1 event matches')).toBeInTheDocument();
    expect(screen.queryByText('Updating results…')).not.toBeInTheDocument();
    expect(screen.queryByText('Monsoon Jazz Evening')).not.toBeInTheDocument();
  });
});

describe('filters on phones (TB-22)', () => {
  it('dates and prices fold under one button that keeps their values and counts them', async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchEvents).mockResolvedValue([jazz]);
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');

    const toggle = screen.getByRole('button', { name: /Dates and prices/ });
    const panel = document.getElementById('more-filters')!;
    expect(toggle).toHaveAttribute('aria-controls', 'more-filters');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).toHaveClass('hidden', 'sm:grid'); // folded on phones, always shown from 640px

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveClass('grid');
    await user.type(screen.getByLabelText('Max price (₹)'), '900');
    await user.click(toggle);
    expect(panel).toHaveClass('hidden');
    expect(screen.getByLabelText('Max price (₹)')).toHaveValue(900); // still there, still applied
    expect(toggle).toHaveTextContent('(1 set)');
  });

  it('opens by itself when a folded filter has an error', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');
    await user.click(screen.getByRole('button', { name: /Dates and prices/ }));
    await user.type(screen.getByLabelText('Min price (₹)'), '-1');
    await user.click(screen.getByRole('button', { name: /Dates and prices/ }));
    expect(document.getElementById('more-filters')).toHaveClass('grid');
    expect(screen.getByRole('button', { name: /Dates and prices/ })).toHaveAttribute('aria-expanded', 'true');
  });
});
