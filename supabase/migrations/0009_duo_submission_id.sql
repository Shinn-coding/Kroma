-- Kromatik: submission id untuk klaim atomik pengiriman foto duo.
alter table public.duo_rooms
  add column if not exists guest_submission_id uuid;

alter table public.duo_shots
  add column if not exists submission_id uuid;

-- Room yang sudah memiliki foto peserta B mendapat satu UUID submission.
update public.duo_rooms r
set guest_submission_id = gen_random_uuid()
where r.guest_submission_id is null
  and exists (
    select 1
    from public.duo_shots s
    where s.room_id = r.id
      and s.participant = 'b'
  );

-- Semua shot di room tersebut memakai UUID submission yang sama.
update public.duo_shots s
set submission_id = r.guest_submission_id
from public.duo_rooms r
where s.room_id = r.id
  and s.submission_id is null
  and r.guest_submission_id is not null;

-- Shot yang tersisa (mis. shot host 'a' di room waiting tanpa tamu) diberi UUID
-- per-room agar submission_id terisi, tanpa mengisi guest_submission_id room.
with rooms_without_submission as (
  select distinct s.room_id
  from public.duo_shots s
  where s.submission_id is null
),
assigned as materialized (
  select rws.room_id, gen_random_uuid() as submission_id
  from rooms_without_submission rws
)
update public.duo_shots s
set submission_id = a.submission_id
from assigned a
where s.room_id = a.room_id
  and s.submission_id is null;

alter table public.duo_shots
  alter column submission_id set not null;

create index if not exists duo_shots_submission_idx
  on public.duo_shots (submission_id);

-- RPC transaksi: klaim room waiting dan insert seluruh shot guest sekaligus.
create or replace function public.submit_duo_shots(
  p_code text,
  p_submission_id uuid,
  p_paths text[]
)
returns table (claimed boolean, room_id uuid)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_room_id uuid;
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{8}$' then
    raise exception 'Kode room tidak valid' using errcode = '22023';
  end if;
  if p_submission_id is null then
    raise exception 'submission_id wajib diisi' using errcode = '22023';
  end if;
  if p_paths is null or cardinality(p_paths) < 1 or cardinality(p_paths) > 12 then
    raise exception 'Jumlah path tidak valid' using errcode = '22023';
  end if;
  if exists (
    select 1
    from unnest(p_paths) as p(image_path)
    where p.image_path is null or btrim(p.image_path) = ''
  ) then
    raise exception 'Path foto tidak valid' using errcode = '22023';
  end if;

  update public.duo_rooms
  set status = 'submitted',
      guest_submission_id = p_submission_id,
      guest_submitted_at = now()
  where code = p_code
    and status = 'waiting'
    and guest_submission_id is null
    and expires_at > now()
  returning id into v_room_id;

  if v_room_id is null then
    return query select false, null::uuid;
    return;
  end if;

  insert into public.duo_shots (room_id, participant, shot_index, image_path, submission_id)
  select v_room_id, 'b', (ord - 1)::integer, p.image_path, p_submission_id
  from unnest(p_paths) with ordinality as p(image_path, ord);

  return query select true, v_room_id;
end;
$$;

revoke execute on function public.submit_duo_shots(text, uuid, text[]) from public, anon, authenticated;
grant execute on function public.submit_duo_shots(text, uuid, text[]) to service_role;
