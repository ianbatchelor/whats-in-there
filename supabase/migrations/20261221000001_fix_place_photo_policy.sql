-- Fix: the "photos in a shared place" storage policy compared the PLACE's name with the place's
-- photo path, instead of the stored FILE's name (storage_locations has its own "name" column, so the
-- bare "name" inside that subquery meant the place's name, not storage.objects.name).
--
-- Two effects:
--   1. Security: anyone signed in (a trial account is enough) could make a place whose name equals its
--      own photo path, e.g. "<household id>/places/x". The check then passed for EVERY file in the
--      item-photos bucket, so they could list and download every household's photos.
--   2. Bug: people let into one shared place could not see that place's cover photo.
--
-- The fix names storage.objects explicitly in both subqueries. Nothing else changes.

drop policy if exists item_photos_select_shared on storage.objects;

create policy item_photos_select_shared on storage.objects for select to authenticated
  using (bucket_id = 'item-photos' and (
    owner = (select auth.uid())
    or exists (select 1 from public.stock_items s
               where s.image_path is not null and split_part(storage.objects.name, '/', 1) = s.household_id::text
                 and storage.objects.name in (s.image_path, regexp_replace(s.image_path, '(\.[^./]+)$', '.thumb\1'))
                 and public.can_use_place(s.location_id))
    or exists (select 1 from public.storage_locations l
               where l.image_path is not null and split_part(storage.objects.name, '/', 1) = l.household_id::text
                 and storage.objects.name in (l.image_path, regexp_replace(l.image_path, '(\.[^./]+)$', '.thumb\1'))
                 and public.can_use_place(l.id))));
