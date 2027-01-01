import {
  catalogueRevision,
  catalogueRevisionTag,
  revisionTag,
} from '@meloura/contracts';
import {
  catalogueOrigin,
  catalogueTransport,
} from '../../../lib/catalogue-server';

export async function GET(request: Request) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const tag = request.headers.get('If-None-Match');
  try {
    const upstream = await catalogueTransport(
      new URL('/v1/catalogue/revision', catalogueOrigin()),
      {
        cache: 'no-store',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
        headers:
          tag && catalogueRevisionTag.test(tag) ? { 'If-None-Match': tag } : {},
      },
    );
    if (upstream.status === 304 && tag) {
      headers.set('ETag', tag);
      return new Response(null, { status: 304, headers });
    }
    if (upstream.status === 404)
      return new Response(null, { status: 404, headers });
    if (!upstream.ok) throw Error('Revision unavailable');
    const revision = catalogueRevision.parse(await upstream.json());
    headers.set('ETag', revisionTag(revision));
    return Response.json(revision, { headers });
  } catch {
    return Response.json(
      { error: 'Catalogue revision unavailable' },
      { status: 503, headers },
    );
  }
}
