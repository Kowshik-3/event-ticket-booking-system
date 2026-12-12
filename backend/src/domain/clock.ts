/**
 * Source of "now" for every business rule. Injected so tests can move time forward
 * (e.g. to check that an event that has started can no longer be booked).
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};
