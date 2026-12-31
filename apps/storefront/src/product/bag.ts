'use client';
import { useEffect, useSyncExternalStore } from 'react';
import type { CartCommand, GuestCart } from '@meloura/contracts';
import type { Product } from '@meloura/contracts/catalogue';
import { usePathname } from 'next/navigation';
import { validQuantity, type BagLine } from './model';
import {
  reconcile,
  totals,
  type Cart,
  type CartLine,
} from '../commerce/pricing';
import {
  buildCommand,
  cartSignal,
  cartView,
  CartRequestError,
  discardLegacySelections,
  legacySelections,
  readServerCart,
  sharedStockWarning,
  writeServerCart,
} from './server-cart';

export { sharedStockWarning };
const key = 'meloura.bag.v1';
const changed = 'meloura-bag-changed';
const loading: Cart & { ready: boolean } = {
  lines: [],
  warnings: [],
  ready: false,
};
const unavailable = 'Your bag could not be verified. Refresh the bag to retry.';
let memory = '[]';
let volatile = false;
let products: Product[] = [];
let demo = false;
let state = loading;
let server: GuestCart = null;
let loaded = false;
let generation = 0;
let pending: CartCommand | undefined;
let busy = false;

function snapshot() {
  try {
    return volatile ? memory : (localStorage.getItem(key) ?? '[]');
  } catch {
    return memory;
  }
}
function publish(cart: Cart) {
  state = { ...cart, ready: true };
  window.dispatchEvent(new Event(changed));
  return cart;
}
function publishServer(cart: GuestCart, message?: string) {
  server = cart;
  loaded = true;
  const view = cartView(cart);
  if (message) view.notice = message;
  if (pending)
    view.warnings.push(
      'The last bag update could not be confirmed. Retry the same update.',
    );
  view.pending = !!pending;
  view.savedSelections = legacySelections().exists;
  return publish(view);
}
export async function refreshBag(): Promise<Cart | undefined> {
  if (demo) return publish(reconcile(snapshot(), products));
  if (busy) return;
  const ticket = ++generation;
  try {
    const cart = await readServerCart();
    if (ticket === generation) return publishServer(cart);
  } catch {
    if (ticket === generation) {
      const prior = cartView(server);
      prior.warnings.push(unavailable);
      prior.pending = !!pending;
      return publish(prior);
    }
  }
}
export function BagCatalogue({ demoProducts }: { demoProducts?: Product[] }) {
  const path = usePathname();
  useEffect(() => {
    demo = !!demoProducts;
    if (demoProducts) products = demoProducts;
    void refreshBag();
    const reload = (event: Event) => {
      if (
        event.type !== 'storage' ||
        (event instanceof StorageEvent &&
          (!event.key || event.key === (demo ? key : cartSignal)))
      )
        void refreshBag();
    };
    for (const event of ['storage', 'pageshow', 'focus', 'online'])
      window.addEventListener(event, reload);
    return () => {
      for (const event of ['storage', 'pageshow', 'focus', 'online'])
        window.removeEventListener(event, reload);
    };
  }, [demoProducts, path]);
  return null;
}
export function currentCart(): Cart {
  const { ready, ...cart } = state;
  return ready ? cart : { lines: [], warnings: [unavailable] };
}
function saveDemo(
  lines: Pick<
    CartLine,
    'productId' | 'variantId' | 'quantity' | 'pricePaise'
  >[],
) {
  memory = JSON.stringify({
    version: 2,
    lines: lines.map(({ productId, variantId, quantity, pricePaise }) => ({
      productId,
      variantId,
      quantity,
      pricePaise,
    })),
  });
  try {
    localStorage.setItem(key, memory);
    volatile = false;
  } catch {
    volatile = true;
  }
  void refreshBag();
}
type Payload = Parameters<typeof buildCommand>[1];
async function send(
  command: CartCommand,
): Promise<'added' | 'changed' | 'unavailable' | 'retry' | 'limit'> {
  if (busy) return 'retry';
  ++generation;
  busy = true;
  try {
    const cart = await writeServerCart(command);
    pending = undefined;
    if (command.action === 'import') discardLegacySelections();
    publishServer(cart, 'Bag updated.');
    return 'added';
  } catch (error) {
    if (
      error instanceof CartRequestError &&
      [400, 403, 404, 409, 422].includes(error.status)
    ) {
      pending = undefined;
      const message =
        error.status === 409
          ? 'The bag or price changed. Review it and try again.'
          : error.status === 422
            ? 'That selection exceeds current stock or the bag limit.'
            : 'The requested bag update was rejected.';
      try {
        publishServer(await readServerCart(), message);
      } catch {
        publishServer(server, message);
      }
      return error.status === 409
        ? 'changed'
        : error.status === 422
          ? 'limit'
          : 'unavailable';
    }
    pending = command;
    publishServer(server);
    return 'retry';
  } finally {
    busy = false;
  }
}
async function change(payload: Payload) {
  if (pending || busy) return 'retry';
  if (!loaded) await refreshBag();
  if (!loaded || busy || pending) return 'retry';
  return send(buildCommand(server, payload));
}
export function retryBagUpdate() {
  if (pending) void send(pending);
  else void refreshBag();
}
export function importSavedBag() {
  const saved = legacySelections();
  if (saved.entries.length)
    void change({ action: 'import', items: saved.entries });
  else if (saved.exists)
    publishServer(
      server,
      'These saved selections could not be imported. Keep them or discard them explicitly.',
    );
}
export function discardSavedBag() {
  discardLegacySelections();
  publishServer(server);
}
export function acceptChanges() {
  if (demo) saveDemo(state.lines);
  else if (server)
    void change({ action: 'acknowledge', review: server.review });
}
export function clearBag() {
  if (demo) saveDemo([]);
  else void change({ action: 'clear' });
}
export function clearDemoBag() {
  if (demo) saveDemo([]);
}
export function setQuantity(id: string, q: number) {
  if (!validQuantity(q)) return;
  if (!demo) {
    void change({ action: 'set', variantId: id, quantity: q });
    return;
  }
  const cart = currentCart();
  if (!cart.warnings.length)
    saveDemo(
      cart.lines.map((line) =>
        line.variantId === id ? { ...line, quantity: q } : line,
      ),
    );
}
export function removeItem(id: string) {
  if (!demo) {
    void change({ action: 'remove', variantId: id });
    return;
  }
  const cart = currentCart();
  if (!cart.warnings.length)
    saveDemo(cart.lines.filter((line) => line.variantId !== id));
}
export async function addVerifiedLine(
  line: BagLine,
): Promise<'added' | 'changed' | 'unavailable' | 'retry' | 'limit'> {
  if (!demo)
    return change({
      action: 'add',
      variantId: line.variantId,
      quantity: line.quantity,
      pricePaise: line.pricePaise,
    });
  const cart = currentCart();
  if (cart.warnings.length || !validQuantity(line.quantity)) return 'limit';
  const existing = cart.lines.find((item) => item.variantId === line.variantId);
  const quantity = (existing?.quantity ?? 0) + line.quantity;
  if (!validQuantity(quantity) || (!existing && cart.lines.length >= 20))
    return 'limit';
  saveDemo(
    existing
      ? cart.lines.map((item) =>
          item === existing ? { ...item, quantity } : item,
        )
      : [...cart.lines, line],
  );
  return 'added';
}
export async function verifiedCart(): Promise<Cart> {
  if (demo) return currentCart();
  return (await refreshBag()) ?? { lines: [], warnings: [unavailable] };
}
export const purchaseMessages = {
  changed:
    'Catalogue details changed. Review the current price and your bag before trying again.',
  unavailable: 'This pack is no longer available.',
  retry: 'Current availability could not be verified. Try again.',
  limit: 'Review the bag and quantity limit.',
};
function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  return () => window.removeEventListener(changed, listener);
}
export function useCart() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => loading,
  );
}
export function useBagCount() {
  const cart = useCart();
  return cart.authoritative?.packs ?? totals(cart.lines).packs;
}
export function useBagReady() {
  return useCart().ready;
}
