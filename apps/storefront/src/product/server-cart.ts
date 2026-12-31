'use client';
import {
  guestCart,
  type CartCommand,
  type GuestCart,
} from '@meloura/contracts';
import type { Cart } from '../commerce/pricing';

export const sharedStockWarning =
  'These pack quantities exceed the shared chocolate stock. Reduce quantities or remove a pack to continue.';
const legacyKey = 'meloura.bag.v1';
export const cartSignal = 'meloura-cart-updated';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Payload = CartCommand extends infer C
  ? C extends CartCommand
    ? Omit<C, 'version' | 'cartId' | 'operationId'>
    : never
  : never;

export function cartView(cart: GuestCart): Cart {
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const item of cart?.items ?? []) {
    if (!item.available) seen.add('A selected pack is no longer available.');
    if (item.pricePaise !== null && item.acknowledgedPaise === null)
      seen.add('Review the current pack prices before continuing.');
    else if (
      item.pricePaise !== null &&
      item.pricePaise !== item.acknowledgedPaise
    )
      seen.add(
        (item.name ?? 'A selected pack') + ' has an updated pack price.',
      );
  }
  warnings.push(...seen);
  if (cart?.shortage) warnings.push(sharedStockWarning);
  if (cart && cart.subtotalPaise === null)
    warnings.push('This bag total is above the supported limit.');
  return {
    lines: (cart?.items ?? []).map((item) => ({
      variantId: item.variantId,
      productId: item.productId ?? '',
      name: item.name ?? 'Unavailable pack',
      slug: item.slug ?? '',
      ...(item.imageAssetId
        ? {
            image: new URL(
              '/v1/media/public/' + item.imageAssetId,
              process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:8787',
            ).href,
          }
        : {}),
      pieces: item.pieces,
      quantity: item.quantity,
      pricePaise: item.pricePaise ?? 0,
      unavailable: !item.available,
      missingPrice: item.pricePaise === null,
    })),
    warnings,
    authoritative: {
      packs: cart?.packCount ?? 0,
      pieces: cart?.pieceCount ?? 0,
      merchandise: cart ? cart.subtotalPaise : 0,
      ready: cart?.ready ?? false,
    },
  };
}

export function legacySelections() {
  try {
    const saved = localStorage.getItem(legacyKey);
    if (!saved) return { exists: false, entries: [] };
    const decoded = JSON.parse(saved);
    const rows: unknown = Array.isArray(decoded)
      ? decoded
      : decoded?.version === 2
        ? decoded.lines
        : null;
    if (!Array.isArray(rows) || rows.length > 20)
      return { exists: true, entries: [] };
    const entries: { variantId: string; quantity: number }[] = [];
    for (const row of rows) {
      if (
        !row ||
        typeof row.variantId !== 'string' ||
        !uuid.test(row.variantId) ||
        !Number.isInteger(row.quantity) ||
        row.quantity < 1 ||
        row.quantity > 99 ||
        entries.some((entry) => entry.variantId === row.variantId)
      )
        return { exists: true, entries: [] };
      entries.push({ variantId: row.variantId, quantity: row.quantity });
    }
    return { exists: entries.length > 0, entries };
  } catch {
    return { exists: true, entries: [] };
  }
}
export function discardLegacySelections() {
  try {
    localStorage.removeItem(legacyKey);
  } catch {
    /* Storage can be blocked. */
  }
}

export class CartRequestError extends Error {
  constructor(readonly status: number) {
    super('Cart request failed');
  }
}
async function requestCart(command?: CartCommand) {
  const response = await fetch('/api/cart', {
    method: command ? 'POST' : 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(8000),
    ...(command
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(command),
        }
      : {}),
  });
  if (!response.ok) throw new CartRequestError(response.status);
  return guestCart.parse(await response.json());
}
let sessionStarted = false;
let initializing: Promise<GuestCart> | undefined;
export async function readServerCart() {
  if (sessionStarted) return requestCart();
  initializing ??= (async () => {
    try {
      const read = () => requestCart();
      const cart = navigator.locks
        ? await navigator.locks.request('meloura-cart-bootstrap', read)
        : await read();
      sessionStarted = true;
      return cart;
    } finally {
      initializing = undefined;
    }
  })();
  return initializing;
}
export function buildCommand(cart: GuestCart, payload: Payload): CartCommand {
  return {
    ...payload,
    cartId: cart?.id ?? null,
    version: cart?.version ?? 0,
    operationId: crypto.randomUUID(),
  };
}
export async function writeServerCart(command: CartCommand) {
  const result = await requestCart(command);
  try {
    localStorage.setItem(cartSignal, crypto.randomUUID());
  } catch {
    /* Focus still refreshes. */
  }
  return result;
}
