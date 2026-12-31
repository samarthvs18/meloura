import { cartCommand, guestCart, type CartCommand } from '@meloura/contracts';
import type { apiClient } from './index';

export function cartClient(client: ReturnType<typeof apiClient>) {
  return {
    read: (signal?: AbortSignal) =>
      client.request('/v1/cart', guestCart, { signal, cache: 'no-store' }),
    write: (command: CartCommand, signal?: AbortSignal) =>
      client.request('/v1/cart/commands', guestCart, {
        signal,
        cache: 'no-store',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cartCommand.parse(command)),
      }),
    validate: (signal?: AbortSignal) =>
      client.request('/v1/cart/validate', guestCart, {
        signal,
        method: 'POST',
        cache: 'no-store',
      }),
  };
}
