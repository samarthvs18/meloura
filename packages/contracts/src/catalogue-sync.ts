import { z } from 'zod';

export const catalogueRevision = z.strictObject({
  products: z.uuid(),
  merchandising: z.uuid(),
  images: z.uuid(),
  availability: z.uuid(),
});
export type CatalogueRevision = z.output<typeof catalogueRevision>;
export type CatalogueDomain = keyof CatalogueRevision;
export const catalogueRevisionTag = /^"[a-f0-9-]{36}(?:\.[a-f0-9-]{36}){3}"$/;
export const catalogueDomains = [
  'products',
  'merchandising',
  'images',
  'availability',
] as const satisfies readonly CatalogueDomain[];
export function revisionTag(revision: CatalogueRevision) {
  return (
    '"' + catalogueDomains.map((domain) => revision[domain]).join('.') + '"'
  );
}
