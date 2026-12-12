import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE } from '../api/client';
import { api } from '../api/endpoints';
import { customer, makeEvent, renderWithProviders, serveLatestEvents } from '../test/utils';
import { EMPTY_FILTERS, EventsPage, validateFilters } from './EventsPage';

vi.mock('../api/endpoints', () => ({
  api: { listEvents: vi.fn(), searchEvents: vi.fn(), bookEvent: vi.fn(), getEvent: vi.fn(), myBookings: vi.fn() },
}));

/** TB-08: invalid filters get field errors and are never sent; failures keep results. */
const jazz = makeEvent({ id: 1, name: 'Monsoon Jazz Evening' });
const derby = makeEvent({ id: 2, name: 'Kolkata Derby', price: 350 });

beforeEach(() => {
  serveLatestEvents(api);
  vi.mocked(api.listEvents).mockResolvedValue([jazz, derby]);
  vi.mocked(api.searchEvents).mockResolvedValue([derby]);
});

describe('validateFilters', () => {
  it('accepts empty and valid filters', () => {
    expect(validateFilters(EMPTY_FILTERS)).toEqual({});
    expect(validateFilters({ ...EMPTY_FILTERS, minPrice: '100', maxPrice: '100', from: '2031-01-01', to: '2031-01-01' })).toEqual({});
  });

  it('reports every problem together', () => {
    expect(validateFilters({ ...EMPTY_FILTERS, minPrice: '-5', maxPrice: 'abc', from: '2031-02-01', to: '2031-01-01' })).toEqual({
      minPrice: "Price can't be negative.",
      maxPrice: 'Enter a number.',
      to: "The end date can't be before the start date.",
    });
    expect(validateFilters({ ...EMPTY_FILTERS, minPrice: '500', maxPrice: '100' })).toEqual({ maxPrice: "Max price can't be less than min price." });
    expect(validateFilters({ ...EMPTY_FILTERS, maxPrice: '2000000' })).toEqual({ maxPrice: 'Enter at most ₹10,00,000.' });
  });
});

describe('Events page filters', () => {
  it('min above max: field error, no request, results kept; fixing it searches', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');

    await user.type(screen.getByLabelText('Min price (₹)'), '500');
    await user.type(screen.getByLabelText('Max price (₹)'), '100');
    expect(await screen.findByText("Max price can't be less than min price.")).toBeInTheDocument();
    expect(screen.getByLabelText('Max price (₹)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Fix the highlighted filters to update the results.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 500));
    expect(api.searchEvents).not.toHaveBeenCalledWith(expect.objectContaining({ minPrice: '500', maxPrice: '100' }));
    expect(screen.getByText('Monsoon Jazz Evening')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Max price (₹)'));
    await user.type(screen.getByLabelText('Max price (₹)'), '900');
    await waitFor(() => expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ minPrice: '500', maxPrice: '900' })));
    expect(screen.queryByText("Max price can't be less than min price.")).not.toBeInTheDocument();
  });

  it('end date before start date: error, not sent', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');
    await user.type(screen.getByLabelText('From'), '2031-02-10');
    await user.type(screen.getByLabelText('To'), '2031-02-01');
    expect(await screen.findByText("The end date can't be before the start date.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 500));
    expect(vi.mocked(api.searchEvents).mock.calls.some(([p]) => p.to !== undefined)).toBe(false);
  });

  it('a negative price is refused before sending', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');
    await user.type(screen.getByLabelText('Min price (₹)'), '-1');
    expect(await screen.findByText("Price can't be negative.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 500));
    expect(api.searchEvents).not.toHaveBeenCalled();
  });

  it('a failed filter request keeps the earlier results with Try again', async () => {
    const user = userEvent.setup();
    vi.mocked(api.searchEvents).mockRejectedValue(new ApiError(0, NETWORK_ERROR_MESSAGE));
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');
    await user.type(screen.getByLabelText('Search events'), 'derby');
    expect(await screen.findByRole('alert', {}, { timeout: 2000 })).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.getByText('Monsoon Jazz Evening')).toBeInTheDocument();
    expect(screen.getByText('Showing the results from before this search.')).toBeInTheDocument();
  });

  it('Clear filters restores the complete list (and clears field errors)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EventsPage />, { user: customer });
    await screen.findByText('2 events coming up');
    await user.type(screen.getByLabelText('Search events'), 'derby');
    expect(await screen.findByText('1 event matches', {}, { timeout: 2000 })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Min price (₹)'), '-3');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('2 events coming up', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByText("Price can't be negative.")).not.toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(2);
  });
});
