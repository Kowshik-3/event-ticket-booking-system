import { z } from 'zod';
import { hasAtMostTwoDecimals, rupeesToPaise } from '../domain/money';
import { MAX_TICKETS_PER_BOOKING } from '../domain/limits';
import { CATEGORIES } from '../domain/types';

/**
 * Request schemas. Each one validates and normalises input before it reaches a service.
 * Messages are written to read well after the field name: "tickets: must be at least 1".
 */

const requiredText = (max: number) =>
  z
    .string({ required_error: 'is required', invalid_type_error: 'must be text' })
    .trim()
    .min(1, 'is required')
    .max(max, `must be at most ${max} characters`);

const wholeNumber = (min: number, max: number) =>
  z
    .number({ required_error: 'is required', invalid_type_error: 'must be a number' })
    .int('must be a whole number')
    .min(min, `must be at least ${min}`)
    .max(max, `must be at most ${max.toLocaleString('en-US')}`);

// ---- Auth ------------------------------------------------------------------

export const registerSchema = z.object({
  name: requiredText(80),
  email: z
    .string({ required_error: 'is required', invalid_type_error: 'must be text' })
    .trim()
    .email('must be a valid email address')
    .max(254, 'must be at most 254 characters'),
  password: z
    .string({ required_error: 'is required', invalid_type_error: 'must be text' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export const loginSchema = z.object({
  email: z.string({ required_error: 'is required', invalid_type_error: 'must be text' }).trim().min(1, 'is required'),
  password: z.string({ required_error: 'is required', invalid_type_error: 'must be text' }).min(1, 'is required'),
});

// ---- Events ----------------------------------------------------------------

const codeSchema = z
  .string({ required_error: 'is required', invalid_type_error: 'must be text' })
  .trim()
  .min(2, 'must be 2-24 characters')
  .max(24, 'must be 2-24 characters')
  .regex(/^[A-Za-z0-9_-]+$/, 'may only contain letters, digits, "-" and "_"');

const categorySchema = z.enum(CATEGORIES, {
  errorMap: () => ({ message: `must be one of ${CATEGORIES.join(', ')}` }),
});

const startsAtSchema = z
  .string({ required_error: 'is required', invalid_type_error: 'must be text' })
  .datetime({ offset: true, message: 'must be an ISO 8601 date-time, e.g. 2030-05-01T19:30:00Z' })
  .transform((value) => new Date(value).toISOString());

const priceSchema = z
  .number({ required_error: 'is required', invalid_type_error: 'must be a number' })
  .min(0, 'must be at least 0')
  .max(1_000_000, 'must be at most 1,000,000')
  .refine(hasAtMostTwoDecimals, 'must have at most 2 decimal places')
  .transform(rupeesToPaise);

const descriptionSchema = z
  .string({ invalid_type_error: 'must be text' })
  .trim()
  .max(2000, 'must be at most 2000 characters');

export const createEventSchema = z
  .object({
    code: codeSchema,
    name: requiredText(120),
    venue: requiredText(120),
    category: categorySchema,
    description: descriptionSchema.default(''),
    startsAt: startsAtSchema,
    price: priceSchema,
    seatsAvailable: wholeNumber(0, 1_000_000),
  })
  .strict('contains a field that is not allowed')
  .transform(({ price, ...rest }) => ({ ...rest, priceCents: price }));

const UPDATABLE_FIELDS = ['code', 'name', 'venue', 'category', 'description', 'startsAt', 'price'];

export const updateEventSchema = z
  .object({
    code: codeSchema.optional(),
    name: requiredText(120).optional(),
    venue: requiredText(120).optional(),
    category: categorySchema.optional(),
    description: descriptionSchema.optional(),
    startsAt: startsAtSchema.optional(),
    price: priceSchema.optional(),
  })
  .passthrough()
  .superRefine((body, ctx) => {
    const keys = Object.keys(body);
    if (keys.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [], message: 'send at least one field to change' });
    }
    for (const key of keys) {
      if (key === 'seatsAvailable') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['seatsAvailable'],
          message: 'cannot change seatsAvailable here (seat counts change through add-seats and bookings)',
        });
      } else if (!UPDATABLE_FIELDS.includes(key)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'is not a field you can change' });
      }
    }
  })
  .transform((body) => ({
    code: body.code,
    name: body.name,
    venue: body.venue,
    category: body.category,
    description: body.description,
    startsAt: body.startsAt,
    priceCents: body.price,
  }));

