begin;

alter table public.product_variants
  add column display_position integer check (display_position >= 0),
  add column identity_locked boolean not null default true;
alter table public.product_variants alter column identity_locked set default false;
grant select (display_position) on public.product_variants to anon,authenticated;

create function public.protect_variant_identity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.product_id <> old.product_id or new.piece_count <> old.piece_count then
    raise exception 'Pack identity is immutable' using errcode='23514';
  end if;
  if new.sku <> old.sku and (
    old.identity_locked or old.active or new.active or old.archived_at is not null or
    not exists (select from public.products p where p.id=old.product_id and p.status='draft')
    or exists (select from public.order_items x where x.variant_id=old.id)
    or exists (select from public.inventory x where x.variant_id=old.id)
    or exists (select from public.inventory_movements x where x.variant_id=old.id)
    or exists (select from public.production_capacity x where x.variant_id=old.id)
    or exists (select from public.stock_reservations x where x.variant_id=old.id)
    or exists (select from public.cart_items x where x.variant_id=old.id)
  ) then
    raise exception 'SKU change requires a replacement variant' using errcode='23514';
  end if;
  new.identity_locked := old.identity_locked or new.identity_locked or old.active or new.active;
  return new;
end;
$$;
revoke all on function public.protect_variant_identity() from public,anon,authenticated;

create trigger protect_variant_identity before update on public.product_variants
  for each row execute function public.protect_variant_identity();

create function public.catalogue_variant_command(actor uuid, operation text, target uuid, args jsonb, correlation text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  prior public.product_variants%rowtype;
  saved public.product_variants%rowtype;
  product_key uuid;
  stamp timestamptz := pg_catalog.clock_timestamp();
begin
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists (select from public.staff_members s
    where s.user_id=actor and s.active and s.role in ('owner','manager')) then
    raise exception 'Pricing permission denied' using errcode='42501';
  end if;
  if operation not in ('variant_create','variant_update','variant_archive') then
    raise exception 'Unknown variant operation' using errcode='22023';
  end if;
  if operation = 'variant_create' then
    product_key := target;
  else
    select product_id into product_key from public.product_variants where id=target;
    if not found then raise exception 'Variant unavailable' using errcode='P0002'; end if;
  end if;
  perform 1 from public.products p where p.id=product_key and p.status<>'archived' for update;
  if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
  if args ? 'pricePaise' and (args->>'pricePaise')::bigint <= 0 then
    raise exception 'Pack price must be positive' using errcode='23514';
  end if;
  if operation='variant_create' then
    insert into public.product_variants(product_id,name,sku,piece_count,price_paise,display_position,active)
      values(product_key,args->>'name',args->>'sku',(args->>'pieces')::integer,(args->>'pricePaise')::bigint,(args->>'displayPosition')::integer,false)
      returning * into saved;
  else
    select * into prior from public.product_variants v where v.id=target for update;
    if not found then raise exception 'Variant unavailable' using errcode='P0002'; end if;
    if prior.archived_at is not null or prior.updated_at is distinct from (args->>'updatedAt')::timestamptz then
      raise exception 'Variant write conflict' using errcode='40001';
    end if;
    if (args ? 'pieces' and (args->>'pieces')::integer is distinct from prior.piece_count)
       or args->'active'='true'::jsonb then
      raise exception 'Variant lifecycle constraint' using errcode='23514';
    end if;
    update public.product_variants v set
      name=coalesce(args->>'name',v.name), sku=coalesce(args->>'sku',v.sku),
      price_paise=case when args ? 'pricePaise' then (args->>'pricePaise')::bigint else v.price_paise end,
      display_position=case when args ? 'displayPosition' then (args->>'displayPosition')::integer else v.display_position end,
      active=case when operation='variant_archive' or args->'active'='false'::jsonb then false else v.active end,
      archived_at=case when operation='variant_archive' then stamp else v.archived_at end,
      updated_at=stamp
    where v.id=target returning * into saved;
  end if;
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
  values(actor,'staff',operation,'variant',saved.id,
    case when operation<>'variant_create' then jsonb_build_object(
      'productId',prior.product_id,'pricePaise',prior.price_paise,'currency',prior.currency,
      'sku',prior.sku,'label',prior.name,'position',prior.display_position,'active',prior.active,'archivedAt',prior.archived_at
    ) end,
    jsonb_build_object('productId',saved.product_id,'pricePaise',saved.price_paise,'currency',saved.currency,
      'sku',saved.sku,'label',saved.name,'position',saved.display_position,'active',saved.active,'archivedAt',saved.archived_at),
    correlation);
  return saved.id;
end;
$$;
revoke all on function public.catalogue_variant_command(uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_variant_command(uuid,text,uuid,jsonb,text) to service_role;

commit;
