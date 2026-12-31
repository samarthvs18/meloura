import {
  localOrder,
  localOrderPage,
  localOrderCounts,
  orderCancel,
  orderCommand,
  type OrderCommand,
} from '@meloura/contracts';
import type { apiClient } from './index';

const json = (value: unknown): RequestInit => ({
  method: 'POST',
  cache: 'no-store',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(value),
});
export function orderClient(client: ReturnType<typeof apiClient>) {
  return {
    guest: {
      read: (id?: string, signal?: AbortSignal) =>
        client.request(
          '/v1/cart/order' + (id ? '/' + encodeURIComponent(id) : ''),
          localOrder.nullable(),
          { cache: 'no-store', signal },
        ),
      write: (command: OrderCommand, signal?: AbortSignal) =>
        client.request('/v1/cart/order', localOrder.nullable(), {
          ...json(orderCommand.parse(command)),
          signal,
        }),
    },
    staff: {
      summary: (signal?: AbortSignal) =>
        client.request('/v1/admin/orders/summary', localOrderCounts, {
          signal,
          cache: 'no-store',
        }),
      list: (query: URLSearchParams, signal?: AbortSignal) =>
        client.request('/v1/admin/orders?' + query, localOrderPage, {
          signal,
          cache: 'no-store',
        }),
      detail: (id: string, signal?: AbortSignal) =>
        client.request(
          '/v1/admin/orders/' + encodeURIComponent(id),
          localOrder,
          { signal, cache: 'no-store' },
        ),
      cancel: (command: {
        orderId: string;
        operationId: string;
        version: number;
      }) =>
        client.request(
          '/v1/admin/orders/' + encodeURIComponent(command.orderId) + '/cancel',
          localOrder,
          json(orderCancel.parse(command)),
        ),
    },
  };
}
