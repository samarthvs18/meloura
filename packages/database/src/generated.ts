
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "addresses": {
                  Row: {
                    "city": string,"country": string,"created_at": string,"id": string,"is_default": boolean,"line1": string,"line2": string | null,"phone": string,"postal_code": string,"profile_id": string,"recipient": string,"state": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city": string,"country"?: string,"created_at"?: string,"id"?: string,"is_default"?: boolean,"line1": string,"line2"?: string | null,"phone": string,"postal_code": string,"profile_id": string,"recipient": string,"state": string,"updated_at"?: string
                  }
                  Update: {
                    "city"?: string,"country"?: string,"created_at"?: string,"id"?: string,"is_default"?: boolean,"line1"?: string,"line2"?: string | null,"phone"?: string,"postal_code"?: string,"profile_id"?: string,"recipient"?: string,"state"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "addresses_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_type": string,"after_data": Json | null,"before_data": Json | null,"created_at": string,"entity_id": string | null,"entity_type": string,"id": string,"reason": string | null,"request_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_type": string,"after_data"?: Json | null,"before_data"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: string,"reason"?: string | null,"request_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_type"?: string,"after_data"?: Json | null,"before_data"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: string,"reason"?: string | null,"request_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"banners": {
                  Row: {
                    "alt_text": string | null,"created_at": string,"enabled": boolean,"ends_at": string | null,"id": string,"image_bucket": string | null,"image_path": string | null,"position": number,"starts_at": string | null,"subtitle": string | null,"target_path": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_text"?: string | null,"created_at"?: string,"enabled"?: boolean,"ends_at"?: string | null,"id"?: string,"image_bucket"?: string | null,"image_path"?: string | null,"position"?: number,"starts_at"?: string | null,"subtitle"?: string | null,"target_path"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "alt_text"?: string | null,"created_at"?: string,"enabled"?: boolean,"ends_at"?: string | null,"id"?: string,"image_bucket"?: string | null,"image_path"?: string | null,"position"?: number,"starts_at"?: string | null,"subtitle"?: string | null,"target_path"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cart_command_receipts": {
                  Row: {
                    "cart_id": string,"command": NonNullable<Json>,"created_at": string,"operation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cart_id": string,"command": NonNullable<Json>,"created_at"?: string,"operation_id": string
                  }
                  Update: {
                    "cart_id"?: string,"command"?: NonNullable<Json>,"created_at"?: string,"operation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cart_command_receipts_cart_id_fkey"
      columns: ["cart_id"]
isOneToOne: false
      referencedRelation: "carts"
      referencedColumns: ["id"]
    }
                  ]
                },"cart_items": {
                  Row: {
                    "acknowledged_paise": number | null,"cart_id": string,"created_at": string,"quantity": number,"updated_at": string,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acknowledged_paise"?: number | null,"cart_id": string,"created_at"?: string,"quantity": number,"updated_at"?: string,"variant_id": string
                  }
                  Update: {
                    "acknowledged_paise"?: number | null,"cart_id"?: string,"created_at"?: string,"quantity"?: number,"updated_at"?: string,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cart_items_cart_id_fkey"
      columns: ["cart_id"]
isOneToOne: false
      referencedRelation: "carts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cart_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"carts": {
                  Row: {
                    "created_at": string,"currency": string,"expires_at": string | null,"guest_scope_hash": string | null,"id": string,"legacy_imported": boolean,"profile_id": string | null,"status": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency"?: string,"expires_at"?: string | null,"guest_scope_hash"?: string | null,"id"?: string,"legacy_imported"?: boolean,"profile_id"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"currency"?: string,"expires_at"?: string | null,"guest_scope_hash"?: string | null,"id"?: string,"legacy_imported"?: boolean,"profile_id"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "carts_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"catalogue_revisions": {
                  Row: {
                    "changed_at": string,"domain": string,"revision": number,"scope": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"domain": string,"revision"?: number,"scope": string,"token"?: string
                  }
                  Update: {
                    "changed_at"?: string,"domain"?: string,"revision"?: number,"scope"?: string,"token"?: string
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"image_bucket": string | null,"image_path": string | null,"name": string,"slug": string,"sort_order": number,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"image_bucket"?: string | null,"image_path"?: string | null,"name": string,"slug": string,"sort_order"?: number,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"image_bucket"?: string | null,"image_path"?: string | null,"name"?: string,"slug"?: string,"sort_order"?: number,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"category_products": {
                  Row: {
                    "category_id": string,"product_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"product_id": string,"sort_order"?: number
                  }
                  Update: {
                    "category_id"?: string,"product_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "category_products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "category_products_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_cover_assets": {
                  Row: {
                    "actor_id": string | null,"alt": string | null,"bytes": number,"collection_id": string,"created_at": string,"height": number,"id": string,"object_path": string,"state": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"alt"?: string | null,"bytes": number,"collection_id": string,"created_at"?: string,"height": number,"id": string,"object_path": string,"state"?: string,"width": number
                  }
                  Update: {
                    "actor_id"?: string | null,"alt"?: string | null,"bytes"?: number,"collection_id"?: string,"created_at"?: string,"height"?: number,"id"?: string,"object_path"?: string,"state"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_cover_assets_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_products": {
                  Row: {
                    "collection_id": string,"product_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"product_id": string,"sort_order"?: number
                  }
                  Update: {
                    "collection_id"?: string,"product_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_products_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "collection_products_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"collections": {
                  Row: {
                    "created_at": string,"description": string | null,"featured": boolean,"id": string,"image_bucket": string | null,"image_path": string | null,"informational": boolean,"name": string,"seo_description": string | null,"seo_title": string | null,"slug": string,"sort_order": number,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"featured"?: boolean,"id"?: string,"image_bucket"?: string | null,"image_path"?: string | null,"informational"?: boolean,"name": string,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"sort_order"?: number,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"featured"?: boolean,"id"?: string,"image_bucket"?: string | null,"image_path"?: string | null,"informational"?: boolean,"name"?: string,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"sort_order"?: number,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"coupon_redemptions": {
                  Row: {
                    "coupon_id": string,"created_at": string,"discount_paise": number,"id": string,"identity_hash": string | null,"order_id": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "coupon_id": string,"created_at"?: string,"discount_paise": number,"id"?: string,"identity_hash"?: string | null,"order_id": string,"state"?: string
                  }
                  Update: {
                    "coupon_id"?: string,"created_at"?: string,"discount_paise"?: number,"id"?: string,"identity_hash"?: string | null,"order_id"?: string,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coupon_redemptions_coupon_id_fkey"
      columns: ["coupon_id"]
isOneToOne: false
      referencedRelation: "coupons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coupon_redemptions_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"coupons": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"eligible_rules": Json | null,"ends_at": string | null,"id": string,"max_discount_paise": number | null,"minimum_subtotal_paise": number | null,"per_customer_limit": number | null,"starts_at": string | null,"total_limit": number | null,"type": string,"updated_at": string,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"eligible_rules"?: Json | null,"ends_at"?: string | null,"id"?: string,"max_discount_paise"?: number | null,"minimum_subtotal_paise"?: number | null,"per_customer_limit"?: number | null,"starts_at"?: string | null,"total_limit"?: number | null,"type": string,"updated_at"?: string,"value": number
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"eligible_rules"?: Json | null,"ends_at"?: string | null,"id"?: string,"max_discount_paise"?: number | null,"minimum_subtotal_paise"?: number | null,"per_customer_limit"?: number | null,"starts_at"?: string | null,"total_limit"?: number | null,"type"?: string,"updated_at"?: string,"value"?: number
                  }
                  Relationships: [
                    
                  ]
                },"delivery_zones": {
                  Row: {
                    "active": boolean,"created_at": string,"cutoff": string | null,"id": string,"max_radius_km": number | null,"max_transit_days": number | null,"name": string,"operating_hours": Json | null,"pricing_policy": Json | null,"priority": number,"rules": Json | null,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"cutoff"?: string | null,"id"?: string,"max_radius_km"?: number | null,"max_transit_days"?: number | null,"name": string,"operating_hours"?: Json | null,"pricing_policy"?: Json | null,"priority"?: number,"rules"?: Json | null,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"cutoff"?: string | null,"id"?: string,"max_radius_km"?: number | null,"max_transit_days"?: number | null,"name"?: string,"operating_hours"?: Json | null,"pricing_policy"?: Json | null,"priority"?: number,"rules"?: Json | null,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"guest_checkout_receipts": {
                  Row: {
                    "action": string,"checkout_id": string,"command_digest": string,"operation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"checkout_id": string,"command_digest": string,"operation_id": string
                  }
                  Update: {
                    "action"?: string,"checkout_id"?: string,"command_digest"?: string,"operation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_checkout_receipts_checkout_id_fkey"
      columns: ["checkout_id"]
isOneToOne: false
      referencedRelation: "guest_checkouts"
      referencedColumns: ["id"]
    }
                  ]
                },"guest_checkouts": {
                  Row: {
                    "address": Json | null,"cart_id": string,"cart_version": number,"commercial": Json | null,"contact": Json | null,"correlation_id": string,"created_at": string,"expires_at": string,"hold_attempts": number,"id": string,"quotes": NonNullable<Json>,"reservation_id": string | null,"selected_quote": string | null,"status": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: Json | null,"cart_id": string,"cart_version": number,"commercial"?: Json | null,"contact"?: Json | null,"correlation_id": string,"created_at"?: string,"expires_at"?: string,"hold_attempts"?: number,"id"?: string,"quotes"?: NonNullable<Json>,"reservation_id"?: string | null,"selected_quote"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "address"?: Json | null,"cart_id"?: string,"cart_version"?: number,"commercial"?: Json | null,"contact"?: Json | null,"correlation_id"?: string,"created_at"?: string,"expires_at"?: string,"hold_attempts"?: number,"id"?: string,"quotes"?: NonNullable<Json>,"reservation_id"?: string | null,"selected_quote"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_checkouts_cart_id_fkey"
      columns: ["cart_id"]
isOneToOne: true
      referencedRelation: "carts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guest_checkouts_reservation_id_fkey"
      columns: ["reservation_id"]
isOneToOne: true
      referencedRelation: "stock_reservations"
      referencedColumns: ["id"]
    }
                  ]
                },"homepage_sections": {
                  Row: {
                    "created_at": string,"draft_payload": NonNullable<Json>,"enabled": boolean,"id": string,"published_at": string | null,"published_payload": Json | null,"sort_order": number,"type": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"draft_payload": NonNullable<Json>,"enabled"?: boolean,"id"?: string,"published_at"?: string | null,"published_payload"?: Json | null,"sort_order"?: number,"type": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"draft_payload"?: NonNullable<Json>,"enabled"?: boolean,"id"?: string,"published_at"?: string | null,"published_payload"?: Json | null,"sort_order"?: number,"type"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"integration_jobs": {
                  Row: {
                    "attempts": number,"created_at": string,"entity_id": string,"error_code": string | null,"id": string,"kind": string,"leased_until": string | null,"next_attempt_at": string,"operation_key": string,"payload": Json | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"entity_id": string,"error_code"?: string | null,"id"?: string,"kind": string,"leased_until"?: string | null,"next_attempt_at"?: string,"operation_key": string,"payload"?: Json | null,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"entity_id"?: string,"error_code"?: string | null,"id"?: string,"kind"?: string,"leased_until"?: string | null,"next_attempt_at"?: string,"operation_key"?: string,"payload"?: Json | null,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"inventory": {
                  Row: {
                    "low_stock_threshold": number | null,"on_hand": number,"reserved": number,"updated_at": string,"variant_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "low_stock_threshold"?: number | null,"on_hand": number,"reserved"?: number,"updated_at"?: string,"variant_id": string,"version"?: number
                  }
                  Update: {
                    "low_stock_threshold"?: number | null,"on_hand"?: number,"reserved"?: number,"updated_at"?: string,"variant_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"inventory_counts": {
                  Row: {
                    "actor_id": string | null,"balance_version": number,"correlation_id": string,"counted": number,"created_at": string,"id": string,"movement_id": string | null,"notes": string,"pool_product_id": string,"receipt": NonNullable<Json>,"recorded": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"balance_version": number,"correlation_id": string,"counted": number,"created_at"?: string,"id": string,"movement_id"?: string | null,"notes": string,"pool_product_id": string,"receipt": NonNullable<Json>,"recorded": number
                  }
                  Update: {
                    "actor_id"?: string | null,"balance_version"?: number,"correlation_id"?: string,"counted"?: number,"created_at"?: string,"id"?: string,"movement_id"?: string | null,"notes"?: string,"pool_product_id"?: string,"receipt"?: NonNullable<Json>,"recorded"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_counts_movement_id_fkey"
      columns: ["movement_id"]
isOneToOne: true
      referencedRelation: "inventory_movements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_counts_pool_product_id_fkey"
      columns: ["pool_product_id"]
isOneToOne: false
      referencedRelation: "inventory_pools"
      referencedColumns: ["product_id"]
    }
                  ]
                },"inventory_movements": {
                  Row: {
                    "actor_id": string | null,"command": Json | null,"corrects_movement_id": string | null,"correlation_id": string | null,"created_at": string,"delta_on_hand": number,"delta_reserved": number,"event_key": string,"id": string,"movement_type": string | null,"operation_notes": string | null,"order_id": string | null,"pool_operation": string | null,"pool_product_id": string | null,"reason": string,"receipt": Json | null,"reservation_id": string | null,"structured_request": Json | null,"variant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"command"?: Json | null,"corrects_movement_id"?: string | null,"correlation_id"?: string | null,"created_at"?: string,"delta_on_hand": number,"delta_reserved": number,"event_key": string,"id"?: string,"movement_type"?: string | null,"operation_notes"?: string | null,"order_id"?: string | null,"pool_operation"?: string | null,"pool_product_id"?: string | null,"reason": string,"receipt"?: Json | null,"reservation_id"?: string | null,"structured_request"?: Json | null,"variant_id"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"command"?: Json | null,"corrects_movement_id"?: string | null,"correlation_id"?: string | null,"created_at"?: string,"delta_on_hand"?: number,"delta_reserved"?: number,"event_key"?: string,"id"?: string,"movement_type"?: string | null,"operation_notes"?: string | null,"order_id"?: string | null,"pool_operation"?: string | null,"pool_product_id"?: string | null,"reason"?: string,"receipt"?: Json | null,"reservation_id"?: string | null,"structured_request"?: Json | null,"variant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_movements_corrects_movement_id_fkey"
      columns: ["corrects_movement_id"]
isOneToOne: false
      referencedRelation: "inventory_movements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_pool_product_id_fkey"
      columns: ["pool_product_id"]
isOneToOne: false
      referencedRelation: "inventory_pools"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "inventory_movements_reservation_id_fkey"
      columns: ["reservation_id"]
isOneToOne: false
      referencedRelation: "stock_reservations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"inventory_pools": {
                  Row: {
                    "held_pieces": number,"low_stock_threshold": number | null,"on_hand": number,"product_id": string,"reconciliation_required": boolean,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "held_pieces"?: number,"low_stock_threshold"?: number | null,"on_hand": number,"product_id": string,"reconciliation_required"?: boolean,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "held_pieces"?: number,"low_stock_threshold"?: number | null,"on_hand"?: number,"product_id"?: string,"reconciliation_required"?: boolean,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_pools_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"media_assets": {
                  Row: {
                    "actor_id": string | null,"bytes": number,"created_at": string,"height": number,"id": string,"object_path": string,"previous_asset_id": string | null,"product_id": string,"replace_image_id": string | null,"state": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"bytes": number,"created_at"?: string,"height": number,"id": string,"object_path": string,"previous_asset_id"?: string | null,"product_id": string,"replace_image_id"?: string | null,"state"?: string,"width": number
                  }
                  Update: {
                    "actor_id"?: string | null,"bytes"?: number,"created_at"?: string,"height"?: number,"id"?: string,"object_path"?: string,"previous_asset_id"?: string | null,"product_id"?: string,"replace_image_id"?: string | null,"state"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "media_assets_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_outbox": {
                  Row: {
                    "attempts": number,"channel": string,"created_at": string,"dedupe_key": string,"error_code": string | null,"event_type": string,"id": string,"leased_until": string | null,"next_attempt_at": string,"order_id": string | null,"provider_message_id": string | null,"recipient": string,"status": string,"template_data": Json | null,"template_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": string,"created_at"?: string,"dedupe_key": string,"error_code"?: string | null,"event_type": string,"id"?: string,"leased_until"?: string | null,"next_attempt_at"?: string,"order_id"?: string | null,"provider_message_id"?: string | null,"recipient": string,"status"?: string,"template_data"?: Json | null,"template_key": string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: string,"created_at"?: string,"dedupe_key"?: string,"error_code"?: string | null,"event_type"?: string,"id"?: string,"leased_until"?: string | null,"next_attempt_at"?: string,"order_id"?: string | null,"provider_message_id"?: string | null,"recipient"?: string,"status"?: string,"template_data"?: Json | null,"template_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_outbox_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"order_access_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"last_used_at": string | null,"order_id": string,"revoked_at": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"last_used_at"?: string | null,"order_id": string,"revoked_at"?: string | null,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"last_used_at"?: string | null,"order_id"?: string,"revoked_at"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_access_tokens_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "created_at": string,"id": string,"line_discount_paise": number | null,"line_subtotal_paise": number,"line_tax_paise": number | null,"line_total_paise": number | null,"order_id": string,"packaged_dimensions": Json | null,"piece_count": number,"product_facts": Json | null,"product_name_snapshot": string,"quantity": number,"sku_snapshot": string,"tax_inclusive": boolean | null,"unit_price_paise": number,"variant_id": string,"variant_name_snapshot": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"line_discount_paise"?: number | null,"line_subtotal_paise": number,"line_tax_paise"?: number | null,"line_total_paise"?: number | null,"order_id": string,"packaged_dimensions"?: Json | null,"piece_count": number,"product_facts"?: Json | null,"product_name_snapshot": string,"quantity": number,"sku_snapshot": string,"tax_inclusive"?: boolean | null,"unit_price_paise": number,"variant_id": string,"variant_name_snapshot": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"line_discount_paise"?: number | null,"line_subtotal_paise"?: number,"line_tax_paise"?: number | null,"line_total_paise"?: number | null,"order_id"?: string,"packaged_dimensions"?: Json | null,"piece_count"?: number,"product_facts"?: Json | null,"product_name_snapshot"?: string,"quantity"?: number,"sku_snapshot"?: string,"tax_inclusive"?: boolean | null,"unit_price_paise"?: number,"variant_id"?: string,"variant_name_snapshot"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"order_status_history": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"event_key": string,"from_status": string | null,"id": string,"order_id": string,"reason": string | null,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"event_key": string,"from_status"?: string | null,"id"?: string,"order_id": string,"reason"?: string | null,"to_status": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"event_key"?: string,"from_status"?: string | null,"id"?: string,"order_id"?: string,"reason"?: string | null,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_status_history_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "address_snapshot": Json | null,"checkout_id": string | null,"confirmed_at": string | null,"contact_email": string | null,"contact_name": string | null,"contact_phone": string | null,"created_at": string,"currency": string,"delivery_method": string | null,"delivery_snapshot": Json | null,"discount_paise": number | null,"id": string,"idempotency_key": string,"idempotency_scope": string,"policy_version": string | null,"profile_id": string | null,"promised_ready_at": string | null,"public_ref": string,"quote_id": string | null,"request_hash": string,"reserved_until": string | null,"selected_provider": string | null,"shipping_paise": number | null,"simulated": boolean,"status": string,"subtotal_paise": number | null,"tax_inclusive": boolean | null,"tax_paise": number | null,"total_paise": number | null,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "address_snapshot"?: Json | null,"checkout_id"?: string | null,"confirmed_at"?: string | null,"contact_email"?: string | null,"contact_name"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"currency"?: string,"delivery_method"?: string | null,"delivery_snapshot"?: Json | null,"discount_paise"?: number | null,"id"?: string,"idempotency_key": string,"idempotency_scope": string,"policy_version"?: string | null,"profile_id"?: string | null,"promised_ready_at"?: string | null,"public_ref": string,"quote_id"?: string | null,"request_hash": string,"reserved_until"?: string | null,"selected_provider"?: string | null,"shipping_paise"?: number | null,"simulated"?: boolean,"status"?: string,"subtotal_paise"?: number | null,"tax_inclusive"?: boolean | null,"tax_paise"?: number | null,"total_paise"?: number | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "address_snapshot"?: Json | null,"checkout_id"?: string | null,"confirmed_at"?: string | null,"contact_email"?: string | null,"contact_name"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"currency"?: string,"delivery_method"?: string | null,"delivery_snapshot"?: Json | null,"discount_paise"?: number | null,"id"?: string,"idempotency_key"?: string,"idempotency_scope"?: string,"policy_version"?: string | null,"profile_id"?: string | null,"promised_ready_at"?: string | null,"public_ref"?: string,"quote_id"?: string | null,"request_hash"?: string,"reserved_until"?: string | null,"selected_provider"?: string | null,"shipping_paise"?: number | null,"simulated"?: boolean,"status"?: string,"subtotal_paise"?: number | null,"tax_inclusive"?: boolean | null,"tax_paise"?: number | null,"total_paise"?: number | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_checkout_id_fkey"
      columns: ["checkout_id"]
isOneToOne: true
      referencedRelation: "guest_checkouts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "shipping_quotes"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_orders": {
                  Row: {
                    "amount_paise": number,"created_at": string,"currency": string,"id": string,"operation_key": string,"order_id": string,"provider": string,"provider_order_id": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"currency"?: string,"id"?: string,"operation_key": string,"order_id": string,"provider": string,"provider_order_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"currency"?: string,"id"?: string,"operation_key"?: string,"order_id"?: string,"provider"?: string,"provider_order_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_orders_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"captured_at": string | null,"created_at": string,"currency": string,"id": string,"order_id": string,"payment_order_id": string,"provider": string,"provider_error_code": string | null,"provider_payment_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"captured_at"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"order_id": string,"payment_order_id": string,"provider": string,"provider_error_code"?: string | null,"provider_payment_id": string,"status": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"captured_at"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"order_id"?: string,"payment_order_id"?: string,"provider"?: string,"provider_error_code"?: string | null,"provider_payment_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_payment_order_id_order_id_provider_fkey"
      columns: ["payment_order_id","order_id","provider"]
isOneToOne: false
      referencedRelation: "payment_orders"
      referencedColumns: ["id","order_id","provider"]
    }
                  ]
                },"policy_documents": {
                  Row: {
                    "active": boolean,"content": string,"created_at": string,"id": string,"published_at": string | null,"type": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"content": string,"created_at"?: string,"id"?: string,"published_at"?: string | null,"type": string,"version": number
                  }
                  Update: {
                    "active"?: boolean,"content"?: string,"created_at"?: string,"id"?: string,"published_at"?: string | null,"type"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"product_images": {
                  Row: {
                    "alt_text": string | null,"archived_at": string | null,"bucket": string,"created_at": string,"height": number | null,"id": string,"is_primary": boolean,"media_asset_id": string | null,"object_path": string,"product_id": string,"published": boolean,"sort_order": number,"updated_at": string,"variant_id": string | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_text"?: string | null,"archived_at"?: string | null,"bucket": string,"created_at"?: string,"height"?: number | null,"id"?: string,"is_primary"?: boolean,"media_asset_id"?: string | null,"object_path": string,"product_id": string,"published"?: boolean,"sort_order"?: number,"updated_at"?: string,"variant_id"?: string | null,"width"?: number | null
                  }
                  Update: {
                    "alt_text"?: string | null,"archived_at"?: string | null,"bucket"?: string,"created_at"?: string,"height"?: number | null,"id"?: string,"is_primary"?: boolean,"media_asset_id"?: string | null,"object_path"?: string,"product_id"?: string,"published"?: boolean,"sort_order"?: number,"updated_at"?: string,"variant_id"?: string | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_image_media_product"
      columns: ["media_asset_id","product_id"]
isOneToOne: false
      referencedRelation: "media_assets"
      referencedColumns: ["id","product_id"]
    },{
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_images_variant_id_product_id_fkey"
      columns: ["variant_id","product_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id","product_id"]
    }
                  ]
                },"product_variants": {
                  Row: {
                    "active": boolean,"archived_at": string | null,"compare_at_paise": number | null,"created_at": string,"currency": string,"display_position": number | null,"flavour": string | null,"fulfilment_type": string | null,"height_mm": number | null,"id": string,"identity_locked": boolean,"length_mm": number | null,"name": string,"net_weight_g": number | null,"packaged_weight_g": number | null,"piece_count": number,"prep_minutes": number | null,"price_paise": number | null,"product_id": string,"sales_suspended": boolean,"sku": string,"tax_class": string | null,"updated_at": string,"width_mm": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"archived_at"?: string | null,"compare_at_paise"?: number | null,"created_at"?: string,"currency"?: string,"display_position"?: number | null,"flavour"?: string | null,"fulfilment_type"?: string | null,"height_mm"?: number | null,"id"?: string,"identity_locked"?: boolean,"length_mm"?: number | null,"name": string,"net_weight_g"?: number | null,"packaged_weight_g"?: number | null,"piece_count": number,"prep_minutes"?: number | null,"price_paise"?: number | null,"product_id": string,"sales_suspended"?: boolean,"sku": string,"tax_class"?: string | null,"updated_at"?: string,"width_mm"?: number | null
                  }
                  Update: {
                    "active"?: boolean,"archived_at"?: string | null,"compare_at_paise"?: number | null,"created_at"?: string,"currency"?: string,"display_position"?: number | null,"flavour"?: string | null,"fulfilment_type"?: string | null,"height_mm"?: number | null,"id"?: string,"identity_locked"?: boolean,"length_mm"?: number | null,"name"?: string,"net_weight_g"?: number | null,"packaged_weight_g"?: number | null,"piece_count"?: number,"prep_minutes"?: number | null,"price_paise"?: number | null,"product_id"?: string,"sales_suspended"?: boolean,"sku"?: string,"tax_class"?: string | null,"updated_at"?: string,"width_mm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"production_capacity": {
                  Row: {
                    "business_date": string,"committed": number,"created_at": string,"id": string,"reserved": number,"unit_capacity": number,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_date": string,"committed"?: number,"created_at"?: string,"id"?: string,"reserved"?: number,"unit_capacity": number,"variant_id": string
                  }
                  Update: {
                    "business_date"?: string,"committed"?: number,"created_at"?: string,"id"?: string,"reserved"?: number,"unit_capacity"?: number,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_capacity_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "alcohol_content": string | null,"allergens": (string)[] | null,"composition": string | null,"created_at": string,"description": string | null,"featured": boolean,"id": string,"ingredients": (string)[] | null,"local_enabled": boolean | null,"name": string,"national_enabled": boolean | null,"nutrition": Json | null,"packaging": string | null,"sales_suspended": boolean,"seo_description": string | null,"seo_title": string | null,"shelf_life_days": number | null,"slug": string,"sort_order": number,"status": string,"storage_instructions": string | null,"updated_at": string,"version": number,"catalogue_is_available": boolean | null
                  }
                  ComputedFields: "catalogue_is_available"
                  Insert: {
                    "alcohol_content"?: string | null,"allergens"?: (string)[] | null,"composition"?: string | null,"created_at"?: string,"description"?: string | null,"featured"?: boolean,"id"?: string,"ingredients"?: (string)[] | null,"local_enabled"?: boolean | null,"name": string,"national_enabled"?: boolean | null,"nutrition"?: Json | null,"packaging"?: string | null,"sales_suspended"?: boolean,"seo_description"?: string | null,"seo_title"?: string | null,"shelf_life_days"?: number | null,"slug": string,"sort_order"?: number,"status"?: string,"storage_instructions"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "alcohol_content"?: string | null,"allergens"?: (string)[] | null,"composition"?: string | null,"created_at"?: string,"description"?: string | null,"featured"?: boolean,"id"?: string,"ingredients"?: (string)[] | null,"local_enabled"?: boolean | null,"name"?: string,"national_enabled"?: boolean | null,"nutrition"?: Json | null,"packaging"?: string | null,"sales_suspended"?: boolean,"seo_description"?: string | null,"seo_title"?: string | null,"shelf_life_days"?: number | null,"slug"?: string,"sort_order"?: number,"status"?: string,"storage_instructions"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "email": string | null,"id": string,"name": string | null,"phone": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "email"?: string | null,"id": string,"name"?: string | null,"phone"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "email"?: string | null,"id"?: string,"name"?: string | null,"phone"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"refunds": {
                  Row: {
                    "amount_paise": number,"created_at": string,"currency": string,"id": string,"initiated_by": string | null,"operation_key": string,"order_id": string,"payment_id": string,"provider": string,"provider_refund_id": string | null,"reason": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"currency"?: string,"id"?: string,"initiated_by"?: string | null,"operation_key": string,"order_id": string,"payment_id": string,"provider": string,"provider_refund_id"?: string | null,"reason": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"currency"?: string,"id"?: string,"initiated_by"?: string | null,"operation_key"?: string,"order_id"?: string,"payment_id"?: string,"provider"?: string,"provider_refund_id"?: string | null,"reason"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_payment_id_order_id_provider_fkey"
      columns: ["payment_id","order_id","provider"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id","order_id","provider"]
    }
                  ]
                },"reservation_processor_issues": {
                  Row: {
                    "attempts": number,"category": string,"detected_at": string,"id": string,"last_run_id": string,"reservation_id": string,"retry_at": string | null,"state": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"category": string,"detected_at"?: string,"id"?: string,"last_run_id": string,"reservation_id": string,"retry_at"?: string | null,"state": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"category"?: string,"detected_at"?: string,"id"?: string,"last_run_id"?: string,"reservation_id"?: string,"retry_at"?: string | null,"state"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reservation_processor_issues_last_run_id_fkey"
      columns: ["last_run_id"]
isOneToOne: false
      referencedRelation: "reservation_processor_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reservation_processor_issues_reservation_id_fkey"
      columns: ["reservation_id"]
isOneToOne: true
      referencedRelation: "stock_reservations"
      referencedColumns: ["id"]
    }
                  ]
                },"reservation_processor_runs": {
                  Row: {
                    "busy": boolean,"examined": number,"failed": number,"finished_at": string | null,"flagged": number,"id": string,"released": number,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "busy"?: boolean,"examined"?: number,"failed"?: number,"finished_at"?: string | null,"flagged"?: number,"id": string,"released"?: number,"started_at"?: string
                  }
                  Update: {
                    "busy"?: boolean,"examined"?: number,"failed"?: number,"finished_at"?: string | null,"flagged"?: number,"id"?: string,"released"?: number,"started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shipment_events": {
                  Row: {
                    "created_at": string,"id": string,"normalized_status": string,"observed_at": string,"provider_event_key": string,"public_description": string | null,"raw_status": string,"received_at": string,"shipment_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"normalized_status": string,"observed_at": string,"provider_event_key": string,"public_description"?: string | null,"raw_status": string,"received_at"?: string,"shipment_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"normalized_status"?: string,"observed_at"?: string,"provider_event_key"?: string,"public_description"?: string | null,"raw_status"?: string,"received_at"?: string,"shipment_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_events_shipment_id_fkey"
      columns: ["shipment_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id"]
    }
                  ]
                },"shipments": {
                  Row: {
                    "actual_fee_paise": number | null,"address_snapshot": Json | null,"awb": string | null,"booked_at": string | null,"courier_name": string | null,"created_at": string,"currency": string,"delivered_at": string | null,"delivery_eta": string | null,"failure_reason": string | null,"id": string,"method": string,"operation_key": string,"order_id": string,"provider": string,"provider_order_ref": string | null,"provider_shipment_id": string | null,"shipping_fee_snapshot_paise": number,"status": string,"tracking_url": string | null,"updated_at": string,"zone_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_fee_paise"?: number | null,"address_snapshot"?: Json | null,"awb"?: string | null,"booked_at"?: string | null,"courier_name"?: string | null,"created_at"?: string,"currency"?: string,"delivered_at"?: string | null,"delivery_eta"?: string | null,"failure_reason"?: string | null,"id"?: string,"method": string,"operation_key": string,"order_id": string,"provider": string,"provider_order_ref"?: string | null,"provider_shipment_id"?: string | null,"shipping_fee_snapshot_paise": number,"status"?: string,"tracking_url"?: string | null,"updated_at"?: string,"zone_id"?: string | null
                  }
                  Update: {
                    "actual_fee_paise"?: number | null,"address_snapshot"?: Json | null,"awb"?: string | null,"booked_at"?: string | null,"courier_name"?: string | null,"created_at"?: string,"currency"?: string,"delivered_at"?: string | null,"delivery_eta"?: string | null,"failure_reason"?: string | null,"id"?: string,"method"?: string,"operation_key"?: string,"order_id"?: string,"provider"?: string,"provider_order_ref"?: string | null,"provider_shipment_id"?: string | null,"shipping_fee_snapshot_paise"?: number,"status"?: string,"tracking_url"?: string | null,"updated_at"?: string,"zone_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipments_zone_id_fkey"
      columns: ["zone_id"]
isOneToOne: false
      referencedRelation: "delivery_zones"
      referencedColumns: ["id"]
    }
                  ]
                },"shipping_quotes": {
                  Row: {
                    "address_hash": string,"cart_hash": string,"created_at": string,"currency": string,"details": Json | null,"estimated_date": string | null,"eta_max": number | null,"eta_min": number | null,"expires_at": string,"fee_paise": number,"id": string,"identity_scope_hash": string,"method": string,"provider": string,"provider_quote_ref": string | null,"rules_version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address_hash": string,"cart_hash": string,"created_at"?: string,"currency"?: string,"details"?: Json | null,"estimated_date"?: string | null,"eta_max"?: number | null,"eta_min"?: number | null,"expires_at": string,"fee_paise": number,"id"?: string,"identity_scope_hash": string,"method": string,"provider": string,"provider_quote_ref"?: string | null,"rules_version": string
                  }
                  Update: {
                    "address_hash"?: string,"cart_hash"?: string,"created_at"?: string,"currency"?: string,"details"?: Json | null,"estimated_date"?: string | null,"eta_max"?: number | null,"eta_min"?: number | null,"expires_at"?: string,"fee_paise"?: number,"id"?: string,"identity_scope_hash"?: string,"method"?: string,"provider"?: string,"provider_quote_ref"?: string | null,"rules_version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"site_settings": {
                  Row: {
                    "key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>,"version"?: number
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"staff_invitations": {
                  Row: {
                    "created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"role": string,"status": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"role": string,"status"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"role"?: string,"status"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"staff_members": {
                  Row: {
                    "active": boolean,"finance_allowed": boolean,"invited_by": string | null,"refund_allowed": boolean,"role": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"finance_allowed"?: boolean,"invited_by"?: string | null,"refund_allowed"?: boolean,"role": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"finance_allowed"?: boolean,"invited_by"?: string | null,"refund_allowed"?: boolean,"role"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stock_reservation_allocations": {
                  Row: {
                    "pieces": number,"pool_product_id": string,"reservation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "pieces": number,"pool_product_id": string,"reservation_id": string
                  }
                  Update: {
                    "pieces"?: number,"pool_product_id"?: string,"reservation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_reservation_allocations_pool_product_id_fkey"
      columns: ["pool_product_id"]
isOneToOne: false
      referencedRelation: "inventory_pools"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "stock_reservation_allocations_reservation_id_fkey"
      columns: ["reservation_id"]
isOneToOne: false
      referencedRelation: "stock_reservations"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_reservation_events": {
                  Row: {
                    "correlation_id": string,"created_at": string,"id": string,"operation": string,"operation_key": string,"reason": string,"receipt": NonNullable<Json>,"reservation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "correlation_id": string,"created_at"?: string,"id"?: string,"operation": string,"operation_key": string,"reason": string,"receipt": NonNullable<Json>,"reservation_id": string
                  }
                  Update: {
                    "correlation_id"?: string,"created_at"?: string,"id"?: string,"operation"?: string,"operation_key"?: string,"reason"?: string,"receipt"?: NonNullable<Json>,"reservation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_reservation_events_reservation_id_fkey"
      columns: ["reservation_id"]
isOneToOne: false
      referencedRelation: "stock_reservations"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_reservation_lines": {
                  Row: {
                    "currency": string,"pack_pieces": number,"pack_quantity": number,"product_id": string,"product_name": string,"reservation_id": string,"subtotal_paise": number,"unit_paise": number,"variant_id": string,"variant_version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "currency"?: string,"pack_pieces": number,"pack_quantity": number,"product_id": string,"product_name": string,"reservation_id": string,"subtotal_paise": number,"unit_paise": number,"variant_id": string,"variant_version": string
                  }
                  Update: {
                    "currency"?: string,"pack_pieces"?: number,"pack_quantity"?: number,"product_id"?: string,"product_name"?: string,"reservation_id"?: string,"subtotal_paise"?: number,"unit_paise"?: number,"variant_id"?: string,"variant_version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_reservation_lines_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_reservation_lines_reservation_id_fkey"
      columns: ["reservation_id"]
isOneToOne: false
      referencedRelation: "stock_reservations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_reservation_lines_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_reservations": {
                  Row: {
                    "capacity_id": string | null,"checkout_scope": string | null,"created_at": string,"expires_at": string,"id": string,"order_id": string | null,"qty": number | null,"reconciliation_required": boolean,"request_key": string | null,"request_lines": Json | null,"status": string,"updated_at": string,"variant_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity_id"?: string | null,"checkout_scope"?: string | null,"created_at"?: string,"expires_at": string,"id"?: string,"order_id"?: string | null,"qty"?: number | null,"reconciliation_required"?: boolean,"request_key"?: string | null,"request_lines"?: Json | null,"status"?: string,"updated_at"?: string,"variant_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "capacity_id"?: string | null,"checkout_scope"?: string | null,"created_at"?: string,"expires_at"?: string,"id"?: string,"order_id"?: string | null,"qty"?: number | null,"reconciliation_required"?: boolean,"request_key"?: string | null,"request_lines"?: Json | null,"status"?: string,"updated_at"?: string,"variant_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_reservations_capacity_id_variant_id_fkey"
      columns: ["capacity_id","variant_id"]
isOneToOne: false
      referencedRelation: "production_capacity"
      referencedColumns: ["id","variant_id"]
    },{
      foreignKeyName: "stock_reservations_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_reservations_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_events": {
                  Row: {
                    "attempts": number,"created_at": string,"external_event_key": string,"id": string,"last_error": string | null,"leased_until": string | null,"next_attempt_at": string | null,"payload_hash": string,"processed_at": string | null,"provider": string,"received_at": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"external_event_key": string,"id"?: string,"last_error"?: string | null,"leased_until"?: string | null,"next_attempt_at"?: string | null,"payload_hash": string,"processed_at"?: string | null,"provider": string,"received_at"?: string,"state"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"external_event_key"?: string,"id"?: string,"last_error"?: string | null,"leased_until"?: string | null,"next_attempt_at"?: string | null,"payload_hash"?: string,"processed_at"?: string | null,"provider"?: string,"received_at"?: string,"state"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "catalogue_add_members":
{ Args: { "actor": string,"args": Json,"correlation": string,"kind": string,"target": string }; Returns: string
                           },
"catalogue_available_ids":
{ Args: { "category_key"?: string,"collection_key"?: string,"featured_only"?: boolean,"max_price"?: number,"min_price"?: number,"pack_size"?: number,"required_state": string,"skip_count"?: number,"sort_mode"?: string,"take_count"?: number,"term"?: string }; Returns: {
              "product_id": string
            }[]
                           },
"catalogue_collection_display_ids":
{ Args: { "category_key"?: string,"group_id": string,"max_price"?: number,"min_price"?: number,"pack_size"?: number,"skip_count"?: number,"take_count"?: number,"term"?: string }; Returns: {
              "product_id": string
            }[]
                           },
"catalogue_command":
{ Args: { "actor": string,"args": Json,"correlation": string,"operation": string,"target": string }; Returns: string
                           },
"catalogue_is_available":
{ Args: { "p": Omit<Database["public"]['Tables']["products"]['Row'], Database["public"]['Tables']["products"]['ComputedFields']> }; Returns: boolean
                           },
"catalogue_lifecycle_command":
{ Args: { "actor": string,"args": Json,"correlation": string,"kind": string,"operation": string,"target": string }; Returns: Json
                           },
"catalogue_lifecycle_counts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"catalogue_pack_sizes":
{ Args: { "after_pieces": number,"page_size": number }; Returns: {
              "pieces": number
            }[]
                           },
"catalogue_public_availability":
{ Args: { "product_ids": (string)[] }; Returns: {
              "state": string,"variant_id": string
            }[]
                           },
"catalogue_public_revision":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"catalogue_readiness":
{ Args: { "kind": string,"target": string }; Returns: Json
                           },
"catalogue_shared_stock_shortage":
{ Args: { "demands": Json }; Returns: boolean
                           },
"catalogue_staff_revision":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"catalogue_variant_command":
{ Args: { "actor": string,"args": Json,"correlation": string,"operation": string,"target": string }; Returns: string
                           },
"catalogue_variant_state":
{ Args: { "i": Omit<Database["public"]['Tables']["inventory"]['Row'], Database["public"]['Tables']["inventory"]['ComputedFields']>,"p": Omit<Database["public"]['Tables']["products"]['Row'], Database["public"]['Tables']["products"]['ComputedFields']>,"v": Omit<Database["public"]['Tables']["product_variants"]['Row'], Database["public"]['Tables']["product_variants"]['ComputedFields']> }; Returns: string
                           },
"collection_cover_command":
{ Args: { "actor": string,"args": Json,"correlation": string,"operation": string,"target": string }; Returns: string
                           },
"guest_cart_command":
{ Args: { "command": Json,"scope_hash": string }; Returns: Json
                           },
"guest_cart_view":
{ Args: { "scope_hash": string }; Returns: Json
                           },
"guest_checkout_command":
{ Args: { "command": Json,"correlation": string,"scope_hash": string }; Returns: Json
                           },
"guest_local_order":
{ Args: { "command": Json,"correlation": string,"scope_hash": string }; Returns: Json
                           },
"inventory_integrity":
{ Args: { "target": string }; Returns: Json
                           },
"inventory_operational_command":
{ Args: { "actor": string,"command": Json,"correlation": string,"target": string }; Returns: Json
                           },
"inventory_period_summary":
{ Args: { "from_date"?: string,"target": string,"to_date"?: string }; Returns: Json
                           },
"inventory_pool_command":
{ Args: { "actor": string,"correlation": string,"event": string,"expected": number,"operation": string,"quantity": number,"reason_text": string,"target": string,"threshold": number }; Returns: Json
                           },
"local_order_cancel":
{ Args: { "actor": string,"correlation": string,"expected_version": number,"operation": string,"target": string }; Returns: Json
                           },
"local_order_view":
{ Args: { "private_details": boolean,"target": string }; Returns: Json
                           },
"process_reservation_expiry":
{ Args: { "batch_size": number,"run_id": string }; Returns: Json
                           },
"product_media_command":
{ Args: { "actor": string,"args": Json,"correlation": string,"operation": string,"product": string }; Returns: string
                           },
"reservation_processor_backlog":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"shared_stock_reservation_create":
{ Args: { "correlation": string,"lines": Json,"operation_key": string,"trusted_checkout": string,"ttl_seconds"?: number }; Returns: Json
                           },
"shared_stock_reservation_transition":
{ Args: { "action": string,"correlation": string,"event_key": string,"evidence": string,"target": string,"trusted_checkout": string }; Returns: Json
                           },
"staff_accept_invitation":
{ Args: { "actor": string,"correlation_id": string,"verified_email": string }; Returns: undefined
                           },
"staff_change":
{ Args: { "action": string,"actor": string,"new_role": string,"request_id": string,"target": string }; Returns: undefined
                           },
"staff_has_permission":
{ Args: { "permission": string }; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
