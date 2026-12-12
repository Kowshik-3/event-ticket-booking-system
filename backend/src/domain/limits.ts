/**
 * Ticket limits, enforced by the API (the UI shows the same numbers, but never decides).
 *
 * - Per booking: one request can book at most MAX_TICKETS_PER_BOOKING tickets.
 * - Per customer and event: a customer's confirmed tickets for one event can't exceed
 *   MAX_TICKETS_PER_CUSTOMER_PER_EVENT, so splitting into several bookings doesn't get
 *   round it. Cancelled bookings don't count, so cancelling frees up the allowance.
 */
export const MAX_TICKETS_PER_BOOKING = 10;
export const MAX_TICKETS_PER_CUSTOMER_PER_EVENT = 10;
