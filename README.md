# Kromatik — Photobooth web gratis

Photobooth berbasis browser untuk foto solo maupun duo LDR. Pengguna memilih template, memberi izin kamera, memotret beberapa slot dengan hitungan mundur, memilih filter instan, lalu mengunduh hasil atau membuat link privat secara eksplisit. Tanpa login: hasil single tersimpan otomatis di perangkat (IndexedDB), dan tidak ada foto yang diunggah otomatis ke server.

Mode duo bekerja asinkron dengan model baru: peserta A (host) mengambil bagiannya dan **tidak mengunggah foto mentahnya**; B hanya membuka link room, mengambil, lalu mengunggah fotonya. Hasil akhir disusun di perangkat A, dipegang A, dan B hanya mendapat salinan bila A mengirimkannya secara manual.

Stack: Next.js 15 (App Router) + React 19 + Tailwind CSS v4 + GSAP + Supabase (PostgreSQL, Auth & Storage) + Zod + Sharp. Target deploy: Vercel.

## Fitur

- **Katalog template dinamis**: 20 template bawaan dari folder `assets/`: 4 folder `solo`, 11 folder `duo`, dan 5 folder `solo-duo`. Setelah Supabase aktif, katalog dibaca dari tabel `public.templates` sehingga template baru dari panel admin langsung tersedia di production. Kompatibilitas `solo` hanya single, `duo` hanya duo, `both` bisa keduanya.
- **Panel admin online `/admin`**: login email + password lewat Supabase Auth (allowlist `ADMIN_EMAILS`), upload template baru, proses otomatis background/mask/thumbnail dengan Sharp, jadikan draft, kalibrasi slot, publish, dan hapus permanen dengan konfirmasi. Alat kalibrasi lama `/kalibrasi` dan API publiknya sudah ditutup (404).
- **Studio kamera**: izin kamera dengan panduan error, kamera depan/belakang, hitungan mundur 3-2-1, progress slot, retake satu jepretan, lalu pratinjau hasil. Template `solo-duo` punya toggle mode Solo/Duo.
- **Filter instan**: 7 preset satu klik (`Asli`, `Cerah`, `Hangat`, `Film`, `Hitam putih`, `Moody`, `Sinematik`), tanpa slider. Filter diproses pada pixel foto di dalam slot saja, bukan bingkai/overlay, dan ikut terbakar ke file JPG. Untuk duo, filter dipilih A saat menyusun hasil akhir.
- **Hasil lokal**: hasil single (dan hasil duo yang diselesaikan A) otomatis tersimpan di IndexedDB browser perangkat, tampil di bagian **Hasil terakhir** beranda, berlaku 7 hari, maksimal 3 hasil terbaru.
- **Berbagi privat eksplisit**: tombol “Buat link & bagikan” mengunggah hasil ke bucket privat `results`, lalu membuka `/r/[slug]` lewat signed URL sementara (6 jam). Link memakai `noindex, nofollow`. Token pemilik acak disimpan di perangkat untuk mencabut link (`DELETE /api/results/[slug]`).
- **Duo LDR baru**: A membuat room tanpa mengunggah foto, mengirim link `/duo/[code]` ke B, B hanya dapat mengambil dan mengirim fotonya. A memegang token host untuk melihat foto B (signed URL 30 menit), menyusun hasil, memilih filter, menyimpan lokal, mengunduh, dan menandai selesai. Foto mentah B langsung dihapus saat room selesai atau maksimal 48 jam.
- **Stepper “Cara kerja”**: tiga langkah yang bisa diklik/dipilih lewat keyboard dengan tombol Sebelumnya/Berikutnya; tanpa scroll-pin dan tanpa auto-advance.
- **Tanpa login**; akses ke data room/hasil memakai bearer token/kode room. Tidak ada data A yang dikirim ke B.

## Prasyarat

- Node.js 20+ dan npm (workspace ini diuji dengan Node 24).
- Project Supabase (paket gratis cukup) untuk fitur link hasil, room duo, dan panel admin.
- Kamera browser untuk mencoba studio. Kamera hanya berjalan di `localhost` atau HTTPS.
- Python 3 + Pillow + numpy hanya bila ingin membangun ulang aset offline lewat `scripts/build-template-assets.py` (bukan lagi dipakai runtime admin).

## Setup lokal

```bash
npm install
cp .env.example .env.local
```

Isi `.env.local` dari dashboard Supabase:

