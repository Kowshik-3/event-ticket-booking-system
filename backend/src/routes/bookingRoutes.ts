import { Router } from 'express';
import type { BookingService } from '../services/bookingService';
import { currentUser } from '../http/auth';
import { presentBooking } from '../http/presenters';
import { parseId } from '../http/validation';

/** `/api/bookings` — mounted behind `requireAuth`. */
export function bookingRoutes(bookings: BookingService): Router {
  const router = Router();

  router.get('/me', (req, res) => {
    res.json(bookings.listForUser(currentUser(req).id).map(presentBooking));
  });

  router.post('/:id/cancel', (req, res) => {
    const booking = bookings.cancel(currentUser(req).id, parseId(req.params.id));
    res.json(presentBooking(booking));
  });

  return router;
}
