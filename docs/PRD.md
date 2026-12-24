# PRD — Photobox Web Gratis Berbasis Template

> Product Requirements Document (MVP)

## 1. Tujuan & Ringkasan Masalah
Photobooth fisik mahal dan terbatas lokasi, sementara tren foto bertema (twibbon) hanya menghasilkan gambar statis tanpa pengalaman memotret. Produk ini menghadirkan photobooth gratis berbasis web: pengguna memilih template, memotret langsung dari kamera, dan mendapat hasil berbingkai siap dibagikan. Nilai inti MVP: satu sesi foto selesai dalam <2 menit tanpa login, tanpa biaya, tanpa aplikasi.

## 2. Target Pengguna
- Pengguna umum & Gen Z yang ikut tren foto tematik dan ingin hasil instan tanpa antre photobooth.
- Kreator acara/komunitas yang butuh template kampanye cepat dibagikan.
- Pengguna mobile-first dengan kamera ponsel sebagai perangkat utama.

## 3. Fitur Utama

### F1. Galeri & Pemilihan Template
Pengguna bisa menelusuri galeri template dan memilih satu sebelum memotret.
Selesai jika:
- Galeri menampilkan template aktif dengan thumbnail, kategori, dan jumlah slot foto.
- Template terpilih tersimpan di state sesi dan menentukan rasio kanvas, jumlah jepretan, dan overlay akhir.
- Pengguna tanpa koneksi kamera tetap dapat melihat galeri.

### F2. Akses Kamera & Sesi Foto
Pengguna bisa memberi izin kamera, melihat pratinjau, dan menjepret sesuai jumlah slot template.
Selesai jika:
- Permintaan izin kamera muncul; penolakan menampilkan pesan "Kamera tidak tersedia" beserta panduan mengaktifkan izin.
- Terdapat hitungan mundur, tombol jepret, indikator slot terisi (mis. 2/4), dan opsi kamera depan/belakang.
- Pengguna bisa mengulang satu jepretan tanpa membatalkan seluruh sesi.

### F3. Penerapan Template & Pratinjau Hasil
Pengguna bisa melihat hasil gabungan foto dengan bingkai template dan memutuskan lanjut atau ulangi.
Selesai jika:
- Overlay template ter-render tepat di atas foto sesuai rasio dan posisi slot.
- Pengguna dapat kembali ke ses