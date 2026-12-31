import {
  checkoutCommand,
  checkoutSnapshot,
  type CheckoutCommand,
} from '@meloura/contracts';
import type { apiClient } from './index';

export function checkoutClient(client: ReturnType<typeof apiClient>) {
  return {
    read: (signal?: AbortSignal) =>
      client.request('/v1/cart/checkout', checkoutSnapshot, {
        signal,
        cache: 'no-store',
      }),
    write: (command: CheckoutCommand, signal?: AbortSignal) =>
      client.request('/v1/cart/checkout', checkoutSnapshot, {
        signal,
        cache: 'no-store',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checkoutCommand.parse(command)),
      }),
  };
}
