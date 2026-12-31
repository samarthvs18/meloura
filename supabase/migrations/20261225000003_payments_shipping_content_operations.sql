-- M2.2 · payments shipping content operations

begin;

create table public.payment_orders (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null,
  provider_order_id text,
  unique(provider,provider_order_id),
  unique(id,order_id,provider),
  operation_key text not null unique,
  amount_paise bigint not null check (amount_paise between 0 and 9007199254740991),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'creating' check (status in ('creating','created','unknown','closed')),
  updated_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_order_id uuid not null,
  provider text not null,
  foreign key(payment_order_id,order_id,provider) references public.payment_orders(id,order_id,provider) on delete restrict,
  provider_payment_id text not null,
  unique(provider,provider_payment_id),
  unique(id,order_id,provider),
  amount_paise bigint not null check (amount_paise between 0 and 9007199254740991),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null check (status in ('authorized','captured','failed','reversed')),
  captured_at timestamptz,
  check(status <> 'captured' or captured_at is not null),
  provider_error_code text,
  updated_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  payment_id uuid not null,
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null,
  foreign key(payment_id,order_id,provider) references public.payments(id,order_id,provider) on delete restrict,
  provider_refund_id text,
  unique(provider,provider_refund_id),
  operation_key text not null unique,
  amount_paise bigint not null check (amount_paise between 0 and 9007199254740991),
  check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  reason text not null,
  initiated_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','processing','succeeded','failed','unknown')),
  updated_at timestamptz not null default now()
);

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  name text not null,
  type text not null check (type in ('local','national')),
  active boolean not null default false,
  priority integer not null default 0,
  rules jsonb,
  pricing_policy jsonb,
  operating_hours jsonb,
  cutoff time,
  max_radius_km numeric check (max_radius_km > 0),
  max_transit_days integer check (max_transit_days > 0),
  updated_at timestamptz not null default now()
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid not null references public.orders(id) on delete restrict,
  zone_id uuid references public.delivery_zones(id) on delete restrict,
  provider text not null,
  method text not null,
  provider_shipment_id text,
  unique(provider,provider_shipment_id),
  provider_order_ref text,
  awb text,
  tracking_url text,
  courier_name text,
  address_snapshot jsonb,
  shipping_fee_snapshot_paise bigint not null check (shipping_fee_snapshot_paise between 0 and 9007199254740991),
  actual_fee_paise bigint check (actual_fee_paise between 0 and 9007199254740991),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'not_booked' check (status in ('not_booked','booking_pending','booked','picked_up','in_transit','delivered','booking_unknown','failed','cancelled','delivery_failed','return_initiated','returned')),
  operation_key text not null unique,
  booked_at timestamptz,
  delivery_eta timestamptz,
  delivered_at timestamptz,
  failure_reason text,
  updated_at timestamptz not null default now()
);

create table public.shipment_events (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  shipment_id uuid not null references public.shipments(id) on delete restrict,
  provider_event_key text not null,
  unique(shipment_id,provider_event_key),
  observed_at timestamptz not null,
  received_at timestamptz not null default now(),
  raw_status text not null,
  normalized_status text not null check (normalized_status in ('not_booked','booking_pending','booked','picked_up','in_transit','delivered','booking_unknown','failed','cancelled','delivery_failed','return_initiated','returned')),
  public_description text
);

create table public.coupons (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  code text not null unique check (code <> '' and code = upper(code)),
  type text not null check (type in ('percent','fixed')),
  value bigint not null check (value between 0 and 9007199254740991),
  check(value > 0 and (type <> 'percent' or value <= 10000)),
  starts_at timestamptz,
  ends_at timestamptz,
  check (ends_at > starts_at),
  minimum_subtotal_paise bigint check (minimum_subtotal_paise between 0 and 9007199254740991),
  max_discount_paise bigint check (max_discount_paise between 0 and 9007199254740991),
  total_limit integer check(total_limit > 0),
  per_customer_limit integer check(per_customer_limit > 0),
  active boolean not null default false,
  eligible_rules jsonb,
  updated_at timestamptz not null default now()
);

create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  coupon_id uuid not null references public.coupons(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  unique(coupon_id,order_id),
  identity_hash text,
  discount_paise bigint not null check (discount_paise between 0 and 9007199254740991),
  state text not null default 'reserved' check (state in ('reserved','used','released'))
);

create table public.homepage_sections (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  type text not null check (type in ('hero','featured_collection','featured_products','story','announcement','gifting','footer','social')),
  sort_order integer not null default 0,
  enabled boolean not null default false,
  draft_payload jsonb not null check(jsonb_typeof(draft_payload)='object'),
  published_payload jsonb check(jsonb_typeof(published_payload)='object'),
  published_at timestamptz,
  check ((published_payload is null) = (published_at is null)),
  version bigint not null default 1 check(version > 0),
  updated_at timestamptz not null default now()
);

