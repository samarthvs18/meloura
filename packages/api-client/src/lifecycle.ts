import {
  lifecycleBulkInput,
  lifecycleBulkResult,
  lifecycleHistory,
  lifecycleInput,
  lifecycleKind,
  lifecycleReadiness,
  lifecycleSaved,
  variantLifecycle,
} from '@meloura/contracts';
import type { apiClient } from './index';
type Kind = ReturnType<typeof lifecycleKind.parse>;
export function lifecycleClient(http: ReturnType<typeof apiClient>) {
  const root = '/v1/admin/lifecycle/';
  const path = (kind: Kind, id: string) =>
    root + kind + '/' + encodeURIComponent(id);
  function request(body: unknown) {
    return {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    };
  }
  return {
    readiness: (
      kind: Exclude<Kind, 'variants'>,
      id: string,
      signal?: AbortSignal,
    ) => http.request(path(kind, id), lifecycleReadiness, { signal }),
    variant: (id: string, signal?: AbortSignal) =>
      http.request(path('variants', id), variantLifecycle, { signal }),
    history: (kind: Kind, id: string, signal?: AbortSignal) =>
      http.request(path(kind, id) + '/history', lifecycleHistory, { signal }),
    update: (
      kind: Kind,
      id: string,
      body: ReturnType<typeof lifecycleInput.parse>,
    ) =>
      http.request(
        path(kind, id),
        lifecycleSaved,
        request(lifecycleInput.parse(body)),
      ),
    bulk: (body: ReturnType<typeof lifecycleBulkInput.parse>) =>
      http.request(
        root + 'bulk',
        lifecycleBulkResult,
        request(lifecycleBulkInput.parse(body)),
      ),
  };
}
