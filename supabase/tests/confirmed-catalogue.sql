create temporary table initial_products on commit drop as
select * from public.products where slug in ('ivory-pistachio','hazel-amour','midnight-biscoff','the-rum-affair');

do $verify$
begin
  if (select count(*) from initial_products) <> 4
    or exists (select 1 from initial_products where status <> 'draft'
      or description is not null or ingredients is not null or allergens is not null
      or alcohol_content is not null or nutrition is not null or packaging is not null
      or composition is not null or shelf_life_days is not null or storage_instructions is not null
      or local_enabled is not null or national_enabled is not null)
    or (select count(*) from initial_products where (slug,name) in (
      ('ivory-pistachio','Ivory Pistachio'), ('hazel-amour','Hazel Amour'),
      ('midnight-biscoff','Midnight Biscoff'), ('the-rum-affair','The Rum Affair'))) <> 4
  then raise exception 'Unexpected baseline product data'; end if;

  if exists (
    with expected(slug, prices) as (values
      ('ivory-pistachio', array[2500,4900,9500,15900,21500]::bigint[]),
      ('hazel-amour', array[2500,4500,8500,14500,18900]::bigint[]),
      ('midnight-biscoff', array[2900,5900,10500,18900,24900]::bigint[]),
      ('the-rum-affair', array[2500,4500,8900,15500,20500]::bigint[])
    )
    select 1 from initial_products p join expected e using (slug)
    left join public.product_variants v on v.product_id=p.id
    group by p.slug,e.prices
    having array_agg(v.piece_count order by v.piece_count) is distinct from array[1,2,3,6,8]
       or array_agg(v.price_paise order by v.piece_count) is distinct from e.prices
       or not bool_and(v.currency='INR' and not v.active and v.archived_at is null
          and v.fulfilment_type is null and v.net_weight_g is null and v.prep_minutes is null)
  ) then raise exception 'Unexpected baseline packs'; end if;

  if exists (select 1 from public.product_images i join initial_products p on p.id=i.product_id)
    or exists (select 1 from public.inventory i join public.product_variants v on v.id=i.variant_id join initial_products p on p.id=v.product_id)
    or exists (select 1 from public.production_capacity i join public.product_variants v on v.id=i.variant_id join initial_products p on p.id=v.product_id)
  then raise exception 'Unexpected baseline image, stock or capacity'; end if;

  if not exists (select 1 from public.collections where slug='the-chocolate-menu' and name='The Chocolate Menu' and status='draft' and not informational)
    or not exists (select 1 from public.collections where slug='nut-and-fruit-atelier' and name='The Nut & Fruit Atelier' and status='draft' and informational
      and description = E'Introducing The Nut & Fruit Atelier.\n\nA delicious blend of rich chocolate, crunchy nuts, dried fruits and a whole lot of love. Made to make every bite special!')
    or (select count(*) from public.collection_products m join public.collections c on c.id=m.collection_id join initial_products p on p.id=m.product_id where c.slug='the-chocolate-menu') <> 4
    or exists (select 1 from public.collection_products m join public.collections c on c.id=m.collection_id where c.slug='nut-and-fruit-atelier')
    or (select value from public.site_settings where key='brand') is distinct from
      '{"name":"MÉLOURA","tagline":"Somewhere between craving and poetry.","instagram":"themeloura.in"}'::jsonb
  then raise exception 'Unexpected baseline collection or brand data'; end if;
end;
$verify$;

savepoint preservation;
update public.products set name='Synthetic rename', slug='m27-rolled-back-rename', status='archived' where slug='ivory-pistachio';
update public.product_variants set price_paise=7171, archived_at=now()
where sku='ML-IP-1';
insert into public.inventory(variant_id,on_hand)
select id,3 from public.product_variants where sku='ML-IP-2';
insert into public.products (name,slug) values ('Synthetic fifth product', 'm27-rolled-back-product');
insert into public.product_variants (product_id,sku,name,piece_count,price_paise)
select id,'M27-TEST-17','17 Pieces',17,11111 from public.products where slug='m27-rolled-back-product';
insert into public.collections (name,slug) values ('Synthetic collection','m27-rolled-back-collection');
insert into public.collection_products(collection_id,product_id)
select c.id,p.id from public.collections c cross join public.products p
where c.slug in ('m27-rolled-back-collection','the-chocolate-menu') and p.slug='m27-rolled-back-product';
insert into public.product_images(product_id,bucket,object_path)
select id,'synthetic','m27-rolled-back-image' from public.products where slug='m27-rolled-back-rename';

\ir ../seeds/confirmed-catalogue.sql

do $preservation$
begin
  if not exists (select 1 from public.products p join initial_products i using(id) where p.slug='m27-rolled-back-rename' and p.name='Synthetic rename' and p.status='archived')
    or not exists (select 1 from public.product_variants where sku='ML-IP-1' and price_paise=7171 and archived_at is not null and not active)
    or not exists (select 1 from public.inventory i join public.product_variants v on v.id=i.variant_id where v.sku='ML-IP-2' and i.on_hand=3)
    or not exists (select 1 from public.product_images i join public.products p on p.id=i.product_id where p.slug='m27-rolled-back-rename' and i.object_path='m27-rolled-back-image')
    or not exists (select 1 from public.products p join public.product_variants v on p.id=v.product_id where p.slug='m27-rolled-back-product' and v.price_paise=11111 and v.piece_count=17)
    or (select count(*) from public.products p join public.collection_products m on m.product_id=p.id where p.slug='m27-rolled-back-product') <> 2
  then raise exception 'Safe rerun modified business data'; end if;
end;
$preservation$;

set local role anon;
do $visibility$
begin
  if exists (select 1 from public.products where slug in ('hazel-amour','midnight-biscoff','the-rum-affair','m27-rolled-back-rename'))
    or exists (select 1 from public.collections where slug in ('the-chocolate-menu','nut-and-fruit-atelier'))
    or exists (select 1 from public.product_variants where id='3beb93f4-8f0a-4560-9068-b62800010001')
  then raise exception 'Unexpected public access to confirmed drafts'; end if;
end;
$visibility$;
reset role;
rollback to preservation;

-- Simulate a missing marker with a conflicting pre-existing catalogue inside a
-- savepoint. Roll back the expected error, then confirm all records survive.
savepoint collision;
delete from public.site_settings where key='internal.catalogue_initialized.v1';
\set ON_ERROR_STOP off
\ir ../seeds/confirmed-catalogue.sql
\set collision_state :SQLSTATE
\set ON_ERROR_STOP on
rollback to collision;
select :'collision_state' = '23505' as rejected_collision \gset
\if :rejected_collision
\else
do $$ begin raise exception 'Expected uniqueness conflict for existing catalogue'; end $$;
\endif
