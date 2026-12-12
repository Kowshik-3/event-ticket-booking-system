import { paiseToRupees } from '../domain/money';
import type { BookingWithEvent, Event, User } from '../domain/types';

/** Only these four fields of a user ever leave the server. */
export const presentUser = (user: User) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});

export const presentEvent = (event: Event) => ({
  id: event.id,
  code: event.code,
  name: event.name,
  venue: event.venue,
  category: event.category,
  description: event.description,
  startsAt: event.startsAt,
  price: paiseToRupees(event.priceCents),
  seatsAvailable: event.seatsAvailable,
  createdAt: event.createdAt,
  updatedAt: event.updatedAt,
});

export const presentBooking = (booking: BookingWithEvent) => ({
  id: booking.id,
  userId: booking.userId,
  eventId: booking.eventId,
  tickets: booking.tickets,
  unitPrice: paiseToRupees(booking.unitPriceCents),
  totalPrice: paiseToRupees(booking.totalPriceCents),
  status: booking.status,
  bookedAt: booking.bookedAt,
  cancelledAt: booking.cancelledAt,
  event: booking.event,
});