export const bookSchema = z.object({
  tickets: z
    .number({ required_error: 'is required', invalid_type_error: 'must be a number' })
    .int('must be a whole number')
    .min(1, 'must be at least 1')
    .max(MAX_TICKETS_PER_BOOKING, `must be at most ${MAX_TICKETS_PER_BOOKING} per booking`),
});

/**
 * Optional paging for event lists (TB-27): ?page=2&pageSize=12. Give either to get a page
 * object back; give neither for the plain array (unchanged for existing clients).
 */
export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 12;
const pageNumber = (max: number, label: string) =>
  z
    .string({ invalid_type_error: 'must be given once' })
    .regex(/^\d{1,6}$/, `must be a whole number from 1 to ${label}`)
    .transform(Number)
    .refine((n) => n >= 1 && n <= max, `must be a whole number from 1 to ${label}`)
    .optional();
export const pagingSchema = z
  .object({ page: pageNumber(100_000, '100000'), pageSize: pageNumber(MAX_PAGE_SIZE, String(MAX_PAGE_SIZE)) })
  .transform(({ page, pageSize }) =>
    page === undefined && pageSize === undefined ? null : { page: page ?? 1, pageSize: pageSize ?? DEFAULT_PAGE_SIZE },
  );

/** ?ids=1,2,3 for the admin's booking summaries: 1-100 distinct positive ids. */
export const summaryIdsSchema = z.object({
  ids: z
    .string({ message: 'is required, e.g. ids=1,2,3' })
    .regex(/^\d{1,10}(,\d{1,10})*$/, 'must be comma-separated event ids, e.g. 1,2,3')
    .transform((value) => [...new Set(value.split(',').map(Number))])
    .refine((ids) => ids.length <= 100, 'must list at most 100 ids')
    .refine((ids) => ids.every((id) => id >= 1 && Number.isSafeInteger(id)), 'must be positive ids'),
});

export const addSeatsSchema = z.object({ seats: wholeNumber(1, 1_000_000) });

// ---- Search ----------------------------------------------------------------

const optionalText = z
  .string({ invalid_type_error: 'must be given once' })
  .trim()
  .max(120, 'must be at most 120 characters')
  .optional()
  .transform((value) => value || undefined);

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Accepts an ISO date or date-time. A bare date means the start (from) or end (to) of that UTC day. */
const dateParam = (edge: 'start' | 'end') =>
  z
    .string({ invalid_type_error: 'must be given once' })
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      const text = DATE_ONLY.test(value)
        ? `${value}T${edge === 'start' ? '00:00:00.000' : '23:59:59.999'}Z`
        : value;
      const time = Date.parse(text);
      if (Number.isNaN(time) || !/^\d{4}-\d{2}-\d{2}/.test(value)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'must be an ISO date (2030-05-01) or date-time' });
        return z.NEVER;
      }
      return new Date(time).toISOString();
    });

const priceParam = z
  .string({ invalid_type_error: 'must be given once' })
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value.trim() === '') return undefined;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'must be a number of at least 0' });
      return z.NEVER;
    }
    return rupeesToPaise(amount);
  });

export const searchQuerySchema = z
  .object({
    q: optionalText,
    name: optionalText,
    venue: optionalText,
    category: z
      .string({ invalid_type_error: 'must be given once' })
      .optional()
      .transform((value) => value || undefined)
      .pipe(categorySchema.optional()),
    from: dateParam('start'),
    to: dateParam('end'),
    minPrice: priceParam,
    maxPrice: priceParam,
    includePast: z
      .enum(['true', 'false'], { errorMap: () => ({ message: 'must be true or false' }) })
      .optional()
      .transform((value) => value === 'true'),
  })
  .superRefine((query, ctx) => {
    if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['minPrice'], message: 'cannot be greater than maxPrice' });
    }
    if (query.from && query.to && query.from > query.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'cannot be after "to"' });
    }
  })
  .transform(({ minPrice, maxPrice, ...rest }) => ({
    ...rest,
    minPriceCents: minPrice,
    maxPriceCents: maxPrice,
  }));
