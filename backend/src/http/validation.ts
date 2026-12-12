import type { ZodType, ZodTypeDef } from 'zod';
import { badRequest, validationError } from './errors';

type Schema<Output> = ZodType<Output, ZodTypeDef, unknown>;

const issuesOf = (issues: { path: (string | number)[]; message: string }[]) =>
  issues.map((issue) => ({ field: issue.path.length ? issue.path.join('.') : 'body', message: issue.message }));

/** Parses `input` with `schema` or throws a 400 listing every invalid field. */
export function parseWith<Output>(schema: Schema<Output>, input: unknown): Output {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw validationError(issuesOf(result.error.issues));
}

/** Like parseWith for several schemas at once: one 400 lists the problems from all of them. */
export function parseWithAll<A, B>(first: [Schema<A>, unknown], second: [Schema<B>, unknown]): [A, B] {
  const a = first[0].safeParse(first[1]);
  const b = second[0].safeParse(second[1]);
  if (a.success && b.success) return [a.data, b.data];
  throw validationError([...(a.success ? [] : issuesOf(a.error.issues)), ...(b.success ? [] : issuesOf(b.error.issues))]);
}

/** Route ids must be positive whole numbers: `/api/events/abc` is a 400, not a 404. */
export function parseId(raw: string | undefined): number {
  if (!raw || !/^[1-9]\d{0,15}$/.test(raw)) {
    throw badRequest('id must be a positive whole number');
  }
  return Number(raw);
}
