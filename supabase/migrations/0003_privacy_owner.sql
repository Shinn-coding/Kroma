-- Migration idempotent untuk database yang sudah menjalankan 0001 lama.
-- Menambah model pemilik hasil, room host token, status submitted, dan bucket privat.

alter table public.templates
  add column if not exists compatibility text not null default 'solo';

alter table public.templates
  drop constraint if exists templates_compatibility_check;
alter table public.templates
  add constraint templates_compatibility_check check (compatibility in ('solo', 'duo', 'both'));

alter table public.photo_results
  add column if not exists owner_token_hash text;

alter table public.photo_results
  alter column expires_at set default (now() + interval '7 days');

update public.photo_results
  set expires_at = created_at + interval '7 days'
  where expires_at is null;

alter table public.duo_rooms
  add column if not exists host_token_hash text;

alter table public.duo_rooms
  add column if not exists guest_submitted_at timestamptz;

alter table public.duo_rooms
  drop constraint if exists duo_rooms_status_check;
alter table public.duo_rooms
  add constraint duo_rooms_status_check check (status in ('waiting', 'submitted', 'complete', 'expired'));

update storage.buckets
  set public = false
  where id = 'results';

drop policy if exists "Public read results" on storage.objects;
