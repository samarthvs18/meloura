-- M3.9 Ireland staging catalogue acceptance. This query only reads counts and invariants.
with prices as (
 select p.slug, array_agg(v.price_paise order by v.piece_count) as paise,
   array_agg(v.piece_count order by v.piece_count) as pieces,
   bool_and(p.status='draft' and not v.active and v.currency='INR') as safe
 from public.products p join public.product_variants v on v.product_id=p.id group by p.slug
)
select (select count(*)=4 from public.products) as four_products,
 (select count(*)=20 from public.product_variants) as twenty_variants,
 (select count(*)=4 and bool_and(pieces=array[1,2,3,6,8] and safe and paise=case slug
    when 'ivory-pistachio' then array[2500,4900,9500,15900,21500]::bigint[]
    when 'hazel-amour' then array[2500,4500,8500,14500,18900]::bigint[]
    when 'midnight-biscoff' then array[2900,5900,10500,18900,24900]::bigint[]
    when 'the-rum-affair' then array[2500,4500,8900,15500,20500]::bigint[]
    else array[]::bigint[] end) from prices) as exact_prices_and_draft_states,
 (select count(*)=2 and bool_and(status='draft') from public.collections)
 and (select count(*)=4 and bool_and(c.slug='the-chocolate-menu') from public.collection_products m join public.collections c on c.id=m.collection_id)
 and exists (select from public.collections where slug='nut-and-fruit-atelier' and informational) as collections_correct,
 (select value from public.site_settings where key='internal.catalogue_initialized.v1')='true'::jsonb as seed_marker,
 (select value from public.site_settings where key='brand')='{"name":"MÉLOURA","tagline":"Somewhere between craving and poetry.","instagram":"themeloura.in"}'::jsonb as approved_brand,
 (select count(*) from public.inventory) as inventory,
 (select count(*) from auth.users) as auth_users,
 (select count(*) from storage.objects) as storage_objects,
 (select count(*) from public.categories) as categories,
 (select count(*) from public.orders) as orders,
 (select count(*) from public.production_capacity) as production_capacity,
 (select count(*) from public.media_assets) as media_assets;
