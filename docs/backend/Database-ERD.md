# Database relationships

Children retain history through restrictive links unless the SQL data dictionary documents a cascade or nullable actor. Optional cardinalities are described by SQL nullability.

```mermaid
erDiagram
    profiles {
        text relation "profiles"
    }
    auth_users ||--o{ profiles : references
    staff_members {
        text relation "staff_members"
    }
    auth_users ||--o{ staff_members : references
    addresses {
        text relation "addresses"
    }
    profiles ||--o{ addresses : references
    categories {
        text relation "categories"
    }
    collections {
        text relation "collections"
    }
    products {
        text relation "products"
    }
    category_products {
        text relation "category_products"
    }
    categories ||--o{ category_products : references
    products ||--o{ category_products : references
    collection_products {
        text relation "collection_products"
    }
    collections ||--o{ collection_products : references
    products ||--o{ collection_products : references
    product_variants {
        text relation "product_variants"
    }
    products ||--o{ product_variants : references
    product_images {
        text relation "product_images"
    }
    product_variants ||--o{ product_images : references
    products ||--o{ product_images : references
    carts {
        text relation "carts"
    }
    profiles ||--o{ carts : references
    cart_items {
        text relation "cart_items"
    }
    carts ||--o{ cart_items : references
    product_variants ||--o{ cart_items : references
    shipping_quotes {
        text relation "shipping_quotes"
    }
    orders {
        text relation "orders"
    }
    profiles ||--o{ orders : references
    shipping_quotes ||--o{ orders : references
    order_items {
        text relation "order_items"
    }
    orders ||--o{ order_items : references
    product_variants ||--o{ order_items : references
    order_status_history {
        text relation "order_status_history"
    }
    auth_users ||--o{ order_status_history : references
    orders ||--o{ order_status_history : references
    order_access_tokens {
        text relation "order_access_tokens"
    }
    orders ||--o{ order_access_tokens : references
    inventory {
        text relation "inventory"
    }
    product_variants ||--o{ inventory : references
    production_capacity {
        text relation "production_capacity"
    }
    product_variants ||--o{ production_capacity : references
    inventory_movements {
        text relation "inventory_movements"
    }
    auth_users ||--o{ inventory_movements : references
    orders ||--o{ inventory_movements : references
    product_variants ||--o{ inventory_movements : references
    stock_reservations {
        text relation "stock_reservations"
    }
    orders ||--o{ stock_reservations : references
    product_variants ||--o{ stock_reservations : references
    production_capacity ||--o{ stock_reservations : references
    payment_orders {
        text relation "payment_orders"
    }
    orders ||--o{ payment_orders : references
    payments {
        text relation "payments"
    }
    orders ||--o{ payments : references
    payment_orders ||--o{ payments : references
    refunds {
        text relation "refunds"
    }
    auth_users ||--o{ refunds : references
    orders ||--o{ refunds : references
    payments ||--o{ refunds : references
    delivery_zones {
        text relation "delivery_zones"
    }
    shipments {
        text relation "shipments"
    }
    delivery_zones ||--o{ shipments : references
    orders ||--o{ shipments : references
    shipment_events {
        text relation "shipment_events"
    }
    shipments ||--o{ shipment_events : references
    coupons {
        text relation "coupons"
    }
    coupon_redemptions {
        text relation "coupon_redemptions"
    }
    coupons ||--o{ coupon_redemptions : references
    orders ||--o{ coupon_redemptions : references
    homepage_sections {
        text relation "homepage_sections"
    }
    banners {
        text relation "banners"
    }
    site_settings {
        text relation "site_settings"
    }
    auth_users ||--o{ site_settings : references
    policy_documents {
        text relation "policy_documents"
    }
    webhook_events {
        text relation "webhook_events"
    }
    notification_outbox {
        text relation "notification_outbox"
    }
    orders ||--o{ notification_outbox : references
    integration_jobs {
        text relation "integration_jobs"
    }
    audit_logs {
        text relation "audit_logs"
    }
    auth_users ||--o{ audit_logs : references
```
