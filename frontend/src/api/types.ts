/** Shapes returned by the Ticketbooth API. */

export const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'comedy', 'workshop'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface User {
  id: number;
  name: string;
  email: string;
  role: 'user' | 'admin';
}

/** Login and registration also set the session cookies; the body's token is for API clients and is ignored here. */
export interface AuthResponse {
  user: User;
  csrfToken: string;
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
}
