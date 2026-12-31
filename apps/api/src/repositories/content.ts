import type { DataClient } from '@meloura/database/public';
import { page, sectionKind, sectionPayloads } from '@meloura/contracts';
import { input, queryResult, required } from './errors';
type SectionKind = ReturnType<typeof sectionKind.parse>;
type Payload = ReturnType<(typeof sectionPayloads)[SectionKind]['parse']>;
function parsePayload(kind: SectionKind, value: unknown) {
  return input<Payload>(sectionPayloads[kind], value);
}
export function contentReads(db: DataClient) {
  return {
    async homepage(params: Parameters<typeof page.parse>[0] = {}) {
      const p = input(page, params);
      return required(
        queryResult(
          await db
            .from('homepage_sections')
            .select('id,type,sort_order,published_payload')
            .eq('enabled', true)
            .not('published_payload', 'is', null)
            .order('sort_order')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map((row) => {
        const kind = input(sectionKind, row.type);
        return {
          id: row.id,
          kind,
          position: row.sort_order,
          payload: parsePayload(kind, row.published_payload),
        };
      });
    },
    async banners(
      params: Parameters<typeof page.parse>[0] = {},
      now = new Date(),
    ) {
      const p = input(page, params);
      const iso = now.toISOString();
      return required(
        queryResult(
          await db
            .from('banners')
            .select(
              'id,title,subtitle,image_bucket,image_path,alt_text,target_path,position',
            )
            .eq('enabled', true)
            .or('starts_at.is.null,starts_at.lte.' + iso)
            .or('ends_at.is.null,ends_at.gt.' + iso)
            .order('position')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map((b) => ({
        id: b.id,
        title: b.title,
        subtitle: b.subtitle,
        position: b.position,
        image:
          b.image_bucket && b.image_path
            ? { bucket: b.image_bucket, path: b.image_path, alt: b.alt_text }
            : null,
        targetPath:
          b.target_path?.startsWith('/') && !/^\/[/\\]/.test(b.target_path)
            ? b.target_path
            : null,
      }));
    },
  };
}
export type ContentReads = ReturnType<typeof contentReads>;
