-- M2.2 · commerce inventory

begin;

create table public.carts (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  profile_id uuid references public.profiles(id) on delete cascade,
  guest_scope_hash text,
  check ((profile_id is null) <> (guest_scope_hash is null)),
  status text not null default 'active' check (status in ('active','converted','expired','abandoned')),
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  primary key (cart_id,variant_id),
  updated_at timestamptz not null default now()
);

create table public.shipping_quotes (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  identity_scope_hash text not null,
  cart_hash text not null,
  address_hash text not null,
  method text not null,
  provider text not null,
  provider_quote_ref text,
  currency text not null default 'INR' check (currency = 'INR'),
  fee_paise bigint not null check (fee_paise between 0 and 9007199254740991),
  eta_min integer check (eta_min >= 0),
  eta_max integer check (eta_max >= eta_min and eta_max >= 0),
  estimated_date date,
  expires_at timestamptz not null check (expires_at > created_at),
  rules_version text not null,
  details jsonb
);

create table public.orders (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  public_ref text not null unique,
  profile_id uuid references public.profiles(id) on delete set null,
  quote_id uuid references public.shipping_quotes(id) on delete restrict,
  contact_email text,
  contact_phone text,
  address_snapshot jsonb,
  status text not null default 'draft' check (status in ('draft','pending_payment','confirmed','preparing','packed','dispatched','delivered','expired','cancelled','exception','delivery_failed','returned')),
  currency text not null default 'INR' check (currency = 'INR'),
  subtotal_paise bigint check (subtotal_paise between 0 and 9007199254740991),
  discount_paise bigint check (discount_paise between 0 and 9007199254740991),
  tax_paise bigint check (tax_paise between 0 and 9007199254740991),
  shipping_paise bigint check (shipping_paise between 0 and 9007199254740991),
  total_paise bigint check (total_paise between 0 and 9007199254740991),
  tax_inclusive boolean,
  delivery_method text,
  selected_provider text,
  promised_ready_at timestamptz,
  reserved_until timestamptz,
  confirmed_at timestamptz,
  policy_version text,
  idempotency_scope text not null,
  idempotency_key text not null,
  request_hash text not null,
  unique(idempotency_scope,idempotency_key),
  version bigint not null default 1 check (version > 0),
  check (discount_paise <= subtotal_paise),
  check (status = 'draft' or (
  num_nulls(subtotal_paise, discount_paise, tax_paise, shipping_paise, total_paise, tax_inclusive, contact_email, contact_phone, address_snapshot, policy_version) = 0
  and total_paise = subtotal_paise - discount_paise + shipping_paise + case when tax_inclusive then 0 else tax_paise end
  and jsonb_typeof(address_snapshot) = 'object'
)),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  sku_snapshot text not null,
  product_name_snapshot text not null,
  variant_name_snapshot text not null,
  piece_count integer not null check (piece_count > 0),
  quantity integer not null check (quantity > 0),
  unit_price_paise bigint not null check (unit_price_paise between 0 and 9007199254740991),
  line_subtotal_paise bigint not null check (line_subtotal_paise between 0 and 9007199254740991),
  line_discount_paise bigint not null check (line_discount_paise between 0 and 9007199254740991),
  line_tax_paise bigint not null check (line_tax_paise between 0 and 9007199254740991),
  line_total_paise bigint not null check (line_total_paise between 0 and 9007199254740991),
  tax_inclusive boolean not null,
  product_facts jsonb,
  packaged_dimensions jsonb,
  check (line_subtotal_paise = unit_price_paise::numeric * quantity and line_discount_paise <= line_subtotal_paise and line_total_paise = line_subtotal_paise - line_discount_paise + case when tax_inclusive then 0 else line_tax_paise end)
);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  from_status text,
  to_status text not null check (to_status in ('draft','pending_payment','confirmed','preparing','packed','dispatched','delivered','expired','cancelled','exception','delivery_failed','returned')),
  reason text,
  actor_id uuid references auth.users(id) on delete set null,
  event_key text not null unique
);

