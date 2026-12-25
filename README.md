# Kromatik — Photobooth web gratis

## Deskripsi

Kromatik adalah photobooth berbasis browser yang bisa dipakai langsung tanpa install dan tanpa login. Pengguna memilih template, memberi izin kamera, mengambil foto solo atau duo dengan hitungan mundur, memilih filter instan, lalu mengunduh hasil atau membuat link privat secara eksplisit.

Aplikasi ini dibangun dengan Next.js 15 (App Router), React 19, Tailwind CSS v4, GSAP, Supabase (PostgreSQL, Auth, dan Storage), Zod, dan Sharp, dengan target deploy di Vercel. Katalog template bawaan tersedia untuk mode solo, duo, dan solo-duo, serta dapat dikelola secara online lewat panel admin.

## Tujuan

- Menyediakan photobooth yang cepat, gratis, dan mudah diakses dari browser tanpa perlu akun atau aplikasi tambahan
- Menjaga privasi pengguna dengan menyimpan hasil single secara lokal dan tidak mengunggah foto secara otomatis
- Mendukung momen berdua jarak jauh (LDR) lewat room duo asinkron yang tidak mewajibkan peserta A mengunggah foto mentahnya
- Memudahkan pengelola menambah, mengkalibrasi, mempublikasikan, dan menghapus template langsung dari panel admin online
- Menghadirkan pengalaman fotografi yang konsisten di ponsel maupun desktop, termasuk kamera depan/belakang, retake, filter, dan berbagi link privat

## Kegunaan & Keunggulan

- **Tanpa login dan tanpa install** — seluruh alur utama berjalan dari browser, cocok untuk pengguna awam maupun acara bersama teman
- **Privasi sejak awal** — hasil single tersimpan di IndexedDB perangkat; unggahan hanya terjadi saat pengguna menekan tombol berbagi atau mengirim foto duo
- **Duo LDR asinkron** — peserta A mengambil bagiannya tanpa mengunggah foto mentah, peserta B hanya mengirim fotonya, dan hasil akhir tetap dipegang A
- **Filter instan** — 7 preset satu klik yang diterapkan ke piksel foto di dalam slot, bukan ke bingkai atau overlay, dan ikut tersimpan di file JPG
- **Template dinamis** — 20 template bawaan dengan kompatibilitas solo, duo, dan solo-duo, ditambah kemampuan menambah template baru dari panel admin
- **Panel admin lengkap** — login Supabase Auth dengan allowlist, upload dan pemrosesan gambar otomatis memakai Sharp, kalibrasi slot langsung di pratinjau, draft/publish, serta hapus permanen yang aman
- **Berbagi privat terkendali** — link hasil memakai signed URL sementara, `noindex`, masa berlaku terbatas, dan dapat dicabut oleh pemiliknya
- **Ringan dan responsif** — antarmuka mobile-first dengan dukungan keyboard, touch, dan pengurangan animasi bagi pengguna yang mengaktifkan preferensi tersebut

## Fungsi

- **Galeri template** — menampilkan template aktif berdasarkan filter semua, single, dan duo
- **Studio kamera** — izin kamera dengan pesan error yang jelas, pilihan kamera depan/belakang, hitungan mundur 3-2-1, indikator progres slot, retake satu jepretan, dan pratinjau hasil
- **Penyusunan hasil** — menggabungkan background, foto per slot yang sudah difilter, dan overlay menjadi file JPG siap unduh
- **Penyimpanan lokal** — hasil single dan hasil duo yang diselesaikan A otomatis tersimpan di perangkat selama 7 hari dengan maksimal 3 hasil terbaru
- **Berbagi hasil privat** — membuat link publik sementara untuk hasil terpilih, menyalin link, membuka halaman hasil, dan mencabut link kapan saja
- **Room duo LDR** — membuat room, membagikan kode/link ke pasangan, menerima kiriman foto B, menyusun hasil akhir dengan filter, mengunduh, dan menandai room selesai
- **Pembersihan otomatis** — foto mentah B dihapus setelah room selesai atau maksimal 48 jam, dengan cron pembersihan untuk hasil dan room kedaluwarsa
- **Panel admin** — mengelola template: upload gambar sumber, validasi metadata, memproses background/mask/thumbnail, mengatur posisi, ukuran, rotasi, owner, dan momen slot, lalu menyimpan sebagai draft atau mempublikasikannya
- **Editor kalibrasi slot** — mendukung drag untuk memindahkan slot, resize dari empat sudut termasuk slot berotasi, rotasi dengan pegangan putar dan snap 15°, nudge tombol panah, serta readout koordinat langsung

## Kesimpulan

Kromatik menghadirkan photobooth web yang praktis, privat, dan menyenangkan untuk momen solo maupun duo jarak jauh. Perpaduan studio kamera di browser, penyimpanan lokal, berbagi privat, room duo asinkron, dan panel admin template membuatnya siap dipakai pengguna sekaligus mudah dikembangkan pengelola.

Kode Kromatik dirilis dengan **MIT License** (© 2026 Kromatik). Kamu bebas memakai, menyalin, mengubah, dan mendistribusikan proyek ini dengan tetap menyertakan hak cipta dan lisensi. Teks lengkap tersedia di file [`LICENSE`](./LICENSE) dan halaman `/lisensi` pada situs.
