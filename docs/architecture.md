# Panduan Arsitektur & Aturan Teknis: gua mau bikin web photoboth yang sedang hype seperti…

## Pilihan Teknologi (Tech Stack)
- **Fullstack Framework**: Next.js 15 (App Router)
- **Database**: Supabase (PostgreSQL + Storage)
- **Deploy**: Vercel
- **Pola Arsitektur**: fullstack

## Keputusan Spesifikasi & Pertanyaan Terjawab
- **Siapa saja yang pakai web photobooth ini?**: Semua orang umum
- **Satu hal utama yang harus bisa dilakukan pengguna?**: Pilih template dulu
- **Hasil foto dibagikan lewat cara apa?**: link online dan unduh

## Konvensi Rekayasa Perangkat Lunak
1. **Keterbacaan**: Utamakan kode yang jelas dan memiliki kepemilikan layer yang tegas.
2. **Keamanan Boundary**: Validasi semua input pengguna di API boundary (server-side).
3. **Konsistensi Gaya**: Ikuti pola penamaan file dan struktur folder yang sudah ada di codebase.