create table public.order_access_tokens (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  token_hash text not null unique,
  expires_at timestamptz not null check (expires_at > created_at),
  revoked_at timestamptz,
  last_used_at timestamptz
);

create table public.inventory (
  variant_id uuid primary key references public.product_variants(id) on delete restrict,
  on_hand integer not null check (on_hand >= 0),
  reserved integer not null default 0 check (reserved between 0 and on_hand),
  low_stock_threshold integer check (low_stock_threshold >= 0),
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now()
);

create table public.production_capacity (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  business_date date not null,
  unit_capacity integer not null check (unit_capacity >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  committed integer not null default 0 check (committed >= 0),
  check (reserved::bigint + committed <= unit_capacity),
  unique(variant_id,business_date),
  unique(id,variant_id)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  order_id uuid references public.orders(id) on delete restrict,
  delta_on_hand integer not null,
  delta_reserved integer not null,
  check (delta_on_hand <> 0 or delta_reserved <> 0),
  reason text not null,
  actor_id uuid references auth.users(id) on delete set null,
  event_key text not null unique
);

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  qty integer not null check (qty > 0),
  capacity_id uuid,
  foreign key (capacity_id,variant_id) references public.production_capacity(id,variant_id) on delete restrict,
  expires_at timestamptz not null check (expires_at > created_at),
  status text not null default 'active' check (status in ('active','committed','released','expired')),
  unique(order_id,variant_id)
);

create index carts_owner on public.carts(profile_id) where profile_id is not null;
create index carts_guest on public.carts(guest_scope_hash) where guest_scope_hash is not null;
create index orders_owner_history on public.orders(profile_id,created_at desc);
create index orders_queue on public.orders(status,created_at);
create index order_items_order on public.order_items(order_id);
create index order_status_timeline on public.order_status_history(order_id,created_at);
create index order_tokens_order on public.order_access_tokens(order_id);
create index reservations_expiry on public.stock_reservations(expires_at) where status='active';
create index inventory_history on public.inventory_movements(variant_id,created_at);


-- No browser grants or policies in this milestone.
alter table public.carts enable row level security;
revoke all on public.carts from public, anon, authenticated;
grant select, insert, update, delete on public.carts to service_role;
alter table public.cart_items enable row level security;
revoke all on public.cart_items from public, anon, authenticated;
grant select, insert, update, delete on public.cart_items to service_role;
alter table public.shipping_quotes enable row level security;
revoke all on public.shipping_quotes from public, anon, authenticated;
grant select, insert, update, delete on public.shipping_quotes to service_role;
alter table public.orders enable row level security;
revoke all on public.orders from public, anon, authenticated;
grant select, insert, update, delete on public.orders to service_role;
alter table public.order_items enable row level security;
revoke all on public.order_items from public, anon, authenticated;
grant select, insert, update, delete on public.order_items to service_role;
alter table public.order_status_history enable row level security;
revoke all on public.order_status_history from public, anon, authenticated;
grant select, insert, update, delete on public.order_status_history to service_role;
alter table public.order_access_tokens enable row level security;
revoke all on public.order_access_tokens from public, anon, authenticated;
grant select, insert, update, delete on public.order_access_tokens to service_role;
alter table public.inventory enable row level security;
revoke all on public.inventory from public, anon, authenticated;
grant select, insert, update, delete on public.inventory to service_role;
alter table public.production_capacity enable row level security;
revoke all on public.production_capacity from public, anon, authenticated;
grant select, insert, update, delete on public.production_capacity to service_role;
alter table public.inventory_movements enable row level security;
revoke all on public.inventory_movements from public, anon, authenticated;
grant select, insert, update, delete on public.inventory_movements to service_role;
alter table public.stock_reservations enable row level security;
revoke all on public.stock_reservations from public, anon, authenticated;
grant select, insert, update, delete on public.stock_reservations to service_role;

commit;
