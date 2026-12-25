-- Kromatik: kolom pemrosesan template admin + bucket aset template online.
alter table public.templates
  add column if not exists source_path text,
  add column if not exists mask_mode text,
  add column if not exists native_width integer,
  add column if not exists native_height integer,
  add column if not exists asset_version bigint not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'templates_mask_mode_check'
      and conrelid = 'public.templates'::regclass
  ) then
    alter table public.templates
      add constraint templates_mask_mode_check
      check (mask_mode is null or mask_mode in ('placeholder', 'slot'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'templates_native_width_check'
      and conrelid = 'public.templates'::regclass
  ) then
    alter table public.templates
      add constraint templates_native_width_check
      check (native_width is null or native_width > 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'templates_native_height_check'
      and conrelid = 'public.templates'::regclass
  ) then
    alter table public.templates
      add constraint templates_native_height_check
      check (native_height is null or native_height > 0);
  end if;
end $$;

-- template-assets: aset publik hasil build (background, overlay, thumbnail, mask).
-- template-sources: gambar sumber asli, privat; hanya service role yang mengakses.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('template-assets', 'template-assets', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('template-sources', 'template-sources', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read template assets" on storage.objects;
create policy "Public read template assets"
  on storage.objects
  for select
  using (bucket_id = 'template-assets');
