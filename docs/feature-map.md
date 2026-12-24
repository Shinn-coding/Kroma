# Flow Aplikasi: gua mau bikin web photoboth yang sedang hype seperti…

## Diagram Alur Pengguna (Mermaid)

```mermaid
flowchart TD
  %% Nodes
  s(["Buka web photobooth"]):::terminal
  t["Pilih template foto"]
  k["Izinkan akses kamera"]
  d1{"Kamera aktif?"}:::decision
  f["Ambil foto"]
  p["Terapkan template"]
  d2{"Hasil puas?"}:::decision
  g["Buat link dan unduh"]
  e(["Link dan unduhan siap"]):::terminal
  e2(["Kamera tidak tersedia"]):::terminal

  %% Edges / Relations
  s --> t
  t --> k
  k --> d1
  d1 -->|Ya| f
  d1 -->|Tidak| e2
  f --> p
  p --> d2
  d2 -->|Ya| g
  d2 -->|Tidak| f
  g --> e

  %% Visual Styling
  classDef terminal fill:#2a706b,stroke:#1f5550,color:#ffffff,stroke-width:2px;
  classDef decision fill:#fdecea,stroke:#e0605c,color:#1f2421,stroke-width:2px;
```

## Langkah Alur
1. Buka web photobooth (Mulai)
2. Pilih template foto (Langkah)
3. Izinkan akses kamera (Langkah)
4. Kamera aktif? (Keputusan)
5. Ambil foto (Langkah)
6. Terapkan template (Langkah)
7. Hasil puas? (Keputusan)
8. Buat link dan unduh (Langkah)
9. Link dan unduhan siap (Selesai)
10. Kamera tidak tersedia (Selesai)
