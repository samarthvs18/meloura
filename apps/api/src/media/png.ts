export const maxBytes = 2 * 1024 * 1024;
export const maxSide = 1600;
export class InvalidImage extends Error {}
export async function readBounded(
  stream: ReadableStream<Uint8Array> | null,
  limit: number,
) {
  if (!stream) throw new InvalidImage('Image is missing.');
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBufferLike>[] = [];
  let length = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      length += item.value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new InvalidImage('Image exceeds the byte limit.');
      }
      chunks.push(item.value);
    }
  } finally {
    reader.releaseLock();
  }
  return join(chunks, length);
}
function join(
  chunks: Uint8Array<ArrayBufferLike>[],
  length = chunks.reduce((n, c) => n + c.length, 0),
) {
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n >>> 0;
});
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
const signature = [137, 80, 78, 71, 13, 10, 26, 10];
export async function validatedPng(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length > maxBytes || !signature.every((v, i) => v === bytes[i]))
    throw new InvalidImage('A normalized PNG is required.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const output = [bytes.subarray(0, 8)],
    compressed: Uint8Array<ArrayBuffer>[] = [];
  let width = 0,
    height = 0,
    channels = 0,
    end = false,
    dataClosed = false,
    offset = 8,
    count = 0;
  while (offset + 12 <= bytes.length) {
    const size = view.getUint32(offset),
      stop = offset + size + 12;
    if (stop > bytes.length || ++count > 512)
      throw new InvalidImage('Invalid PNG structure.');
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (
      !/^[A-Za-z]{4}$/.test(type) ||
      crc32(bytes.subarray(offset + 4, stop - 4)) !== view.getUint32(stop - 4)
    )
      throw new InvalidImage('Corrupt PNG chunk.');
    if (count === 1) {
      if (type !== 'IHDR' || size !== 13)
        throw new InvalidImage('Invalid PNG header.');
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      const color = bytes[offset + 17];
      channels = color === 2 ? 3 : color === 6 ? 4 : 0;
      if (
        !width ||
        !height ||
        width > maxSide ||
        height > maxSide ||
        bytes[offset + 16] !== 8 ||
        !channels ||
        bytes.subarray(offset + 18, offset + 21).some(Boolean)
      )
        throw new InvalidImage(
          'Use non-interlaced RGB/RGBA PNG at most 1600 px per side.',
        );
      output.push(bytes.subarray(offset, stop));
    } else if (type === 'IDAT') {
      if (dataClosed) throw new InvalidImage('Invalid PNG data order.');
      compressed.push(bytes.subarray(offset + 8, stop - 4));
      output.push(bytes.subarray(offset, stop));
    } else if (type === 'IEND') {
      if (size || stop !== bytes.length || !compressed.length)
        throw new InvalidImage('Invalid PNG ending.');
      end = true;
      output.push(bytes.subarray(offset, stop));
      break;
    } else {
      if (compressed.length) dataClosed = true;
      if (
        type[0] === type[0].toUpperCase() ||
        ['acTL', 'fcTL', 'fdAT', 'tRNS'].includes(type)
      )
        throw new InvalidImage('Unsupported PNG chunk.');
      // Ancillary chunks (including eXIf, text, ICC and GPS metadata) are discarded.
    }
    offset = stop;
  }
  if (!end) throw new InvalidImage('Incomplete PNG.');
  const stride = width * channels + 1,
    expected = stride * height;
  let pixels: Uint8Array;
  try {
    pixels = await readBounded(
      new Blob(compressed)
        .stream()
        .pipeThrough(new DecompressionStream('deflate')),
      expected,
    );
  } catch {
    throw new InvalidImage('PNG pixel data failed bounded decoding.');
  }
  if (pixels.length !== expected)
    throw new InvalidImage('Invalid PNG pixel length.');
  for (let i = 0; i < expected; i += stride)
    if (pixels[i] > 4) throw new InvalidImage('Invalid PNG row filter.');
  return { bytes: join(output), width, height };
}
