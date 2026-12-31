import type { ProductImage } from '@meloura/contracts/catalogue';

export function approvedStorageImage(
  record: { assetId: string; alt: string; width: number; height: number },
  apiOrigin: string,
  cover = false,
): ProductImage {
  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(record.assetId) ||
    !Number.isSafeInteger(record.width) ||
    !Number.isSafeInteger(record.height) ||
    record.width <= 0 ||
    record.height <= 0
  )
    throw Error('Invalid media reference.');
  const url = new URL(
    '/v1/media/' + (cover ? 'cover/' : 'public/') + record.assetId,
    apiOrigin,
  );
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error('Invalid media origin.');
  return {
    id: record.assetId,
    src: url.href,
    alt: record.alt,
    ratio: record.width / record.height,
    placeholder: false,
  };
}
