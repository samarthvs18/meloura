import type { Tables } from '@meloura/database';
import type { DataClient } from '@meloura/database/public';
import { id, page } from '@meloura/contracts';
import { input, queryResult, required, safePaise } from './errors';
type Page = { limit?: number; offset?: number };
type Selected<
  T extends keyof import('@meloura/database').Database['public']['Tables'],
  K extends keyof Tables<T>,
> = Pick<Tables<T>, K>;

export interface SettlementReads {
  paymentAttempts(
    orderId: string,
    page?: Page,
  ): Promise<
    Selected<'payment_orders', 'id' | 'status' | 'amount_paise' | 'currency'>[]
  >;
  payments(
    orderId: string,
    page?: Page,
  ): Promise<
    Selected<'payments', 'id' | 'status' | 'amount_paise' | 'currency'>[]
  >;
  refunds(
    orderId: string,
    page?: Page,
  ): Promise<
    Selected<'refunds', 'id' | 'status' | 'amount_paise' | 'currency'>[]
  >;
  shipments(
    orderId: string,
    page?: Page,
  ): Promise<Selected<'shipments', 'id' | 'status' | 'method'>[]>;
  shipmentEvents(
    shipmentId: string,
    page?: Page,
  ): Promise<
    Selected<'shipment_events', 'id' | 'normalized_status' | 'observed_at'>[]
  >;
  deliveryZones(
    page?: Page,
  ): Promise<Selected<'delivery_zones', 'id' | 'name' | 'type' | 'active'>[]>;
}
export interface IdentityReads {
  profile(
    userId: string,
  ): Promise<Selected<'profiles', 'id' | 'name' | 'status'> | null>;
  addresses(userId: string, page?: Page): Promise<Tables<'addresses'>[]>;
  staffMembership(
    userId: string,
  ): Promise<Selected<
    'staff_members',
    'user_id' | 'role' | 'active' | 'finance_allowed' | 'refund_allowed'
  > | null>;
}
export interface OperationalReads {
  auditByRequest(
    requestId: string,
    page?: Page,
  ): Promise<
    Selected<'audit_logs', 'id' | 'action' | 'entity_type' | 'created_at'>[]
  >;
  eventByProviderKey(
    provider: string,
    eventId: string,
  ): Promise<Selected<'webhook_events', 'id' | 'state' | 'attempts'> | null>;
  notificationStatus(
    id: string,
  ): Promise<Selected<
    'notification_outbox',
    'id' | 'status' | 'attempts'
  > | null>;
  couponByCode(
    code: string,
  ): Promise<Selected<
    'coupons',
    'id' | 'type' | 'active' | 'starts_at' | 'ends_at'
  > | null>;
}

function bounds(options: Page) {
  const { offset, limit } = input(page, options);
  return [offset, offset + limit - 1] as const;
}
export function inventoryReads(db: DataClient) {
  return {
    async availability(variantId: string) {
      const row = queryResult<
        Selected<
          'inventory',
          'variant_id' | 'on_hand' | 'reserved' | 'low_stock_threshold'
        >
      >(
        await db
          .from('inventory')
          .select('variant_id,on_hand,reserved,low_stock_threshold')
          .eq('variant_id', input(id, variantId))
          .maybeSingle(),
      );
      return row
        ? {
            variantId: row.variant_id,
            onHand: row.on_hand,
            reserved: row.reserved,
            available: row.on_hand - row.reserved,
            lowStockThreshold: row.low_stock_threshold,
          }
        : null;
    },
    async movements(variantId: string, options: Page = {}) {
      return required(
        queryResult(
          await db
            .from('inventory_movements')
            .select('id,delta_on_hand,delta_reserved,reason,created_at')
            .eq('variant_id', input(id, variantId))
            .order('created_at', { ascending: false })
            .order('id')
            .range(...bounds(options)),
        ),
      );
    },
    async reservations(orderId: string, options: Page = {}) {
      return required(
        queryResult(
          await db
            .from('stock_reservations')
            .select('id,variant_id,qty,status,expires_at')
            .eq('order_id', input(id, orderId))
            .order('created_at')
            .order('id')
            .range(...bounds(options)),
        ),
      );
    },
  };
}
export function commerceReads(db: DataClient) {
  return {
    async cartItems(cartId: string, options: Page = {}) {
      return required(
        queryResult(
          await db
            .from('cart_items')
            .select('variant_id,quantity')
            .eq('cart_id', input(id, cartId))
            .order('variant_id')
            .range(...bounds(options)),
        ),
      );
    },
    async cart(cartId: string) {
      return queryResult(
        await db
          .from('carts')
          .select('id,status,expires_at')
          .eq('id', input(id, cartId))
          .maybeSingle(),
      );
    },
    async orders(options: Page = {}, customerId?: string) {
      let query = db
        .from('orders')
        .select('id,public_ref,status,total_paise,currency,created_at');
      if (customerId !== undefined)
        query = query.eq('profile_id', input(id, customerId));
      return required(
        queryResult(
          await query
            .order('created_at', { ascending: false })
            .order('id')
            .range(...bounds(options)),
        ),
      ).map((o) => ({
        id: o.id,
        reference: o.public_ref,
        status: o.status,
        totalPaise: o.total_paise === null ? null : safePaise(o.total_paise),
        currency: o.currency,
        createdAt: o.created_at,
      }));
    },
    async items(orderId: string, options: Page = {}) {
      return required(
        queryResult(
          await db
            .from('order_items')
            .select(
              'id,product_name_snapshot,variant_name_snapshot,sku_snapshot,piece_count,quantity,unit_price_paise,line_total_paise',
            )
            .eq('order_id', input(id, orderId))
            .order('id')
            .range(...bounds(options)),
        ),
      ).map((r) => ({
        id: r.id,
        productName: r.product_name_snapshot,
        variantName: r.variant_name_snapshot,
        sku: r.sku_snapshot,
        pieces: r.piece_count,
        quantity: r.quantity,
        unitPricePaise: safePaise(r.unit_price_paise),
        totalPaise:
          r.line_total_paise === null ? null : safePaise(r.line_total_paise),
      }));
    },
    async statusHistory(orderId: string, options: Page = {}) {
      return required(
        queryResult(
          await db
            .from('order_status_history')
            .select('id,from_status,to_status,created_at')
            .eq('order_id', input(id, orderId))
            .order('created_at')
            .order('id')
            .range(...bounds(options)),
        ),
      );
    },
  };
}
export type InventoryReads = ReturnType<typeof inventoryReads>;
export type CommerceReads = ReturnType<typeof commerceReads>;
