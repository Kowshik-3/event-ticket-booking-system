/** Domain types shared by repositories, services and presenters. */

export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'comedy', 'workshop'] as const;
export type Category = (typeof CATEGORIES)[number];

export const BOOKING_STATUSES = ['confirmed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
}

export interface Event {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  /** ISO 8601, always UTC with a trailing Z, so string order equals time order. */
  startsAt: string;
  priceCents: number;
  seatsAvailable: number;
  createdAt: string;
  updatedAt: string;
}

/** Fields an admin may set when creating an event (price already converted to paise). */
export interface NewEvent {
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  startsAt: string;
  priceCents: number;
  seatsAvailable: number;
}

/** Details an admin may change. Seat counts are deliberately absent. */
export type EventDetailsPatch = Partial<Omit<NewEvent, 'seatsAvailable'>>;

export interface EventSearchFilters {
  q?: string;
  name?: string;
  venue?: string;
  category?: Category;
  from?: string;
  to?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  includePast?: boolean;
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
  unitPriceCents: number;
  totalPriceCents: number;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt: string | null;
}

export interface BookingWithEvent extends Booking {
  event: EventSummary;
}
