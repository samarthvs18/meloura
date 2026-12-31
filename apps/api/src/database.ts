import { publicClient, type DataClient } from '@meloura/database/public';
import type { Bindings } from './env';
export const boundedFetch: typeof fetch = (input, init) => {
  const deadline = AbortSignal.timeout(4000);
  return fetch(input, {
    ...init,
    signal: init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline,
  });
};
export function requestClient(
  env: Bindings,
  token?: string,
  transport = boundedFetch,
): DataClient {
  return publicClient(
    { url: env.SUPABASE_URL, key: env.SUPABASE_PUBLISHABLE_KEY },
    {
      global: { fetch: transport },
      ...(token ? { accessToken: async () => token } : {}),
    },
  );
}
export function dependencyError(status?: number) {
  return status === 401 || status === 403
    ? 'unauthorized'
    : status === undefined || status === 0 || status >= 500
      ? 'unavailable'
      : 'dependency_error';
}