| Variabel | Lokasi di Supabase | Kegunaan |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API → Project URL | URL project, dipakai server & browser admin |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → anon/publishable key | Login Supabase Auth via server & upload bertanda tangan di browser admin |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → service_role key | Akses server-only ke DB & Storage; jangan diekspos ke client |
| `DATABASE_URL` | Project Settings → Database → Connection string → URI (direct, port 5432) | Hanya untuk `npm run db:migrate` |
| `ADMIN_EMAILS` | Isi sendiri, pisahkan koma bila lebih dari satu | Allowlist email admin yang boleh masuk `/admin` |
| `CRON_SECRET` | Buat sendiri, misal `openssl rand -hex 32` | Autentikasi endpoint cron cleanup |

Catatan keamanan: jangan commit `.env.local` dan jangan menempelkan nilainya ke issue/chat. `NEXT_PUBLIC_SUPABASE_ANON_KEY` memang publik dan dipakai untuk upload bertanda tangan ke bucket privat; service role hanya dipakai server. Admin server secara teknis masih dapat membaca data yang pernah diunggah (hasil share dan foto mentah B) sebelum dihapus.

### Menyiapkan admin Supabase Auth

1. Di Supabase Dashboard → Authentication → Providers, aktifkan Email/Password. Matikan **Allow new users to sign up** agar tidak ada pendaftaran publik. Sebaiknya matikan juga konfirmasi email khusus admin atau konfirmasi email admin terlebih dahulu.
2. Buat user admin lewat Authentication → Users → Add user (isi email + password). Ulangi untuk setiap admin.
3. Masukkan email yang sama ke `ADMIN_EMAILS` (huruf kecil/apa adanya, dipisah koma). Akun Supabase Auth yang tidak ada di allowlist akan ditolak walau password benar.
4. Jalankan migration di bawah, lalu login di `/admin/login`.

Jalankan migration:

```bash
npm run db:migrate
```

Migration di `supabase/migrations/`:

1. `0001_init.sql` — schema fresh: `templates` (dengan `compatibility`), `photo_results` (dengan `owner_token_hash` dan `expires_at`), `duo_rooms` (dengan `host_token_hash`, `guest_submitted_at`, status `waiting|submitted|complete|expired`), `duo_shots`; RLS aktif tanpa policy anon; bucket `results` dan `duo-raw` privat (`public = false`).
2. `0002_seed_templates.sql` — upsert 20 template aktif (auto-generated).
3. `0003_privacy_owner.sql` — migration idempotent untuk database yang sudah menjalankan `0001` versi lama: menambah kolom baru, memperbaiki constraint, memprivatkan bucket `results`, dan menghapus policy baca publik.
4. `0004_templates_catalog.sql` — upsert katalog terbaru dan menonaktifkan slug lama yang sudah tidak ada (auto-generated).
5. `0005_admin_templates.sql` — menambah kolom `source_path`, `mask_mode`, `native_width`, `native_height`, `asset_version`; membuat bucket privat `template-sources` (gambar sumber), bucket publik-baca `template-assets` (hasil build), dan policy `Public read template assets` (tanpa policy tulis anon).

`scripts/migrate.mjs` menerapkan file berurutan lalu memverifikasi 4 tabel, kolom yang dibutuhkan, bucket `results`/`duo-raw`/`template-sources` privat, bucket `template-assets` publik-baca beserta policy-nya, tidak ada policy `Public read results`, serta minimal 1 template aktif (tidak hardcode jumlah 20). Migration yang sudah diterapkan dicatat di `schema_migrations` dan di-skip saat menjalankan ulang. Output tidak pernah mencetak `DATABASE_URL`.

Jalankan aplikasi:

```bash
npm run dev
```

Buka http://localhost:3000. Panel admin ada di http://localhost:3000/admin.

### Tanpa Supabase

Jika variabel Supabase belum diisi:

- Landing dan galeri memakai template bawaan dari `src/data/templates.json`.
- Studio single, filter instan, retake, simpan otomatis ke IndexedDB, **Hasil terakhir**, dan unduh JPG tetap berfungsi penuh.
- Tombol buat link hasil, buat room duo, unggah foto B, dan selesaikan room mengembalikan `503 SUPABASE_NOT_CONFIGURED`; UI menampilkan pesan yang jelas.
- Halaman `/r/[slug]` dan `/duo/[code]` menampilkan pesan bahwa fitur berbagi belum aktif.
- `/admin/login` menampilkan daftar environment yang perlu diisi; route admin lain diarahkan ke login atau mengembalikan `503`/`401`.

## Alur data

