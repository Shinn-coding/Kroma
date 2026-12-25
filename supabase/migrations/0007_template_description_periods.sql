-- Kromatik: hapus titik di akhir deskripsi template yang sudah tersimpan.
update public.templates
set description = regexp_replace(btrim(description), '\.+$', ''),
    updated_at = now()
where btrim(description) ~ '\.+$';
