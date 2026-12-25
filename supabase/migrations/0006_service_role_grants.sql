-- Kromatik: izin DML tabel aplikasi untuk service_role.
-- Project Supabase baru tidak otomatis memberi SELECT/INSERT/UPDATE/DELETE
-- pada tabel public ke service_role; server memakai role ini lewat PostgREST.
grant usage on schema public to service_role;

grant select, insert, update, delete on table
  public.templates,
  public.photo_results,
  public.duo_rooms,
  public.duo_shots
to service_role;

-- Tabel baru yang dibuat migration berikutnya otomatis bisa diakses server.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
