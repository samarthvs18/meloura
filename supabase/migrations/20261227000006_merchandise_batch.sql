begin;

create function public.catalogue_add_members(actor uuid, target uuid, kind text, args jsonb, correlation text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  stamp timestamptz;
  updated timestamptz;
  product_ids uuid[];
  changed uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists(select 1 from public.staff_members where user_id=actor and active and role in ('owner','manager')) then
    raise exception 'Merchandising permission denied' using errcode='42501';
  end if;
  select array_agg(distinct value::uuid) into product_ids from jsonb_array_elements_text(args->'productIds');
  if coalesce(cardinality(product_ids),0) not between 1 and 20 then
    raise exception 'Invalid selection' using errcode='23514';
  end if;
  if kind='categories' then
    select updated_at into updated from public.categories where id=target and status<>'archived' for update;
  elsif kind='collections' then
    select updated_at into updated from public.collections where id=target and status<>'archived' and not informational for update;
  else raise exception 'Invalid group type' using errcode='22023';
  end if;
  if updated is null or updated is distinct from (args->>'updatedAt')::timestamptz then
    raise exception 'Group changed or cannot accept products' using errcode='40001';
  end if;
  perform 1 from public.products where id=any(product_ids) and status<>'archived' order by id for update;
  if (select count(*) from public.products where id=any(product_ids) and status<>'archived')<>cardinality(product_ids) then
    raise exception 'One or more products are unavailable' using errcode='23514';
  end if;
  stamp := clock_timestamp();
  if kind='categories' then
    for changed in
      insert into public.category_products(category_id,product_id) select target,id from unnest(product_ids) as ids(id)
        on conflict do nothing returning product_id
    loop
      insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,after_data,request_id)
        values(actor,'staff','category_membership_set','category',target,jsonb_build_object('productId',changed),correlation);
    end loop;
    update public.categories set updated_at=stamp where id=target;
  else
    for changed in
      insert into public.collection_products(collection_id,product_id,sort_order)
        select target,id,2147483647 from unnest(product_ids) as ids(id)
        on conflict do nothing returning product_id
    loop
      insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,after_data,request_id)
        values(actor,'staff','membership_set','collection',target,
          jsonb_build_object('productId',changed,'position',2147483647),correlation);
    end loop;
    update public.collections set updated_at=stamp where id=target;
  end if;
  return target;
end;
$$;
revoke all on function public.catalogue_add_members(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_add_members(uuid,uuid,text,jsonb,text) to service_role;
commit;
