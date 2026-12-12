import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { Mock } from 'vitest';
import { ApiError } from '../api/client';
import { MemoryRouter } from 'react-router';
import type { Booking, TicketEvent, User } from '../api/types';
import { AuthProvider } from '../auth/AuthContext';
import { session } from '../auth/session';
import { ToastProvider } from '../components/Toast';

export const customer: User = { id: 2, name: 'Asha Rao', email: 'asha@example.com', role: 'user' };
export const admin: User = { id: 1, name: 'Box Office', email: 'admin@example.com', role: 'admin' };

const DAY = 24 * 60 * 60 * 1000;
export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString();

let nextId = 100;

/** Every event made with makeEvent, by id (the latest wins): what the server "has". */
const serverEvents = new Map<number, TicketEvent>();

export function makeEvent(overrides: Partial<TicketEvent> = {}): TicketEvent {
  const id = overrides.id ?? nextId++;
  const event: TicketEvent = {
    id,
    code: `EVT-${id}`,
    name: 'Monsoon Jazz Evening',
    venue: 'Harbour Hall, Mumbai',
    category: 'concert',
    description: 'A quartet playing standards.',
    startsAt: daysFromNow(6),
    price: 850,
    seatsAvailable: 140,
    createdAt: daysFromNow(-10),
    updatedAt: daysFromNow(-10),
    ...overrides,
  };
  serverEvents.set(id, event);
  return event;
}

/**
 * Default answers for the booking dialog's refresh: api.getEvent returns the event as
 * made with makeEvent (404 for unknown ids) and api.myBookings an empty list. Tests
 * override either with mockResolvedValue… to simulate changes on the server.
 */
export function serveLatestEvents(api: { getEvent?: unknown; myBookings?: unknown }) {
  (api.getEvent as Mock | undefined)?.mockImplementation(async (id: number) => {
    const event = serverEvents.get(id);
    if (!event) throw new ApiError(404, `Event ${id} does not exist`);
    return event;
  });
  (api.myBookings as Mock | undefined)?.mockResolvedValue([]);
}

export function makeBooking(
  overrides: Partial<Omit<Booking, 'event'>> & { event?: Partial<Booking['event']> } = {},
): Booking {
  const id = overrides.id ?? nextId++;
  const { event, ...rest } = overrides;
  return {
    id,
    userId: customer.id,
    eventId: 7,
    tickets: 2,
    unitPrice: 350,
    totalPrice: 700,
    status: 'confirmed',
    bookedAt: daysFromNow(-1),
    cancelledAt: null,
    ...rest,
    event: {
      id: 7,
      code: 'DERBY-25',
      name: 'Kolkata Derby',
      venue: 'Salt Lake Stadium, Kolkata',
      category: 'sports',
      startsAt: daysFromNow(18),
      ...event,
    },
  };
}

/** Renders inside router, auth and toast providers, optionally logged in as `user`. */
export function renderWithProviders(ui: ReactElement, { route = '/', user }: { route?: string; user?: User } = {}) {
  if (user) session.set({ user });
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <ToastProvider>{ui}</ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

/** A promise you resolve or reject from the test, to control response order. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
