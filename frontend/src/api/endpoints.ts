import { apiRequest } from './client';
import type {
  AuthResponse,
  Booking,
  BookResult,
  CurrentSession,
  BookingSummary,
  EventDetailsInput,
  EventInput,
  SearchParams,
  TicketEvent,
  EventList,
  Paging,
} from './types';

/** One function per API endpoint. */
export const api = {
  register: (body: { name: string; email: string; password: string }) =>
    apiRequest<AuthResponse>('POST', '/auth/register', body),

  login: (body: { email: string; password: string }) => apiRequest<AuthResponse>('POST', '/auth/login', body),

  /** Who the session cookie belongs to; 401 when it's missing, expired or logged out. */
  me: () => apiRequest<CurrentSession>('GET', '/auth/me'),

  /** Revokes the session on the server and clears its cookies. */
  logout: () => apiRequest<void>('POST', '/auth/logout'),

  /** Upcoming events: all of them, or one page with `paging` (TB-27). */
  listEvents: (paging?: Paging) =>
    apiRequest<EventList>('GET', paging ? `/events?page=${paging.page}&pageSize=${paging.pageSize}` : '/events'),

  searchEvents: (params: SearchParams) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') query.set(key, value);
    }
    return apiRequest<EventList>('GET', `/events/search?${query.toString()}`);
  },

  getEvent: (id: number) => apiRequest<TicketEvent>('GET', `/events/${id}`),

  createEvent: (body: EventInput) => apiRequest<TicketEvent>('POST', '/events', body),

  updateEvent: (id: number, body: EventDetailsInput) => apiRequest<TicketEvent>('PUT', `/events/${id}`, body),

  deleteEvent: (id: number) => apiRequest<void>('DELETE', `/events/${id}`),

  bookingSummary: (id: number) => apiRequest<BookingSummary>('GET', `/events/${id}/booking-summary`),
  /** Admin: booking summaries for several events (at most 100 ids). */
  bookingSummaries: (ids: number[]) =>
    apiRequest<Record<number, BookingSummary>>('GET', `/events/booking-summaries?ids=${ids.join(',')}`),

  /**
   * `requestKey` identifies one booking attempt: sending it again (a retry after a lost
   * answer) returns the booking already made instead of booking twice.
   */
  bookEvent: async (id: number, tickets: number, requestKey?: string): Promise<BookResult> => {
    let replayed = false;
    const booking = await apiRequest<Booking>('POST', `/events/${id}/book`, { tickets }, {
      headers: requestKey ? { 'Idempotency-Key': requestKey } : {},
      // 200 + Idempotent-Replayed: an earlier attempt with this key had already booked.
      onResponse: (response) => {
        replayed = response.headers.get('Idempotent-Replayed') === 'true';
      },
    });
    return { booking, replayed };
  },

  addSeats: (id: number, seats: number) => apiRequest<TicketEvent>('POST', `/events/${id}/add-seats`, { seats }),

  myBookings: () => apiRequest<Booking[]>('GET', '/bookings/me'),

  cancelBooking: (id: number) => apiRequest<Booking>('POST', `/bookings/${id}/cancel`),
};
