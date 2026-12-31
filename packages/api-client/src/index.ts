import { healthResponse } from '@meloura/contracts';
type Decoder<T> = {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
};
export class ApiError extends Error {
  constructor(
    readonly code: 'http' | 'transport' | 'invalid_response',
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}
export function apiClient(
  origin: string,
  options: {
    transport?: typeof fetch;
    token?: () => string | Promise<string | undefined> | undefined;
    timeoutMs?: number;
    onConfirmedWrite?: () => void;
  } = {},
) {
  const base = new URL(origin);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password
  )
    throw new Error('Expected HTTP(S) API origin');
  return {
    async request<T>(
      path: string,
      schema: Decoder<T>,
      init: RequestInit = {},
    ): Promise<T> {
      const url = new URL(path, base);
      if (url.origin !== base.origin || !path.startsWith('/v1/'))
        throw new Error('Invalid API route');
      const headers = new Headers(init.headers);
      headers.set('Accept', 'application/json');
      const token = await options.token?.();
      if (token) headers.set('Authorization', 'Bearer ' + token);
      const timeout = AbortSignal.timeout(options.timeoutMs ?? 8000);
      let response: Response;
      try {
        response = await (options.transport ?? fetch)(url, {
          ...init,
          headers,
          signal: init.signal
            ? AbortSignal.any([init.signal, timeout])
            : timeout,
        });
      } catch {
        throw new ApiError('transport');
      }
      const correlation = response.headers.get('x-request-id');
      const requestId =
        correlation && /^[a-zA-Z0-9_-]{1,128}$/.test(correlation)
          ? correlation
          : undefined;
      if (response.ok && /^(POST|PATCH|PUT|DELETE)$/i.test(init.method ?? '')) {
        try {
          options.onConfirmedWrite?.();
        } catch {
          /* Hints never change the write result. */
        }
      }
      if (!response.ok) throw new ApiError('http', response.status, requestId);
      try {
        const parsed = schema.safeParse(await response.json());
        if (parsed.success) return parsed.data;
      } catch {
        /* Normalize invalid response bodies. */
      }
      throw new ApiError('invalid_response', response.status, requestId);
    },
  };
}
export async function getHealth(
  origin: string,
  transport: typeof fetch = fetch,
) {
  return apiClient(origin, { transport }).request('/v1/health', healthResponse);
}

export { catalogueClient } from './catalogue';

export * from './merchandising';

export * from './lifecycle';

export * from './catalogue-observer';

export * from './cart';
export * from './checkout';

export * from './order';

export * from './reservation-processor';
