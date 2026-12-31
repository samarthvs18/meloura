export type ErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'unauthorized'
  | 'forbidden'
  | 'unique'
  | 'foreign_key'
  | 'check'
  | 'conflict'
  | 'unavailable'
  | 'network'
  | 'internal';
const codes: Record<string, ErrorCode> = {
  '23505': 'unique',
  '23503': 'foreign_key',
  '23514': 'check',
  '23502': 'invalid_input',
  '22P02': 'invalid_input',
  '22023': 'invalid_input',
  P0002: 'not_found',
  '22003': 'invalid_input',
  '42501': 'forbidden',
  '40001': 'conflict',
  '40P01': 'conflict',
  PGRST301: 'unauthorized',
  PGRST302: 'unauthorized',
  PGRST000: 'unavailable',
  PGRST001: 'unavailable',
  PGRST002: 'unavailable',
  PGRST202: 'unavailable',
};
export class RepositoryError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly upstreamCode?: string,
  ) {
    super(code);
    this.name = 'RepositoryError';
  }
}
export function input<T>(
  schema: {
    safeParse(value: unknown): { success: true; data: T } | { success: false };
  },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new RepositoryError('invalid_input');
  return result.data;
}
export function queryResult<T>(result: {
  data: T | null;
  status: number;
  error: { code?: string } | null;
}): T | null {
  if (!result.error) return result.data;
  const code = result.error.code;
  throw new RepositoryError(
    (code && codes[code]) ||
      (result.status === 0
        ? 'network'
        : result.status === 401
          ? 'unauthorized'
          : result.status === 403
            ? 'forbidden'
            : result.status >= 500
              ? 'unavailable'
              : 'internal'),
    code || undefined,
  );
}
export function required<T>(value: T | null): T {
  if (value === null) throw new RepositoryError('not_found');
  return value;
}
export function safePaise(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RepositoryError('internal');
  return value;
}
