-- Kromatik photobooth: schema inti, RLS, dan bucket Storage.
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------
create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category text not null,
  mode text not null check (mode in ('single', 'duo')),
  compatibility text not null default 'solo' check (compatibility in ('solo', 'duo', 'both')),
  description text not null default '',
  canvas_width integer not null check (canvas_width > 0),
  canvas_height integer not null check (canvas_height > 0),
  radius integer not null default 4 check (radius >= 0),
  slots jsonb not null,
  background_path text not null,
  overlay_path text not null,
  thumbnail_path text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint templates_slots_is_array check (jsonb_typeof(slots) = 'array')
);

create index if not exists templates_active_sort_idx
  on public.templates (sort_order, created_at)
  where is_active = true;

-- ---------------------------------------------------------------------------
-- Hasil foto yang dibagikan eksplisit (bucket privat + signed URL)
-- ---------------------------------------------------------------------------
create table if not exists public.photo_results (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{8,32}$'),
  template_slug text not null references public.templates (slug) on update cascade,
  image_path text not null,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  owner_token_hash text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

-- ---------------------------------------------------------------------------
-- Duo Room: A (host) menyusun hasil di perangkatnya, B hanya mengunggah foto.
-- ---------------------------------------------------------------------------
create table if not exists public.duo_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  template_slug text not null references public.templates (slug) on update cascade,
  status text not null default 'waiting' check (status in ('waiting', 'submitted', 'complete', 'expired')),
  result_slug text references public.photo_results (slug) on delete set null,
  host_token_hash text,
  guest_submitted_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours')
);

create table if not exists public.duo_shots (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.duo_rooms (id) on delete cascade,
  participant text not null default 'b' check (participant in ('a', 'b')),
  shot_index integer not null check (shot_index >= 0),
  image_path text not null,
  created_at timestamptz not null default now(),
  unique (room_id, participant, shot_index)
);

create index if not exists duo_shots_room_idx on public.duo_shots (room_id);

-- ---------------------------------------------------------------------------
-- RLS: semua akses data lewat API route server-side (service role).
-- Tidak ada policy untuk anon/authenticated agar tabel tidak bisa diakses langsung.
-- ---------------------------------------------------------------------------
alter table public.templates enable row level security;
alter table public.photo_results enable row level security;
alter table public.duo_rooms enable row level security;
alter table public.duo_shots enable row level security;

-- ---------------------------------------------------------------------------
-- Storage buckets
-- results   : privat, hanya diakses lewat signed URL sementara dari server
-- duo-raw   : privat, hanya diakses server lewat signed URL sementara
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('results', 'results', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('duo-raw', 'duo-raw', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read results" on storage.objects;
