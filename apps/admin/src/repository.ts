import {
  products,
  collections,
} from '@meloura/contracts/development-catalogue';
import type {
  Product,
  Variant,
  Collection,
} from '@meloura/contracts/catalogue';
export type Role = 'owner' | 'manager' | 'fulfilment';
export type Item = Omit<Product, 'variants'> & {
  featured?: boolean;
  prep?: string;
  variants: (Variant & {
    sku?: string;
    weight?: string;
    dimensions?: string;
  })[];
};
export type Group = Collection & {
  featured?: boolean;
  cover?: string;
  order?: number;
};
export const stages = [
  'confirmed',
  'preparing',
  'packed',
  'dispatched',
  'delivered',
] as const;
export type Stage = (typeof stages)[number] | 'cancelled';
export interface Order {
  id: string;
  date: string;
  stage: Stage;
  payment: 'captured' | 'refund requested';
  shipment: 'unbooked' | 'booked' | 'delivered';
  name: string;
  product: string;
  pieces: number;
  quantity: number;
  price: number;
  notes: string;
  history: string[];
}
export interface Stock {
  id: string;
  available: number;
  reserved: number;
  threshold: number;
  mode: string;
  history: string[];
}
export interface Coupon {
  code: string;
  kind: string;
  value: number;
  minimum: number;
  maximum: number;
  start: string;
  end: string;
  limit: number;
  active: boolean;
}
export const contentDefaults = {
  heading: 'MÉLOURA',
  tagline: 'Somewhere between craving and poetry',
  cta: 'Explore the chocolate menu',
  image: '',
  banner: '',
  editorial: '',
  footer: '',
  social: 'https://www.instagram.com/themeloura.in/',
  sections: 'hero, menu, collection, social',
  hidden: '',
  featuredProducts: '',
  featuredCollections: '',
};
export const settingsDefaults = {
  identity: 'MÉLOURA',
  contact: '',
  hours: '',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  order: '',
  notifications: '',
  pickup: '',
  radius: '',
  cutoff: '',
  preparation: '',
  zones: '',
  packaging: '',
  eligibility: '',
  channels: '',
};
interface Audit {
  actor: Role;
  action: string;
  entity: string;
  id: string;
  time: string;
  summary: string;
}
export interface Data {
  products: Item[];
  collections: Group[];
  orders: Order[];
  inventory: Stock[];
  coupons: Coupon[];
  settings: typeof settingsDefaults;
  content: typeof contentDefaults;
  audit: Audit[];
}
const key = 'meloura.admin.v1';
export function seed(): Data {
  return structuredClone({
    products,
    collections,
    orders: [
      {
        id: 'DEMO-001',
        date: '2026-12-24',
        stage: 'confirmed',
        payment: 'captured',
        shipment: 'unbooked',
        name: 'Sample Guest',
        product: 'Hazel Amour',
        pieces: 6,
        quantity: 2,
        price: 14500,
        notes: '',
        history: ['Confirmed · synthetic fixture'],
      },
    ],
    inventory: [],
    coupons: [],
    settings: settingsDefaults,
    content: contentDefaults,
    audit: [],
  });
}
let memory: Data | undefined;
export const repo = {
  async read(): Promise<Data> {
    await Promise.resolve();
    if (memory) return structuredClone(memory);
    let raw: string | null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      return seed();
    }
    if (!raw) return seed();
    const state = JSON.parse(raw);
    if (
      state?.version !== 1 ||
      ![
        'products',
        'collections',
        'orders',
        'inventory',
        'coupons',
        'audit',
      ].every((key) => Array.isArray(state.data?.[key])) ||
      !state.data.settings ||
      !state.data.content ||
      state.data.products.some(
        (p: Item) =>
          !p ||
          typeof p.name !== 'string' ||
          !Array.isArray(p.variants) ||
          !Array.isArray(p.images),
      )
    )
      throw Error('Saved demo data is invalid. Reset to recover.');
    return state.data;
  },
  async write(
    data: Data,
    actor: Role,
    action: string,
    entity: string,
    id: string,
  ) {
    const next = {
      ...data,
      audit: [
        {
          actor,
          action,
          entity,
          id,
          time: new Date().toISOString(),
          summary: action + ' ' + entity,
        },
        ...data.audit,
      ],
    };
    await Promise.resolve();
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ version: 1, data: next }, (_k, v) =>
          typeof v === 'string' && v.startsWith('blob:') ? '' : v,
        ),
      );
    } catch {
      /* Current tab retains the session. */
    }
    memory = structuredClone(next);
    return next;
  },
  async reset(actor: Role) {
    return this.write(seed(), actor, 'Reset', 'workspace', 'demo');
  },
};
export function transition(order: Order, next: Stage): Order {
  const index = stages.findIndex((s) => s === order.stage);
  if (
    index < 0 ||
    !(
      (next === stages[index + 1] && order.payment === 'captured') ||
      (next === 'cancelled' && index < 3)
    )
  )
    throw Error('Invalid order transition.');
  return {
    ...order,
    stage: next,
    shipment:
      next === 'dispatched'
        ? 'booked'
        : next === 'delivered'
          ? 'delivered'
          : order.shipment,
    history: [...order.history, next],
  };
}
export function adjust(stock: Stock, delta: number, reason: string) {
  if (
    !Number.isSafeInteger(delta) ||
    stock.available + delta < 0 ||
    !reason.trim()
  )
    throw Error('Supply a valid adjustment and reason.');
  return {
    ...stock,
    available: stock.available + delta,
    history: [...stock.history, delta + ' · ' + reason],
  };
}
export function validateProduct(p: Item, items: Item[]) {
  if (
    !p.name.trim() ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug) ||
    items.some((i) => i.id !== p.id && i.slug === p.slug)
  )
    throw Error('Enter a name and unique lowercase slug.');
  const sizes = new Set<number>(),
    skus = new Set(
      items
        .filter((i) => i.id !== p.id)
        .flatMap((i) =>
          i.variants.map((v) => v.sku?.toUpperCase()).filter(Boolean),
        ),
    );
  for (const v of p.variants) {
    const sku = v.sku?.trim().toUpperCase();
    if (
      !Number.isSafeInteger(v.pieces) ||
      v.pieces < 1 ||
      sizes.has(v.pieces) ||
      (v.pricePaise !== null &&
        (!Number.isSafeInteger(v.pricePaise) || v.pricePaise < 0)) ||
      (sku && skus.has(sku))
    )
      throw Error(
        'Use unique positive pack sizes and SKUs, and valid prices in paise.',
      );
    sizes.add(v.pieces);
    if (sku) skus.add(sku);
  }
  if (
    p.publication === 'published' &&
    !p.variants.some(
      (v) => v.pricePaise !== null && v.inventory !== 'unavailable',
    )
  )
    throw Error('Add an enabled priced pack before publishing.');
}
