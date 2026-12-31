begin;

create function public.guard_legacy_stock_with_loose_pool()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent_id uuid;
begin
  select product_id into parent_id from public.product_variants where id=new.variant_id;
  perform 1 from public.products where id=parent_id for update;
  if exists(select 1 from public.inventory_pools where product_id=parent_id) then
    raise exception 'Loose pool is the stock authority' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_legacy_stock_with_loose_pool() from public,anon,authenticated,service_role;
create trigger guard_legacy_balance_with_loose_pool before insert or update on public.inventory
  for each row execute function public.guard_legacy_stock_with_loose_pool();
create trigger guard_legacy_capacity_with_loose_pool before insert or update on public.production_capacity
  for each row execute function public.guard_legacy_stock_with_loose_pool();

create function public.guard_loose_fulfilment_model()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.products where id=new.product_id for update;
  if exists(select 1 from public.inventory_pools where product_id=new.product_id) then
    raise exception 'Made-to-order capacity is not enabled for this loose stock pool' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_loose_fulfilment_model() from public,anon,authenticated,service_role;
create trigger guard_loose_fulfilment_model
  before insert or update of fulfilment_type on public.product_variants
  for each row when (new.fulfilment_type = 'made_to_order')
  execute function public.guard_loose_fulfilment_model();

create function public.guard_loose_pool_open()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.products where id=new.product_id for update;
  if exists(select 1 from public.product_variants v where v.product_id=new.product_id and (
    (v.archived_at is null and v.fulfilment_type='made_to_order')
    or exists(select 1 from public.inventory_movements m where m.variant_id=v.id)
  )) then
    raise exception 'Review existing fulfilment mappings and movement history' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_loose_pool_open() from public,anon,authenticated,service_role;
create trigger guard_loose_pool_open before insert on public.inventory_pools
  for each row execute function public.guard_loose_pool_open();

commit;
