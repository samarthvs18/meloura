// OpenNext's Node Writable keeps enqueueing into its own stream after
// downstream cancellation. Keep that controller open until rendering ends.
// Only finite HTML/Flight responses qualify. Never buffer a second copy.
export function renderStream(
  response: Response,
  ctx: { waitUntil(work: Promise<void>): void },
) {
  if (
    !response.body ||
    !/^text\/(html|x-component)(;|$)/i.test(
      response.headers.get('content-type') ?? '',
    )
  )
    return response;
  const source = response.body.getReader();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await source.read();
      if (cancelled) return;
      if (chunk.done) controller.close();
      else controller.enqueue(chunk.value);
    },
    cancel() {
      cancelled = true;
      ctx.waitUntil(
        (async () => {
          for (;;) {
            const { done } = await source.read();
            if (done) return;
          }
        })(),
      );
    },
  });
  return new Response(body, response);
}
