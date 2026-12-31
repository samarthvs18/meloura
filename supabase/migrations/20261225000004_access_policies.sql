begin;

-- This is the migration owner, not a change to Supabase-managed schemas.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

grant select (id,name,slug,description,status,sort_order,featured,created_at)
  on public.products to anon, authenticated;
grant select (id,product_id,name,piece_count,price_paise,currency,active,archived_at)
  on public.product_variants to anon, authenticated;
grant select (id,product_id,variant_id,bucket,object_path,alt_text,sort_order,is_primary,width,height,published)
  on public.product_images to anon, authenticated;
grant select (id,name,slug,description,status,sort_order)
  on public.categories to anon, authenticated;
grant select (id,name,slug,description,status,sort_order,informational,featured,image_bucket,image_path)
  on public.collections to anon, authenticated;
grant select on public.category_products, public.collection_products to anon, authenticated;

create policy products_published on public.products for select to anon, authenticated
  using (status = 'published');
create policy variants_published on public.product_variants for select to anon, authenticated
  using (active and archived_at is null and price_paise is not null
    and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy images_published on public.product_images for select to anon, authenticated
  using (published
    and exists (select 1 from public.products p where p.id = product_id and p.status = 'published')
    and (variant_id is null or exists (select 1 from public.product_variants v where v.id = variant_id)));
create policy categories_published on public.categories for select to anon, authenticated
  using (status = 'published');
create policy collections_published on public.collections for select to anon, authenticated
  using (status = 'published');
create policy category_links_published on public.category_products for select to anon, authenticated
  using (exists (select 1 from public.categories c where c.id = category_id and c.status = 'published')
    and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy collection_links_published on public.collection_products for select to anon, authenticated
  using (exists (select 1 from public.collections c where c.id = collection_id and c.status = 'published')
    and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));

-- Separate grants and predicates protect both row ownership and writable columns.
grant select (id,name,email,phone,status,updated_at), update (name,phone)
  on public.profiles to authenticated;
create policy profiles_own_read on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_own_edit on public.profiles for update to authenticated
  using (id = (select auth.uid()) and status = 'active')
  with check (id = (select auth.uid()) and status = 'active');

grant select, delete on public.addresses to authenticated;
grant insert (profile_id,recipient,phone,line1,line2,city,state,postal_code,country,is_default),
      update (recipient,phone,line1,line2,city,state,postal_code,country,is_default)
  on public.addresses to authenticated;
create policy addresses_own_read on public.addresses for select to authenticated
  using (profile_id = (select auth.uid()));
create policy addresses_own_insert on public.addresses for insert to authenticated
  with check (profile_id = (select auth.uid()));
create policy addresses_own_update on public.addresses for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create policy addresses_own_delete on public.addresses for delete to authenticated
  using (profile_id = (select auth.uid()));

grant select (id,profile_id,status,expires_at,created_at,updated_at)
  on public.carts to authenticated;
grant select (cart_id,variant_id,quantity,updated_at) on public.cart_items to authenticated;
create policy carts_own_read on public.carts for select to authenticated
  using (profile_id = (select auth.uid()));
create policy cart_items_own_read on public.cart_items for select to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.profile_id = (select auth.uid())));

grant select (id,public_ref,profile_id,status,currency,subtotal_paise,discount_paise,tax_paise,shipping_paise,total_paise,created_at,confirmed_at)
  on public.orders to authenticated;
grant select (id,order_id,product_name_snapshot,variant_name_snapshot,sku_snapshot,piece_count,quantity,unit_price_paise,line_total_paise)
  on public.order_items to authenticated;
grant select (id,order_id,from_status,to_status,created_at)
  on public.order_status_history to authenticated;
create policy orders_own_read on public.orders for select to authenticated
  using (profile_id = (select auth.uid()) and status <> 'draft');
create policy order_items_own_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.profile_id = (select auth.uid())));
create policy order_history_own_read on public.order_status_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.profile_id = (select auth.uid())));

grant select (id,title,subtitle,image_bucket,image_path,alt_text,target_path,position,enabled,starts_at,ends_at)
  on public.banners to anon, authenticated;
create policy banners_visible on public.banners for select to anon, authenticated
  using (enabled and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
    and (target_path is null or (left(target_path, 1) = '/' and left(target_path, 2) <> '//' and strpos(target_path, chr(92)) = 0)));

-- RLS/column grants remain unchanged for all other application relations.
-- Staff checks require a live membership lookup. No caller-supplied user ID.
create function public.staff_has_permission(permission text) returns boolean
language sql stable security definer set search_path = ''
as $$
 select coalesce(
  (select case
    when permission in ('catalogue.read','inventory.read','order.read','order.fulfil','shipment.manage') then true
    when permission in ('catalogue.write','catalogue.publish','pricing.manage','media.manage','collection.manage','inventory.adjust','coupon.manage','content.manage') then s.role in ('owner','manager')
    when permission in ('order.cancel','refund.initiate') then s.role = 'owner' or (s.role = 'manager' and s.refund_allowed)
    when permission = 'finance.read' then s.role = 'owner' or (s.role = 'manager' and s.finance_allowed)
    when permission in ('staff.manage','settings.manage','audit.read') then s.role = 'owner'
    else false end
   from public.staff_members s
   where s.user_id = (select auth.uid()) and s.active
     and (select auth.jwt()->>'aal') = 'aal2'),
  false);
$$;
revoke all on function public.staff_has_permission(text) from public, anon, authenticated, service_role;
grant execute on function public.staff_has_permission(text) to authenticated;

-- Retain service insertion, including trusted audit writers, with no ordinary API edits.
revoke update, delete, truncate on public.audit_logs from service_role;

commit;
