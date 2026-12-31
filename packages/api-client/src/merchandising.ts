import {
  merchGroup,
  merchPage,
  merchProductPage,
  catalogueWritten,
  merchCollectionCreate,
  merchCollectionUpdate,
  categoryCreate,
  categoryUpdate,
  merchMembership,
  merchBatch,
  merchUnlink,
  type CatalogueInput,
  type CatalogueOutput,
  type merchQuery,
} from '@meloura/contracts';
import type { apiClient } from './index';

type Kind = 'categories' | 'collections';
type Query = Partial<CatalogueOutput<typeof merchQuery>>;
export function merchandisingClient(client: ReturnType<typeof apiClient>) {
  const base = (kind: Kind) => '/v1/admin/merchandising/' + kind;
  const group = (kind: Kind, id: string) =>
    base(kind) + '/' + encodeURIComponent(id);
  const member = (kind: Kind, id: string, productId: string) =>
    group(kind, id) + '/members/' + encodeURIComponent(productId);
  function query(path: string, values: Query) {
    const result = new URLSearchParams();
    for (const [key, value] of Object.entries(values))
      if (value !== undefined) result.set(key, String(value));
    return path + '?' + result;
  }
  function write(method: string, path: string, data: unknown) {
    return client.request(path, catalogueWritten, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }
  return {
    groups: (kind: Kind, values: Query, signal?: AbortSignal) =>
      client.request(query(base(kind), values), merchPage, { signal }),
    group: (kind: Kind, id: string, signal?: AbortSignal) =>
      client.request(group(kind, id), merchGroup, { signal }),
    members: (kind: Kind, id: string, values: Query, signal?: AbortSignal) =>
      client.request(
        query(group(kind, id) + '/members', values),
        merchProductPage,
        { signal },
      ),
    create: (kind: Kind, data: CatalogueInput<typeof merchCollectionCreate>) =>
      write(
        'POST',
        base(kind),
        (kind === 'categories' ? categoryCreate : merchCollectionCreate).parse(
          data,
        ),
      ),
    update: (
      kind: Kind,
      id: string,
      data: CatalogueInput<typeof merchCollectionUpdate>,
    ) =>
      write(
        'PATCH',
        group(kind, id),
        (kind === 'categories' ? categoryUpdate : merchCollectionUpdate).parse(
          data,
        ),
      ),
    archive: (kind: Kind, id: string, updatedAt: string) =>
      write(
        'POST',
        group(kind, id) + '/archive',
        merchUnlink.parse({ updatedAt }),
      ),
    add: (kind: Kind, id: string, productIds: string[], updatedAt: string) =>
      write(
        'POST',
        group(kind, id) + '/members',
        merchBatch.parse({ updatedAt, productIds }),
      ),
    assign: (
      kind: Kind,
      id: string,
      productId: string,
      updatedAt: string,
      position: number,
    ) =>
      write(
        'PUT',
        member(kind, id, productId),
        merchMembership.parse({ updatedAt, position }),
      ),
    remove: (kind: Kind, id: string, productId: string, updatedAt: string) =>
      write(
        'POST',
        member(kind, id, productId) + '/remove',
        merchUnlink.parse({ updatedAt }),
      ),
  };
}