### Single (tanpa login)

1. Browser menyusun hasil di canvas (`background → foto slot yang difilter → overlay`), mengekspor JPG.
2. Setiap perubahan filter/retake otomatis menyimpan hasil ke IndexedDB `kroma-local` (store `results`), tanpa upload.
3. Beranda bagian **Hasil terakhir** membaca IndexedDB, menampilkan pratinjau, unduh, hapus lokal, salin/buka link, dan cabut link.
4. Hanya saat pengguna menekan “Buat link & bagikan”, browser mengirim `POST /api/results` (template, mode, file JPG). Server memvalidasi gambar, mengunggah ke bucket privat `results`, mencatat `photo_results` dengan hash token pemilik dan masa berlaku 7 hari, lalu mengembalikan `deleteToken`.
5. Halaman `/r/[slug]` membuat signed URL baru (6 jam) dari server; metadata halaman memakai `noindex, nofollow`.

### Duo LDR (A memegang hasil)

1. Di studio, A memilih mode Duo, mengambil momen bagiannya. Jepretan A disimpan di IndexedDB perangkat A (store `duo-shots`, 48 jam) dan tidak diunggah.
2. `POST /api/duo/rooms` dengan `{ templateSlug }` membuat room `waiting` + token host. Server hanya menyimpan hash token host; token dikembalikan ke A dan disimpan di `localStorage` (`kroma:duo-host:<code>`).
3. A membuka `/duo/[code]`; browser A memakai header `x-room-host-token` untuk polling `GET /api/duo/rooms/[code]`. Tanpa token tersebut, respons publik tidak pernah membawa URL foto B maupun foto A.
4. B membuka link yang sama, mengambil sejumlah momen B, lalu mengunggah `POST /api/duo/rooms/[code]/shots` (multipart `shots`). Server memvalidasi jumlah & magic bytes, mengunggah ke bucket privat `duo-raw`, mencatat `duo_shots`, dan menandai room `submitted` (bisa sekali; 409 bila sudah terkirim).
5. A melihat foto B lewat signed URL sementara (30 menit), memilih filter instan, lalu menekan “Simpan hasil & selesaikan room”. Browser A menyusun JPG final, menyimpannya ke IndexedDB lokal, memanggil `POST /api/duo/rooms/[code]/complete` dengan header token host, lalu menghapus foto mentah B dan metadata `duo_shots`. Hasil final tampil di beranda A; A dapat mengunduh atau membuat link privat secara eksplisit.
6. B setelah mengirim foto hanya melihat status terkirim/selesai dan tidak pernah bisa melihat foto A atau hasil akhir. Salinan hanya diterima bila A mengirim file/link manual.
7. Room aktif 48 jam. Room kedaluwarsa ditandai `expired` dan sisa foto mentah dibersihkan saat diakses atau oleh cron. Vercel Cron harian (`vercel.json`, 03:00 UTC) memanggil `GET /api/cron/cleanup` dengan `Authorization: Bearer $CRON_SECRET` untuk membersihkan hasil share dan room kedaluwarsa.

### Ringkasan masa berlaku

| Data | Lokasi | Masa berlaku |
| --- | --- | --- |
| Hasil lokal (single/duo) | IndexedDB perangkat | 7 hari, maks. 3 hasil terbaru |
| Foto mentah A (host) | IndexedDB perangkat A | 48 jam / dihapus setelah room selesai |
| Link hasil share | Bucket privat `results` + `photo_results` | 7 hari |
| Signed URL hasil | Dihasilkan server | 6 jam |
| Room duo + foto mentah B | `duo_rooms`, `duo_shots`, bucket `duo-raw` | 48 jam / dihapus saat selesai |
| Signed URL foto B | Dihasilkan server hanya untuk host | 30 menit |

### Endpoint

