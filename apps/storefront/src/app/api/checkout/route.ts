import { NextRequest, NextResponse } from 'next/server';
import { ApiError, apiClient, checkoutClient } from '@meloura/api-client';
import { checkoutCommand } from '@meloura/contracts';
import { catalogueOrigin } from '../../../lib/catalogue-server';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const respond = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers });

async function handle(request: NextRequest) {
  const origin = catalogueOrigin();
  if (
    !localHosts.has(request.nextUrl.hostname) ||
    !localHosts.has(new URL(origin).hostname)
  )
    return respond({ error: 'CHECKOUT_DISABLED' }, 404);
  if (
    request.method === 'POST' &&
    request.headers.get('origin') !== request.nextUrl.origin
  )
    return respond({ error: 'ORIGIN_DENIED' }, 403);
  const token = request.cookies.get('__Host-meloura-cart')?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token))
    return request.method === 'GET'
      ? respond(null)
      : respond({ error: 'SESSION_REQUIRED' }, 401);
  const client = checkoutClient(apiClient(origin, { token: () => token }));
  try {
    if (request.method === 'GET')
      return respond(await client.read(request.signal));
    if (
      request.headers.get('content-type')?.split(';')[0] !== 'application/json'
    )
      return respond({ error: 'INVALID_INPUT' }, 400);
    const reader = request.body?.getReader();
    if (!reader) return respond({ error: 'INVALID_INPUT' }, 400);
    const buffer = new Uint8Array(4096);
    let size = 0;
    let payload;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (size + chunk.value.length > buffer.length) {
          await reader.cancel();
          return respond({ error: 'INVALID_INPUT' }, 400);
        }
        buffer.set(chunk.value, size);
        size += chunk.value.length;
      }
      payload = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          buffer.subarray(0, size),
        ),
      );
    } catch {
      return respond({ error: 'INVALID_INPUT' }, 400);
    } finally {
      reader.releaseLock();
    }
    const command = checkoutCommand.safeParse(payload);
    if (!command.success) return respond({ error: 'INVALID_INPUT' }, 400);
    return respond(await client.write(command.data, request.signal));
  } catch (error) {
    const status =
      error instanceof ApiError &&
      error.status !== undefined &&
      [400, 401, 404, 409, 422].includes(error.status)
        ? error.status
        : 503;
    return respond({ error: 'CHECKOUT_REQUEST_FAILED' }, status);
  }
}
export { handle as GET, handle as POST };