create table public.banners (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  title text not null,
  subtitle text,
  image_bucket text,
  image_path text,
  check ((image_bucket is null) = (image_path is null)),
  alt_text text,
  target_path text,
  starts_at timestamptz,
  ends_at timestamptz,
  check(ends_at > starts_at),
  enabled boolean not null default false,
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  key text primary key,
  value jsonb not null,
  version bigint not null default 1 check(version > 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.policy_documents (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  type text not null check (type in ('privacy','terms','shipping','returns')),
  version integer not null check (version > 0),
  unique(type,version),
  content text not null,
  published_at timestamptz,
  active boolean not null default false,
  check(not active or published_at is not null)
);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  provider text not null,
  external_event_key text not null,
  unique(provider,external_event_key),
  payload_hash text not null,
  received_at timestamptz not null default now(),
  state text not null default 'received' check (state in ('received','processing','processed','retry','dead')),
  attempts integer not null default 0 check(attempts >= 0),
  next_attempt_at timestamptz,
  processed_at timestamptz,
  last_error text,
  leased_until timestamptz
);

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  order_id uuid references public.orders(id) on delete restrict,
  event_type text not null,
  channel text not null,
  recipient text not null,
  template_key text not null,
  template_data jsonb,
  dedupe_key text not null unique,
  status text not null default 'pending' check (status in ('pending','sending','sent','retry','dead')),
  attempts integer not null default 0 check(attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  leased_until timestamptz,
  error_code text,
  provider_message_id text
);

create table public.integration_jobs (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  kind text not null,
  entity_id uuid not null,
  operation_key text not null unique,
  status text not null default 'pending' check (status in ('pending','running','succeeded','retry','unknown','dead')),
  attempts integer not null default 0 check(attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  leased_until timestamptz,
  error_code text,
  payload jsonb
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_type text not null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  reason text,
  before_data jsonb,
  after_data jsonb,
  request_id text not null
);

create index payment_orders_order on public.payment_orders(order_id);
create index payments_by_order on public.payments(order_id);
create index refunds_by_payment on public.refunds(payment_id);
create index shipments_order on public.shipments(order_id,status);
create unique index shipment_one_active on public.shipments(order_id) where status in ('booking_pending','booking_unknown','booked','picked_up','in_transit','return_initiated');
create index shipment_events_timeline on public.shipment_events(shipment_id,observed_at);
create index redemptions_customer on public.coupon_redemptions(coupon_id,identity_hash);
create unique index active_policy_revision on public.policy_documents(type) where active;
create index webhook_queue on public.webhook_events(state,next_attempt_at) where state in ('received','retry');
create index notification_queue on public.notification_outbox(status,next_attempt_at) where status in ('pending','retry');
create index integration_queue on public.integration_jobs(status,next_attempt_at) where status in ('pending','retry');
create index audit_entity_history on public.audit_logs(entity_type,entity_id,created_at desc);


-- No browser grants or policies in this milestone.
alter table public.payment_orders enable row level security;
revoke all on public.payment_orders from public, anon, authenticated;
grant select, insert, update, delete on public.payment_orders to service_role;
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select, insert, update, delete on public.payments to service_role;
alter table public.refunds enable row level security;
revoke all on public.refunds from public, anon, authenticated;
grant select, insert, update, delete on public.refunds to service_role;
alter table public.delivery_zones enable row level security;
revoke all on public.delivery_zones from public, anon, authenticated;
grant select, insert, update, delete on public.delivery_zones to service_role;
alter table public.shipments enable row level security;
revoke all on public.shipments from public, anon, authenticated;
grant select, insert, update, delete on public.shipments to service_role;
alter table public.shipment_events enable row level security;
revoke all on public.shipment_events from public, anon, authenticated;
grant select, insert, update, delete on public.shipment_events to service_role;
alter table public.coupons enable row level security;
revoke all on public.coupons from public, anon, authenticated;
grant select, insert, update, delete on public.coupons to service_role;
alter table public.coupon_redemptions enable row level security;
revoke all on public.coupon_redemptions from public, anon, authenticated;
grant select, insert, update, delete on public.coupon_redemptions to service_role;
alter table public.homepage_sections enable row level security;
revoke all on public.homepage_sections from public, anon, authenticated;
grant select, insert, update, delete on public.homepage_sections to service_role;
alter table public.banners enable row level security;
revoke all on public.banners from public, anon, authenticated;
grant select, insert, update, delete on public.banners to service_role;
alter table public.site_settings enable row level security;
revoke all on public.site_settings from public, anon, authenticated;
grant select, insert, update, delete on public.site_settings to service_role;
alter table public.policy_documents enable row level security;
revoke all on public.policy_documents from public, anon, authenticated;
grant select, insert, update, delete on public.policy_documents to service_role;
alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from public, anon, authenticated;
grant select, insert, update, delete on public.webhook_events to service_role;
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.notification_outbox to service_role;
alter table public.integration_jobs enable row level security;
revoke all on public.integration_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.integration_jobs to service_role;
alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from public, anon, authenticated;
grant select, insert, update, delete on public.audit_logs to service_role;

commit;
