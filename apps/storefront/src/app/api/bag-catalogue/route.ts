import { bagStockDemands, catalogueReferences } from '@meloura/contracts';
import { liveCatalogue, presentProduct } from '../../../lib/catalogue-server';

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  let payload: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw Error();
    const bytes = new Uint8Array(4096);
    let offset = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        if (offset + part.value.byteLength > bytes.length) {
          await reader.cancel();
          throw Error();
        }
        bytes.set(part.value, offset);
        offset += part.value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
    payload = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        bytes.subarray(0, offset),
      ),
    );
  } catch {
    return Response.json(
      { error: 'Invalid bag references' },
      { status: 400, headers },
    );
  }
  const schema = catalogueReferences.extend({
    demands: bagStockDemands.shape.demands.optional(),
  });
  const parsed = schema.safeParse(payload);
  if (!parsed.success)
    return Response.json(
      { error: 'Invalid bag references' },
      { status: 400, headers },
    );
  try {
    const catalogue = liveCatalogue();
    const [items, stock] = await Promise.all([
      catalogue.references(parsed.data.ids, request.signal),
      parsed.data.demands?.length
        ? catalogue.bagStock({ demands: parsed.data.demands }, request.signal)
        : Promise.resolve({ shortage: false }),
    ]);
    return Response.json(items.map(presentProduct), {
      headers: { ...headers, 'X-Bag-Stock-Shortage': String(stock.shortage) },
    });
  } catch {
    return Response.json(
      { error: 'Catalogue unavailable' },
      { status: 503, headers },
    );
  }
}
