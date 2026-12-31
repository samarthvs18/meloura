-- M2.2 · identity catalogue

begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  email text,
  phone text,
  status text not null default 'active' check (status in ('active','disabled')),
  updated_at timestamptz not null default now()
);

create table public.staff_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','fulfilment')),
  active boolean not null default false,
  refund_allowed boolean not null default false,
  finance_allowed boolean not null default false,
  invited_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  recipient text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  city text not null,
  state text not null,
  postal_code text not null,
  country text not null default 'IN',
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  sort_order integer not null default 0,
  image_bucket text,
  image_path text,
  check ((image_bucket is null) = (image_path is null)),
  updated_at timestamptz not null default now()
);

create table public.collections (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  sort_order integer not null default 0,
  image_bucket text,
  image_path text,
  check ((image_bucket is null) = (image_path is null)),
  informational boolean not null default false,
  featured boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  ingredients text[],
  allergens text[],
  shelf_life_days integer check (shelf_life_days > 0),
  storage_instructions text,
  composition text,
  packaging text,
  alcohol_content text,
  nutrition jsonb,
  local_enabled boolean,
  national_enabled boolean,
  featured boolean not null default false,
  sort_order integer not null default 0,
  seo_title text,
  seo_description text,
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now()
);

create table public.category_products (
  category_id uuid not null references public.categories(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  sort_order integer not null default 0,
  primary key (category_id, product_id)
);

create table public.collection_products (
  collection_id uuid not null references public.collections(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  sort_order integer not null default 0,
  primary key (collection_id, product_id)
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  product_id uuid not null references public.products(id) on delete restrict,
  sku text not null unique check (btrim(sku) <> ''),
  name text not null,
  flavour text,
  piece_count integer not null check (piece_count > 0),
  price_paise bigint check (price_paise between 0 and 9007199254740991),
  compare_at_paise bigint check (compare_at_paise between 0 and 9007199254740991),
  currency text not null default 'INR' check (currency = 'INR'),
  active boolean not null default false,
  archived_at timestamptz,
  check (not active or (price_paise is not null and archived_at is null)),
  fulfilment_type text check (fulfilment_type in ('ready_stock','made_to_order')),
  tax_class text,
  net_weight_g integer check (net_weight_g > 0),
  prep_minutes integer check (prep_minutes >= 0),
  packaged_weight_g integer check (packaged_weight_g > 0),
  length_mm integer check (length_mm > 0),
  width_mm integer check (width_mm > 0),
  height_mm integer check (height_mm > 0),
  unique (id, product_id),
  updated_at timestamptz not null default now()
);

create unique index product_variant_live_pack on public.product_variants(product_id,piece_count) where archived_at is null;

create table public.product_images (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid,
  foreign key (variant_id,product_id) references public.product_variants(id,product_id) on delete restrict,
  bucket text not null,
  object_path text not null,
  unique(bucket, object_path),
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  published boolean not null default false,
  width integer check (width > 0),
  height integer check (height > 0),
  updated_at timestamptz not null default now()
);

create unique index product_primary_image on public.product_images(product_id) where is_primary;
create index published_products_order on public.products(sort_order,id) where status='published';
create index image_order on public.product_images(product_id,sort_order,id);
create index collection_product_reverse on public.collection_products(product_id);
create index category_product_reverse on public.category_products(product_id);
create index addresses_owner on public.addresses(profile_id);


-- No browser grants or policies in this milestone.
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update, delete on public.profiles to service_role;
alter table public.staff_members enable row level security;
revoke all on public.staff_members from public, anon, authenticated;
grant select, insert, update, delete on public.staff_members to service_role;
alter table public.addresses enable row level security;
revoke all on public.addresses from public, anon, authenticated;
grant select, insert, update, delete on public.addresses to service_role;
alter table public.categories enable row level security;
revoke all on public.categories from public, anon, authenticated;
grant select, insert, update, delete on public.categories to service_role;
alter table public.collections enable row level security;
revoke all on public.collections from public, anon, authenticated;
grant select, insert, update, delete on public.collections to service_role;
alter table public.products enable row level security;
revoke all on public.products from public, anon, authenticated;
grant select, insert, update, delete on public.products to service_role;
alter table public.category_products enable row level security;
revoke all on public.category_products from public, anon, authenticated;
grant select, insert, update, delete on public.category_products to service_role;
alter table public.collection_products enable row level security;
revoke all on public.collection_products from public, anon, authenticated;
grant select, insert, update, delete on public.collection_products to service_role;
alter table public.product_variants enable row level security;
revoke all on public.product_variants from public, anon, authenticated;
grant select, insert, update, delete on public.product_variants to service_role;
alter table public.product_images enable row level security;
revoke all on public.product_images from public, anon, authenticated;
grant select, insert, update, delete on public.product_images to service_role;

commit;
