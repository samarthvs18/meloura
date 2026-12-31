import { processorHealth } from '@meloura/contracts';
import type { apiClient } from './index';

export function reservationProcessorClient(
  client: ReturnType<typeof apiClient>,
) {
  return (signal?: AbortSignal) =>
    client.request('/v1/admin/reservation-processor', processorHealth, {
      signal,
      cache: 'no-store',
    });
}