- `POST /api/results` — multipart `templateSlug`, `mode` (`single|duo`), `image`
- `DELETE /api/results/[slug]` — header `x-owner-token`
- `POST /api/duo/rooms` — JSON `{ templateSlug }` → `{ code, url, hostToken, expiresAt, ... }`
- `GET /api/duo/rooms/[code]` — header opsional `x-room-host-token`; hanya host dengan token valid yang mendapat `guestShots` signed URL saat status `submitted`
- `POST /api/duo/rooms/[code]/shots` — multipart `shots` (peserta B)
- `POST /api/duo/rooms/[code]/complete` — header `x-room-host-token` (tanpa upload gambar)
- `GET /api/cron/cleanup` — butuh `CRON_SECRET`
- `POST /api/admin/auth/login` — JSON `{ email, password }`; sesi HttpOnly via Supabase Auth
- `POST /api/admin/auth/logout` — hapus sesi admin
- `GET /api/admin/templates` — daftar semua template (aktif + draft) untuk admin
- `POST /api/admin/templates/init` — validasi metadata + buat signed upload URL ke bucket privat `template-sources`
- `POST /api/admin/templates` — finalisasi upload: unduh sumber, validasi gambar, proses Sharp, simpan aset & baris template
- `PUT /api/admin/templates/[slug]/calibrate` — simpan metadata/slot, bangun ulang aset, draft atau publish
- `DELETE /api/admin/templates/[slug]` — hapus permanen dengan body `{ confirm: "<slug>" }`; ditolak `409 TEMPLATE_IN_USE` bila masih dipakai hasil/room
- `/kalibrasi` dan `/api/calibration` sudah ditutup dan mengembalikan `404`.

## Template dan kalibrasi

Sumber katalog publik: tabel `public.templates` di Supabase (fallback `src/data/templates.json` jika Supabase belum dikonfigurasi). Setiap template punya slug, metadata, ukuran native/kanvas, posisi slot (`x`, `y`, `w`, `h`, rotasi opsional, radius opsional), `moment`, dan `owner` (`a`/`b`) untuk duo.

### Panel admin online `/admin`

1. Login di `/admin/login` memakai user Supabase Auth yang emailnya ada di `ADMIN_EMAILS`. Middleware melindungi `/admin/*` dan `/api/admin/*`; API tanpa sesi mengembalikan `401`.
2. Di `/admin/templates`, pilih gambar sumber (JPG/PNG/WebP maksimal 10 MB), isi metadata, lalu **Upload & proses**.
3. Browser meminta signed upload URL ke server, mengunggah gambar langsung ke bucket privat `template-sources`, lalu server mengunduh dan memprosesnya dengan Sharp (`src/lib/templates/image-builder.ts`): normalisasi orientasi/ukuran, deteksi placeholder abu-abu, background, overlay transparan, thumbnail, dan mask PNG per slot.
4. Template `solo` yang placeholder abu-abunya terdeteksi otomatis dipublish (`is_active = true`). Template `duo`, `both`, atau tanpa placeholder disimpan sebagai draft (`is_active = false`) dan diarahkan ke `/admin/kalibrasi?slug=...`.
5. Di `/admin/kalibrasi`, admin dapat memindahkan/mengubah ukuran/menambah/menduplikat/menghapus slot, mengatur owner/momen, metadata, lalu **Simpan draft** atau **Simpan & publish**. Template `duo` harus punya owner `a` dan `b` dengan momen berurutan mulai 0 sebelum publish; `both` boleh tampil mode solo lebih dulu.
6. Aset hasil build disimpan di bucket publik-baca `template-assets` pada folder versi unik per build dengan URL ber-versi (`?v=<asset_version>`) agar cache production ikut segar; folder lama dibersihkan setelah update DB berhasil. Menyimpan kalibrasi membangun ulang aset dari sumber di `template-sources`; template bawaan lama tanpa sumber di storage mempertahankan mask lama dan membangun ulang thumbnail dari background yang ada.
7. Hapus permanen hanya lewat tombol hapus + mengetik ulang slug. Server menghapus baris DB dan objek di kedua bucket, tetapi menolak bila template masih direferensikan `photo_results` atau `duo_rooms`.

### Pipeline offline & aset bawaan

Konfigurasi offline tetap di `scripts/templates.config.json`; folder sumber menentukan kompatibilitas (`solo`, `duo`, `solo-duo`). Template bawaan memakai mask PNG per slot:

- `maskMode: "placeholder"` (9 template berplaceholder abu-abu): build mengekstrak area placeholder seragam RGB 205 (±8, area ≥ 20.000 px) dari gambar sumber, mengisi lubang teks `FOTO n`, mempertahankan lekukan/oklusi dekorasi, dilasi 1 px native, lalu menyimpannya sebagai `mask-<slotId>.png`.
- `maskMode: "slot"` (5 template berfoto contoh): mask dirasterisasi dari geometri slot di config (termasuk radius sudut bila ada).
- Template lama tanpa `maskMode` tetap memakai clip rect + rotasi seperti sebelumnya.

Perintah build offline (tidak dipakai runtime Vercel):

