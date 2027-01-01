import { it, expect, vi } from 'vitest';
import { renderStream } from '../../apps/storefront/src/lib/render-stream';
it('finishes rendering after cancellation during a pending read without invalidating the producer', async () => {
  let writer!: ReadableStreamDefaultController<Uint8Array>;
  const work: Promise<void>[] = [];
  const source = new ReadableStream<Uint8Array>({
    start(c) {
      writer = c;
    },
  });
  const res = renderStream(
    new Response(source, { headers: { 'Content-Type': 'text/x-component' } }),
    {
      waitUntil(p) {
        work.push(p);
      },
    },
  );
  const reader = res.body!.getReader();
  const read = reader.read();
  writer.enqueue(new Uint8Array([1]));
  expect((await read).value).toEqual(new Uint8Array([1]));
  await reader.cancel();
  writer.enqueue(new Uint8Array([2]));
  writer.close();
  expect(work).toHaveLength(1);
  await Promise.all(work);
});
it('preserves status, cache headers and body, propagates upstream errors and leaves API responses alone', async () => {
  const ctx = { waitUntil: vi.fn() };
  const json = Response.json(null);
  expect(renderStream(json, ctx)).toBe(json);
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
  };
  const res = renderStream(
    new Response('missing', { status: 404, headers }),
    ctx,
  );
  expect(res.status).toBe(404);
  expect(res.headers.get('cache-control')).toBe('private, no-store');
  expect(await res.text()).toBe('missing');
  const failed = new ReadableStream({
    start(controller) {
      controller.error(Error('render failed'));
    },
  });
  await expect(
    renderStream(new Response(failed, { headers }), ctx).text(),
  ).rejects.toThrow('render failed');
  expect(ctx.waitUntil).not.toHaveBeenCalled();
});
