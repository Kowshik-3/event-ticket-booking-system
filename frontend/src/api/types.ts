/** Shapes returned by the Ticketbooth API. */

export const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'comedy', 'workshop'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface User {
  id: number;
  name: string;
  email: string;
  role: 'user' | 'admin';
}

/** Login and registration set the session cookies; the token itself never reaches page scripts. */
export interface AuthResponse {
  user: User;
  csrfToken: string;
}

/** A booking request's result. `replayed`: an earlier attempt had already made this booking, and no new one was made. */
export interface BookResult {
  booking: Booking;
  replayed: boolean;
}

export interface CurrentSession {
  user: User;
  csrfToken: string;
}

export interface TicketEvent {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  startsAt: string;
  price: number;
  seatsAvailable: number;
  createdAt: string;
  updatedAt: string;
}

export interface EventSummary {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
}

export interface Booking {
  id: number;
  userId: number;
  eventId: number;
  tickets: number;
  unitPrice: number;
  totalPrice: number;
  status: 'confirmed' | 'cancelled';
  bookedAt: string;
  cancelledAt: string | null;
  event: EventSummary;
}

/** How many bookings reference an event (admin only). Cancelled bookings still count. */
export interface BookingSummary {
  total: number;
  confirmed: number;
  cancelled: number;
  confirmedTickets: number;
}

/** Body for creating an event. */
export interface EventInput {
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  startsAt: string;
  price: number;
  seatsAvailable: number;
}

/** Body for updating an event: details only, never seats. */
export type EventDetailsInput = Partial<Omit<EventInput, 'seatsAvailable'>>;

export interface SearchParams {
  q?: string;
  name?: string;
  venue?: string;
  category?: string;
  from?: string;
  to?: string;
  minPrice?: string;
  maxPrice?: string;
  includePast?: 'true' | 'false';
  /** Paging (TB-27): with either, the API answers with a Page instead of an array. */
  page?: string;
  pageSize?: string;
}

export interface Paging {
  page: number;
  pageSize: number;
}

/** One page of results. `totalPages` is 0 when nothing matches; past the end `items` is empty. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Event lists come back as a Page when paging was asked for (an array from an older server). */
export type EventList = TicketEvent[] | Page<TicketEvent>;
