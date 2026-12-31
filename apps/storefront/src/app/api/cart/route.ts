import { NextRequest, NextResponse } from 'next/server';
import { ApiError, apiClient, cartClient } from '@meloura/api-client';
import { cartCommand } from '@meloura/contracts';
import { catalogueOrigin } from '../../../lib/catalogue-server';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
const cookieName = '__Host-meloura-cart';
const valid = /^[0-9a-f]{64}$/;
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
function permitted(request: NextRequest) {
  return (
    request.nextUrl.protocol === 'https:' ||
    loopback.has(request.nextUrl.hostname)
  );
}
function proof(request: NextRequest) {
  const value = request.cookies.get(cookieName)?.value;
  return value && valid.test(value) ? value : undefined;
}
const client = (token: string) =>
  cartClient(apiClient(catalogueOrigin(), { token: () => token }));

function failure(error: unknown) {
  const status = error instanceof ApiError ? error.status : undefined;
  return NextResponse.json(
    {
      error:
        status === 409
          ? 'CART_CHANGED'
          : status === 422
            ? 'CART_INELIGIBLE'
            : status === 400
              ? 'INVALID_CART'
              : 'CART_UNAVAILABLE',
    },
    {
      status: status && [400, 404, 409, 422].includes(status) ? status : 503,
      headers,
    },
  );
}

export async function GET(request: NextRequest) {
  if (!permitted(request))
    return NextResponse.json(null, { status: 403, headers });
  const token = proof(request);
  if (token) {
    try {
      return NextResponse.json(await client(token).read(request.signal), {
        headers,
      });
    } catch (error) {
      return failure(error);
    }
  }
  // Issuing a guest proof alone never creates a database row.
  const created = Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  const response = NextResponse.json(null, { headers });
  response.cookies.set(cookieName, created, {
    secure: true,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 86400,
  });
  return response;
}

async function boundedJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error('Missing body');
  try {
    const bytes = new Uint8Array(4096);
    let size = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.length > bytes.length) {
        await reader.cancel();
        throw Error('Cart body limit');
      }
      bytes.set(chunk.value, size);
      size += chunk.value.length;
    }
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)),
    );
  } finally {
    reader.releaseLock();
  }
}
export async function POST(request: NextRequest) {
  if (
    !permitted(request) ||
    request.headers.get('origin') !== request.nextUrl.origin
  )
    return NextResponse.json(
      { error: 'ORIGIN_DENIED' },
      { status: 403, headers },
    );
  const token = proof(request);
  if (!token)
    return NextResponse.json(
      { error: 'CART_SESSION_REQUIRED' },
      { status: 409, headers },
    );
  if (
    request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  )
    return NextResponse.json(
      { error: 'INVALID_CART' },
      { status: 400, headers },
    );
  let parsed;
  try {
    parsed = cartCommand.safeParse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: 'INVALID_CART' },
      { status: 400, headers },
    );
  }
  if (!parsed.success)
    return NextResponse.json(
      { error: 'INVALID_CART' },
      { status: 400, headers },
    );
  try {
    return NextResponse.json(
      await client(token).write(parsed.data, request.signal),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
