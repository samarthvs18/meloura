import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, apiClient, observeCatalogue } from '@meloura/api-client';
import { catalogueRevision } from '@meloura/contracts';
import { adminBrowserClient } from './supabase';

const origin = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787';
const staffClient = apiClient(origin, {
  token: async () =>
    (await adminBrowserClient().auth.getSession()).data.session?.access_token,
});
type State = {
  revision: number;
  review: number;
  status: 'checking' | 'current' | 'delayed' | 'unsupported';
};
const empty: State = { revision: 0, review: 0, status: 'checking' };
let state = empty;
const listeners = new Set<() => void>();
let notifyWrite: (() => void) | undefined;
function set(next: State) {
  if (
    state.revision === next.revision &&
    state.review === next.review &&
    state.status === next.status
  )
    return;
  state = next;
  for (const listener of listeners) listener();
}
function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
export function useAdminCatalogueSync() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => empty,
  );
}
export function reviewCatalogue() {
  set({ ...state, review: state.revision });
}
export function confirmedCatalogueWrite() {
  notifyWrite?.();
}

export function useCatalogueObserver(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    set(empty);
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? undefined
        : new BroadcastChannel(
            'meloura-catalogue:' +
              import.meta.env.MODE +
              ':' +
              new URL(origin).origin +
              ':' +
              import.meta.env.VITE_SUPABASE_URL,
          );
    const observer = observeCatalogue({
      read: async (signal) => {
        try {
          return await staffClient.request(
            '/v1/admin/catalogue-revision',
            catalogueRevision,
            { signal, cache: 'no-store' },
          );
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        }
      },
      intervalMs: 6500,
      changed: () => set({ ...state, revision: state.revision + 1 }),
      status: (status) => set({ ...state, status }),
    });
    notifyWrite = () => {
      observer.wake();
      channel?.postMessage('refresh');
    };
    if (channel)
      channel.onmessage = (event) => {
        if (event.data === 'refresh') observer.wake();
      };
    return () => {
      notifyWrite = undefined;
      observer.stop();
      channel?.close();
      set(empty);
    };
  }, [enabled]);
}
