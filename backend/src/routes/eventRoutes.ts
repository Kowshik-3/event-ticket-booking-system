import { Router } from 'express';
import type { BookingService } from '../services/bookingService';
import type { EventService } from '../services/eventService';
import { currentUser, requireAdmin } from '../http/auth';
import { presentBooking, presentEvent } from '../http/presenters';
import { parseId, parseWith } from '../http/validation';
import { addSeatsSchema, bookSchema, createEventSchema, searchQuerySchema, updateEventSchema } from './schemas';

/** `/api/events` — mounted behind `requireAuth`. */
export function eventRoutes(events: EventService, bookings: BookingService): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json(events.listUpcoming().map(presentEvent));
  });

  // Must come before "/:id" so "search" is not read as an id.
  router.get('/search', (req, res) => {
    const filters = parseWith(searchQuerySchema, req.query);
    res.json(events.search(filters).map(presentEvent));
  });

  router.get('/:id', (req, res) => {
    res.json(presentEvent(events.get(parseId(req.params.id))));
  });

  router.post('/', requireAdmin, (req, res) => {
    const input = parseWith(createEventSchema, req.body ?? {});
    res.status(201).json(presentEvent(events.create(input)));
  });

  router.put('/:id', requireAdmin, (req, res) => {
    const id = parseId(req.params.id);
    const patch = parseWith(updateEventSchema, req.body ?? {});
    res.json(presentEvent(events.update(id, patch)));
  });

  router.get('/:id/booking-summary', requireAdmin, (req, res) => {
    res.json(events.bookingSummary(parseId(req.params.id)));
  });

  router.delete('/:id', requireAdmin, (req, res) => {
    events.delete(parseId(req.params.id));
    res.status(204).end();
  });

  router.post('/:id/book', (req, res) => {
    const eventId = parseId(req.params.id);
    const { tickets } = parseWith(bookSchema, req.body ?? {});
    const booking = bookings.book(currentUser(req).id, eventId, tickets);
    res.status(201).json(presentBooking(booking));
  });

  router.post('/:id/add-seats', requireAdmin, (req, res) => {
    const id = parseId(req.params.id);
    const { seats } = parseWith(addSeatsSchema, req.body ?? {});
    res.json(presentEvent(events.addSeats(id, seats)));
  });

  return router;
}