```bash
npm run templates:assets    # menulis public/templates/[slug]/{background.jpg,overlay.png,thumbnail.jpg,mask-*.png}
npm run templates:generate  # menulis src/data/templates.json, 0002_seed_templates.sql, 0004_templates_catalog.sql
```

- `scripts/generate-templates.mjs` hanya memasukkan aset yang ada di folder sumber dan punya entri config. Template folder `duo` yang slotnya belum lengkap dilewati; folder `solo-duo` yang slot duonya belum lengkap tetap aktif untuk single dengan peringatan (kasus `template-13`). Slot yang punya file mask otomatis mendapat `maskPath` di katalog.
- `src/lib/compose.ts` menggambar `background → foto/placeholder per slot → overlay`, lalu ekspor JPG. Slot bermask memakai compositing `destination-in` dengan mask PNG sehingga bentuk foto presisi dan bingkai/dekorasi di latar tetap utuh; slot lama memakai cover crop + clip radius + rotasi. Filter piksel hanya diterapkan ke foto di dalam slot, bukan bingkai atau overlay. Mode single memetakan jepretan ke indeks slot; mode duo memetakan momen A/B ke slot ber-owner sesuai `moment`.
- Thumbnail memakai mask yang sama untuk menggambar placeholder berwarna; foto contoh/placeholder di gambar sumber tidak menonjol keluar bingkai.
- `scripts/build-template-assets.py` masih tersedia untuk build offline, sedangkan pipeline online `/admin` sudah dipindahkan ke Node + Sharp agar berjalan di Vercel.

## Verifikasi

```bash
npm run test        # Vitest: katalog, kompatibilitas/momen, filter, ID/token, validasi gambar/admin, pipeline Sharp
npm run lint
npm run typecheck
npm run build
```

Migration tidak dapat dijalankan di workspace tanpa `.env.local`/kredensial Supabase. Setelah `.env.local` diisi, jalankan `npm run db:migrate` dan pastikan output verifikasi menampilkan 4 tabel, kolom baru, bucket privat `results`/`duo-raw`/`template-sources`, bucket publik-baca `template-assets` + policy, dan jumlah template aktif aktual (minimal 1). Untuk uji end-to-end admin: buat user admin + isi `ADMIN_EMAILS`, login `/admin`, upload template dummy, uji publish/kalibrasi, lalu hapus dummy dan pastikan template bawaan tetap utuh.

## Deploy ke Vercel

1. Hubungkan repository ke Vercel (framework terdeteksi Next.js).
2. Tambahkan environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`, `CRON_SECRET`. `DATABASE_URL` hanya dibutuhkan saat menjalankan migration dari lokal/CI. `NEXT_PUBLIC_*` harus sudah ada saat build.
3. Di Supabase Auth: matikan signup publik, buat user admin, pastikan emailnya ada di `ADMIN_EMAILS`.
4. Deploy. `vercel.json` mendaftarkan cron harian `/api/cron/cleanup`.
5. Pastikan domain produksi diakses lewat HTTPS agar kamera dan cookie sesi admin berfungsi.

## Batasan saat ini

- Tanpa login untuk pengguna publik: `/r/[slug]` adalah capability link dan `/duo/[code]` adalah capability link room. Siapa pun yang memegang link hasil bisa membukanya sampai kedaluwarsa/dicabut; siapa pun yang memegang link room bisa mengirim foto B selama room masih `waiting`. Jangan bagikan ke orang yang tidak dikenal.
- Token host dan token pemilik hasil hanya ada di browser perangkat A; jika localStorage/IndexedDB dibersihkan atau pindah perangkat, host tidak bisa melanjutkan room lama dan hasil lokal tidak bisa dipulihkan.
- Rate limit login admin saat ini in-memory per instance server (lapisan tambahan di atas rate limit Supabase Auth); untuk skala besar gunakan Vercel Firewall/Upstash.
- Belum ada rate limiting terdistribusi untuk endpoint upload publik; pertimbangkan menambahkannya sebelum trafik publik besar.
- Server (service role) secara teknis masih dapat membaca hasil yang diunggah ke bucket privat dan foto mentah B selama belum dihapus.
- Menghapus template bawaan lama hanya menghapus baris DB dan aset bucket; file statis di folder `public/templates/` tetap ada di deployment tetapi tidak lagi tampil di katalog. Template yang masih dipakai hasil/room duo tidak bisa dihapus permanen lewat admin.
- Kompatibilitas kamera mengikuti dukungan `getUserMedia`; browser lama tanpa dukungan akan mendapat pesan bahwa kamera tidak tersedia.
