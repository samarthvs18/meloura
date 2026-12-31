begin;

create table public.collection_cover_assets (
  id uuid primary key,
  collection_id uuid not null references public.collections(id) on delete restrict,
  object_path text not null unique,
  state text not null default 'staged' check (state in ('staged','draft','published','retired','failed')),
  width integer not null check (width between 1 and 1600),
  height integer not null check (height between 1 and 1600),
  bytes integer not null check (bytes between 1 and 2097152),
  alt text check (length(alt)<=500),
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (object_path = 'collections/' || collection_id::text || '/' || id::text || '/normalized.png'),
  check (state <> 'published' or coalesce(btrim(alt),'') <> '')
);
create unique index collection_cover_one_draft on public.collection_cover_assets(collection_id) where state='draft';
create unique index collection_cover_one_published on public.collection_cover_assets(collection_id) where state='published';
create index collection_cover_history on public.collection_cover_assets(collection_id,created_at);
alter table public.collection_cover_assets enable row level security;
revoke all on public.collection_cover_assets from public,anon,authenticated;
grant select (id, collection_id, width, height, alt) on public.collection_cover_assets to anon,authenticated;
grant select,insert,update on public.collection_cover_assets to service_role;
create policy visible_collection_cover on public.collection_cover_assets for select to anon,authenticated using (
  state='published' and exists(select 1 from public.collections c where c.id=collection_id and c.status='published')
);

create function public.collection_cover_command(actor uuid, target uuid, operation text, args jsonb, correlation text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  asset uuid := (args->>'assetId')::uuid;
  entry public.collection_cover_assets%rowtype;
  collection_stamp timestamptz;
  stamp timestamptz;
  previous_cover uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists(select 1 from public.staff_members s where s.user_id=actor and s.active and s.role in ('owner','manager')) then
    raise exception 'Media permission denied' using errcode='42501';
  end if;
  select c.updated_at into collection_stamp from public.collections c where c.id=target and c.status<>'archived' for update;
  if not found then raise exception 'Collection unavailable' using errcode='P0002'; end if;
  if operation <> 'fail' and collection_stamp is distinct from (args->>'updatedAt')::timestamptz then
    raise exception 'Collection changed' using errcode='40001';
  end if;
  if operation <> 'stage' then
    select * into entry from public.collection_cover_assets a where a.id=asset and a.collection_id=target for update;
    if not found then raise exception 'Cover unavailable' using errcode='P0002'; end if;
  end if;
  stamp := pg_catalog.clock_timestamp();
  case operation
  when 'stage' then
    perform pg_catalog.pg_advisory_xact_lock(2491602);
    if (select count(*) from public.collection_cover_assets a where a.actor_id=actor and a.created_at>now()-interval '1 day')
       + (select count(*) from public.media_assets a where a.actor_id=actor and a.created_at>now()-interval '1 day') >= 30
      or (select coalesce(sum(a.bytes),0) from public.collection_cover_assets a)
       + (select coalesce(sum(a.bytes),0) from public.media_assets a) + (args->>'bytes')::int > 104857600 then
      raise exception 'Media quota reached' using errcode='23514';
    end if;
    insert into public.collection_cover_assets(id,collection_id,object_path,width,height,bytes,actor_id)
      values(asset,target,'collections/'||target||'/'||asset||'/normalized.png',(args->>'width')::int,(args->>'height')::int,(args->>'bytes')::int,actor);
  when 'attach' then
    if entry.state<>'staged' or entry.actor_id is distinct from actor then
      raise exception 'Staged cover unavailable' using errcode='40001';
    end if;
    update public.collection_cover_assets set state='retired' where collection_id=target and state='draft' returning id into previous_cover;
    update public.collection_cover_assets set state='draft' where id=asset;
  when 'fail' then
    if entry.state='staged' and entry.actor_id=actor then
      update public.collection_cover_assets set state='failed' where id=asset;
    end if;
  when 'alt' then
    if entry.state not in ('draft','published') then raise exception 'Cover unavailable' using errcode='P0002'; end if;
    update public.collection_cover_assets set alt=args->>'alt' where id=asset;
  when 'publish' then
    if entry.state <> 'draft' or coalesce(btrim(entry.alt),'')='' then
      raise exception 'Draft cover requires alt text' using errcode='23514';
    end if;
    update public.collection_cover_assets set state='retired' where collection_id=target and state='published' returning id into previous_cover;
    update public.collection_cover_assets set state='published' where id=asset;
  when 'archive' then
    if entry.state not in ('draft','published') then raise exception 'Cover unavailable' using errcode='P0002'; end if;
    update public.collection_cover_assets set state='retired' where id=asset;
  else raise exception 'Unknown cover operation' using errcode='22023';
  end case;
  if operation not in ('stage','fail') then
    update public.collections set updated_at=stamp where id=target;
  end if;
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
    values(actor,'staff','cover_'||operation,'collection',target,
      case when entry.id is not null then jsonb_build_object('assetId',entry.id,'state',entry.state) end,
      jsonb_build_object('assetId',asset,'previousCover',previous_cover),correlation);
  return asset;
end;
$$;
revoke all on function public.collection_cover_command(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.collection_cover_command(uuid,uuid,text,jsonb,text) to service_role;

create function public.catalogue_collection_display_ids(group_id uuid, category_key uuid default null, term text default null,
  pack_size int default null, min_price bigint default null, max_price bigint default null, skip_count int default 0, take_count int default 20)
returns table(product_id uuid) language sql stable security invoker set search_path='' as $$
  select m.product_id from public.collection_products m
  join public.products p on p.id=m.product_id
  join public.collections c on c.id=m.collection_id
  where c.id=group_id and not c.informational and p.status='published'
    and (term is null or p.name ilike '%' || term || '%')
    and (category_key is null or exists(select 1 from public.category_products cm where cm.category_id=category_key and cm.product_id=p.id))
    and ((pack_size is null and min_price is null and max_price is null) or exists (
      select 1 from public.product_variants v where v.product_id=p.id and v.active and v.archived_at is null
        and v.price_paise is not null and (pack_size is null or v.piece_count=pack_size)
        and (min_price is null or v.price_paise>=min_price) and (max_price is null or v.price_paise<=max_price)
    ))
  order by m.sort_order,m.product_id
  offset greatest(0,least(skip_count,10000)) limit greatest(1,least(take_count,100));
$$;
revoke all on function public.catalogue_collection_display_ids(uuid,uuid,text,int,bigint,bigint,int,int) from public;
grant execute on function public.catalogue_collection_display_ids(uuid,uuid,text,int,bigint,bigint,int,int) to anon,authenticated;

alter policy collection_links_published on public.collection_products using (
  exists(select 1 from public.collections c where c.id=collection_id and c.status='published' and not c.informational)
  and exists(select 1 from public.products p where p.id=product_id and p.status='published')
);

commit;

