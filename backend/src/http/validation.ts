import type { ZodType, ZodTypeDef } from 'zod';
import { badRequest, validationError } from './errors';

/** Parses `input` with `schema` or throws a 400 listing every invalid field. */
export function parseWith<Output>(schema: ZodType<Output, ZodTypeDef, unknown>, input: unknown): Output {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const details = result.error.issues.map((issue) => ({
    field: issue.path.length ? issue.path.join('.') : 'body',
    message: issue.message,
  }));
  throw validationError(details);
}

/** Route ids must be positive whole numbers: `/api/events/abc` is a 400, not a 404. */
export function parseId(raw: string | undefined): number {
  if (!raw || !/^[1-9]\d{0,15}$/.test(raw)) {
    throw badRequest('id must be a positive whole number');
  }
  return Number(raw);
}
