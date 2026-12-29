-- Kromatik: tipe konten hasil (WebP untuk hasil baru, JPEG untuk data lama).
alter table public.photo_results
  add column if not exists content_type text;

update public.photo_results
set content_type = 'image/jpeg'
where content_type is null;

alter table public.photo_results
  alter column content_type set default 'image/jpeg';
alter table public.photo_results
  alter column content_type set not null;

alter table public.photo_results
  drop constraint if exists photo_results_content_type_check;
alter table public.photo_results
  add constraint photo_results_content_type_check
  check (content_type in ('image/webp', 'image/jpeg', 'image/png'));

alter table public.photo_results
  alter column expires_at set default (now() + interval '48 hours');
