import { useId, useState } from 'react';
import type { TicketEvent } from '../api/types';
import { CATEGORY_STYLES } from '../lib/categories';
import { formatPrice, hasStarted, seatsNote } from '../lib/format';
import { CategoryTag, DateStub } from './ui';

/** Why an event can't be booked right now, or null if it can. */
export function bookingBlocker(event: TicketEvent, now: Date): 'Already started' | 'Sold out' | null {
  if (hasStarted(event.startsAt, now)) return 'Already started';
  if (event.seatsAvailable === 0) return 'Sold out';
  return null;
}

export function EventCard({
  event,
  now,
  onBook,
}: {
  event: TicketEvent;
  now: Date;
  onBook: (event: TicketEvent) => void;
}) {
  const blocker = bookingBlocker(event, now);
  const seats = seatsNote(event.seatsAvailable);
  const [expanded, setExpanded] = useState(false);
  const descriptionId = useId();
  const longDescription = isLongDescription(event.description);

  return (
    <article className="card flex overflow-hidden shadow-sm transition-shadow hover:shadow-md" aria-label={event.name}>
      <div className={`w-1.5 shrink-0 ${CATEGORY_STYLES[event.category].stripe}`} aria-hidden="true" />
      <DateStub startsAt={event.startsAt} muted={blocker === 'Already started'} />

      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryTag category={event.category} />
          <span className="font-mono text-[11px] tracking-wider text-muted">{event.code}</span>
        </div>

        <div>
          <h3 className="font-display text-lg leading-snug font-semibold">{event.name}</h3>
          <p className="text-sm text-muted">{event.venue}</p>
        </div>

        {/* TB-10: the full description is always available: short ones show whole, long
            ones open with "Show full description". Line breaks are kept. */}
        {event.description && (
          <div>
            <p
              id={descriptionId}
              className={`text-sm whitespace-pre-line text-ink/80 ${longDescription && !expanded ? 'line-clamp-3' : ''}`}
            >
              {event.description}
            </p>
            {longDescription && (
              <button
                type="button"
                className="btn-link mt-1 cursor-pointer text-xs"
                aria-expanded={expanded}
                aria-controls={descriptionId}
                aria-label={`${expanded ? 'Show less' : 'Show full description'} of ${event.name}`}
                onClick={() => setExpanded((open) => !open)}
              >
                {expanded ? 'Show less' : 'Show full description'}
              </button>
            )}
          </div>
        )}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-dashed border-line pt-3">
          <div>
            <p className="font-mono text-lg font-semibold">{formatPrice(event.price)}</p>
            <p className={`text-xs ${seats.low ? 'font-semibold text-accent' : 'text-muted'}`}>{seats.text}</p>
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={blocker !== null}
            onClick={() => onBook(event)}
            aria-label={blocker ? `${blocker}: ${event.name}` : `Book ${event.name}`}
          >
            {blocker ?? 'Book'}
          </button>
        </div>
      </div>
    </article>
  );
}

/** Long enough that three lines may cut it off (or has its own line breaks). */
export function isLongDescription(text: string): boolean {
  return text.length > 160 || text.split('\n').length > 3;
}

/** Grey pulsing placeholder shown while events load. */
export function EventCardSkeleton() {
  return (
    <div className="card flex h-48 animate-pulse overflow-hidden" data-testid="event-skeleton">
      <div className="w-1.5 bg-line" />
      <div className="w-24 border-r border-dashed border-line bg-paper/60" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="h-3 w-24 rounded bg-line" />
        <div className="h-5 w-3/4 rounded bg-line" />
        <div className="h-3 w-1/2 rounded bg-line" />
        <div className="mt-auto h-8 w-full rounded bg-line/70" />
      </div>
    </div>
  );
}
