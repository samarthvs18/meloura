begin;

revoke select (bucket, object_path) on public.product_images from anon, authenticated;
grant select (media_asset_id) on public.product_images to anon, authenticated;
revoke select (image_bucket, image_path) on public.collections from anon, authenticated;

commit;
