# Database data dictionary

The linked SQL is the authoritative definition of types, defaults, nullability, keys, checks and index predicates. Unless specified, a column is nullable and has no default. Every listed public table is restricted to backend service access with RLS enabled.

## 20261225000001_identity_catalogue

| Relation              | Column and constraint definition                                                       |
| --------------------- | -------------------------------------------------------------------------------------- |
| `profiles`            | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L5)   |
| `staff_members`       | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L14)  |
| `addresses`           | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L24)  |
| `categories`          | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L39)  |
| `collections`         | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L52)  |
| `products`            | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L67)  |
| `category_products`   | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L91)  |
| `collection_products` | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L98)  |
| `product_variants`    | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L105) |
| `product_images`      | [SQL definition](../../supabase/migrations/20261225000001_identity_catalogue.sql#L132) |

## 20261225000002_commerce_inventory

| Relation               | Column and constraint definition                                                       |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `carts`                | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L5)   |
| `cart_items`           | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L15)  |
| `shipping_quotes`      | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L23)  |
| `orders`               | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L41)  |
| `order_items`          | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L77)  |
| `order_status_history` | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L97)  |
| `order_access_tokens`  | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L107) |
| `inventory`            | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L116) |
| `production_capacity`  | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L125) |
| `inventory_movements`  | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L137) |
| `stock_reservations`   | [SQL definition](../../supabase/migrations/20261225000002_commerce_inventory.sql#L149) |

## 20261225000003_payments_shipping_content_operations

| Relation              | Column and constraint definition                                                                         |
| --------------------- | -------------------------------------------------------------------------------------------------------- |
| `payment_orders`      | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L5)   |
| `payments`            | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L19)  |
| `refunds`             | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L37)  |
| `delivery_zones`      | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L55)  |
| `shipments`           | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L70)  |
| `shipment_events`     | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L95)  |
| `coupons`             | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L107) |
| `coupon_redemptions`  | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L125) |
| `homepage_sections`   | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L135) |
| `banners`             | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L148) |
| `site_settings`       | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L165) |
| `policy_documents`    | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L173) |
| `webhook_events`      | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L184) |
| `notification_outbox` | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L199) |
| `integration_jobs`    | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L216) |
| `audit_logs`          | [SQL definition](../../supabase/migrations/20261225000003_payments_shipping_content_operations.sql#L229) |
