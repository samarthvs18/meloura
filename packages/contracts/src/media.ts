import { z } from 'zod';
export const mediaId = z.uuid();
export const mediaActions = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('primary'), imageId: mediaId }),
  z.strictObject({ operation: z.literal('archive'), imageId: mediaId }),
  z.strictObject({ operation: z.literal('publish'), imageId: mediaId }),
  z.strictObject({ operation: z.literal('unpublish'), imageId: mediaId }),
  z.strictObject({
    operation: z.literal('alt'),
    imageId: mediaId,
    alt: z.string().trim().max(500).nullable(),
  }),
  z.strictObject({
    operation: z.literal('order'),
    ids: z.array(mediaId).max(10),
  }),
]);
export const mediaRevision = z
  .array(z.tuple([mediaId, z.iso.datetime({ offset: true })]))
  .max(10);
export const mediaProducts = z.array(
  z.object({ id: mediaId, name: z.string(), status: z.string() }),
);
export const mediaGallery = z.array(
  z.object({
    id: mediaId,
    media_asset_id: mediaId.nullable(),
    alt_text: z.string().nullable(),
    width: z.number().nullable(),
    height: z.number().nullable(),
    sort_order: z.number().optional(),
    updated_at: z.iso.datetime({ offset: true }).optional(),
    media_assets: z
      .object({ bytes: z.number(), state: z.string() })
      .nullable()
      .optional(),
    published: z.boolean(),
    is_primary: z.boolean(),
  }),
);
export const mediaSaved = z.object({ id: mediaId });
export const mediaReport = z.object({
  assets: z.number(),
  recordedBytes: z.number(),
  review: z.array(z.object({ id: mediaId, state: z.string() })),
  untrackedPrefixes: z.array(mediaId),
  missingPrefixes: z.array(mediaId),
  truncated: z.boolean(),
});
