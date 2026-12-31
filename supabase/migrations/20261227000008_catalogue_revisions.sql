begin;

-- One short transaction-held row per impact domain. The opaque token changes
-- even after a restore/reseed; counters are kept internally for diagnostics.
create table public.catalogue_revisions (
  scope text not null check (scope in ('public','staff')),
  domain text not null check (domain in ('products','merchandising','images','availability')),
  revision bigint not null default 0,
  token uuid not null default gen_random_uuid(),
  changed_at timestamptz not null default clock_timestamp(),
  primary key (scope,domain)
);
insert into public.catalogue_revisions(scope,domain)
select scope,domain from unnest(array['public','staff']) scope
cross join unnest(array['products','merchandising','images','availability']) domain;
alter table public.catalogue_revisions enable row level security;
revoke all on public.catalogue_revisions from public,anon,authenticated,service_role;

create function public.mark_catalogue_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  before_row jsonb := case when tg_op<>'INSERT' then to_jsonb(old) end;
  after_row jsonb := case when tg_op<>'DELETE' then to_jsonb(new) end;
  row_data jsonb := coalesce(after_row,before_row);
  visible boolean := false;
begin
  if before_row is not distinct from after_row then return null; end if;
  case tg_table_name
    when 'products','categories','collections' then
      visible := coalesce(before_row->>'status','')='published' or coalesce(after_row->>'status','')='published';
    when 'product_variants' then
      visible := exists(select 1 from public.products p where p.id=(row_data->>'product_id')::uuid and p.status='published')
        and (coalesce((before_row->>'active')::boolean,false) or coalesce((after_row->>'active')::boolean,false));
    when 'product_images' then
      visible := exists(select 1 from public.products p where p.id=(row_data->>'product_id')::uuid and p.status='published')
        and (coalesce((before_row->>'published')::boolean,false) or coalesce((after_row->>'published')::boolean,false));
    when 'collection_cover_assets' then
      visible := exists(select 1 from public.collections c where c.id=(row_data->>'collection_id')::uuid and c.status='published')
        and (coalesce(before_row->>'state','')='published' or coalesce(after_row->>'state','')='published');
    when 'category_products' then
      visible := exists(select 1 from public.products p join public.categories c on c.id=(row_data->>'category_id')::uuid
        where p.id=(row_data->>'product_id')::uuid and p.status='published' and c.status='published');
    when 'collection_products' then
      visible := exists(select 1 from public.products p join public.collections c on c.id=(row_data->>'collection_id')::uuid
        where p.id=(row_data->>'product_id')::uuid and p.status='published' and c.status='published' and not c.informational);
    when 'media_assets' then
      visible := exists(select 1 from public.product_images i join public.products p on p.id=i.product_id
        where i.media_asset_id=(row_data->>'id')::uuid and i.published and i.archived_at is null and p.status='published');
    else
      -- Inventory can change concurrently with a visibility transition. Keep
      -- the signal coarse and omit all stock values, product IDs and actors.
      visible := true;
  end case;
  update public.catalogue_revisions set revision=revision+1, token=gen_random_uuid(), changed_at=clock_timestamp()
    where scope='staff' and domain=tg_argv[0];
  if visible then
    update public.catalogue_revisions set revision=revision+1, token=gen_random_uuid(), changed_at=clock_timestamp()
      where scope='public' and domain=tg_argv[0];
  end if;
  return null;
end;
$$;
revoke all on function public.mark_catalogue_change() from public,anon,authenticated,service_role;
create trigger catalogue_mark_products after insert or update or delete on public.products
  for each row execute function public.mark_catalogue_change('products');
create trigger catalogue_mark_packs after insert or update or delete on public.product_variants
  for each row execute function public.mark_catalogue_change('products');
create trigger catalogue_mark_categories after insert or update or delete on public.categories
  for each row execute function public.mark_catalogue_change('merchandising');
create trigger catalogue_mark_collections after insert or update or delete on public.collections
  for each row execute function public.mark_catalogue_change('merchandising');
create trigger catalogue_mark_category_links after insert or update or delete on public.category_products
  for each row execute function public.mark_catalogue_change('merchandising');
create trigger catalogue_mark_collection_links after insert or update or delete on public.collection_products
  for each row execute function public.mark_catalogue_change('merchandising');
create trigger catalogue_mark_photographs after insert or update or delete on public.product_images
  for each row execute function public.mark_catalogue_change('images');
create trigger catalogue_mark_assets after insert or update or delete on public.media_assets
  for each row execute function public.mark_catalogue_change('images');
create trigger catalogue_mark_covers after insert or update or delete on public.collection_cover_assets
  for each row execute function public.mark_catalogue_change('images');
create trigger catalogue_mark_inventory after insert or update or delete on public.inventory
  for each row execute function public.mark_catalogue_change('availability');
create trigger catalogue_mark_capacity after insert or update or delete on public.production_capacity
  for each row execute function public.mark_catalogue_change('availability');

create function public.catalogue_public_revision()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_object_agg(domain,token order by domain)
  from public.catalogue_revisions where scope='public';
$$;
create function public.catalogue_staff_revision()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_object_agg(domain,token order by domain)
  from public.catalogue_revisions where scope='staff';
$$;
revoke all on function public.catalogue_public_revision() from public;
revoke all on function public.catalogue_staff_revision() from public,anon,authenticated;
grant execute on function public.catalogue_public_revision() to anon,authenticated,service_role;
grant execute on function public.catalogue_staff_revision() to service_role;
commit;
