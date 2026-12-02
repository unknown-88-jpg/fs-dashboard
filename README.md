# Dashboard Keuangan (Google Sheets → Vercel)

Dashboard Next.js untuk tujuh entitas: **Hitaloka**, **Dorma**, **Lixus PT**, **Lixus CV**, **NEC Creative**, **NEC Commercial**, **DTY**. Data dibaca dari dua tab tiap spreadsheet,
**TB** dan **Entry Jurnal**, lewat link *Publish to web* (CSV). Tanpa Google Cloud, tanpa Apps Script, tanpa token.

Laba rugi, neraca, dan arus kas (tidak langsung) dihitung dari mapping akun di TB
("Pos Laporan Keuangan" dan "Pos Arus Kas"). Ringkasan jurnal (penjualan/beban per keterangan, transaksi terbesar)
dihitung dari Entry Jurnal. Jumlah bulan mengikuti kolom TB (Sep-Des atau Mei-Des).

Data di-cache 10 menit (`SHEETS_CACHE_SECONDS`). Tombol **Refresh** membuang cache langsung. Tidak perlu cron.

## 1. Publish tab TB dan Entry Jurnal (per spreadsheet, dua kali)

1. Buka spreadsheet → **File → Share → Publish to web** (Bagikan → Publikasikan di web).
2. Tab **Link**. Dropdown kiri: ganti "Seluruh dokumen" jadi tab **TB**. Dropdown kanan: **Comma-separated values (.csv)**.
3. Klik **Publish**, copy link. Ulangi untuk tab **Entry Jurnal**.
4. Jangan centang "Batasi akses ke ..." (kalau dicentang, server tidak bisa membaca CSV).
5. Biarkan "Terbitkan ulang secara otomatis saat perubahan dibuat" tercentang.

Ada 14 link: TB dan Entry Jurnal untuk masing-masing dari 7 entitas.

## 2. Deploy ke Vercel (via GitHub)

Import repo di vercel.com/new, lalu isi Environment Variables:

| Nama | Isi |
|---|---|
| `HITALOKA_TB_CSV_URL` / `HITALOKA_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal Hitaloka |
| `DORMA_TB_CSV_URL` / `DORMA_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal Dorma |
| `LIXUS_PT_TB_CSV_URL` / `LIXUS_PT_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal PT Lixus |
| `LIXUS_CV_TB_CSV_URL` / `LIXUS_CV_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal CV Lixus |
| `NEC_CREATIVE_TB_CSV_URL` / `NEC_CREATIVE_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal NEC Creative |
| `NEC_COMMERCIAL_TB_CSV_URL` / `NEC_COMMERCIAL_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal NEC Commercial |
| `DTY_TB_CSV_URL` / `DTY_EJ_CSV_URL` | link CSV tab TB / Entry Jurnal CV DTY |
| `DASHBOARD_PASSWORD` | password login dashboard (wajib) |
| `DASHBOARD_USER` | username, default `admin` |

Setelah mengubah env, **Redeploy** supaya terbaca.

> Production tanpa `DASHBOARD_PASSWORD` sengaja ditolak (503) supaya data keuangan tidak kebuka publik.

## Filter tanggal dan interval (berlaku untuk seluruh halaman)

Di bagian atas halaman Ringkasan dan tiap entitas ada filter yang menempel saat di-scroll:

- **Periode**: tombol 7 hari, 30 hari, Bulan terakhir, Kuartal terakhir, Semua, atau **Kustom** (memunculkan tanggal Dari dan Sampai).
  Periode menentukan tanggal yang dihitung, jadi semua angka ikut berubah.
- **Kelompokkan per**: Otomatis (bawaan), Hari, Minggu, Bulan, Kuartal. Ini hanya mengubah jumlah kolom/baris di grafik dan tabel, bukan total.
  Otomatis memilih per hari (≤14 hari), per minggu (≤62 hari), per bulan (≤1 tahun), atau per kuartal. Pilihan yang lebih kasar dari
  rentang dinonaktifkan. Kolom bulan/kuartal yang terpotong rentang diberi tanggal sebenarnya, mis. "Okt-26 (25–31 Okt)".
- Di bawahnya ada ringkasan aktif (tanggal, jumlah hari, pengelompokan) dan tombol **Atur ulang**.

**Semua bagian di bawahnya mengikuti filter ini**:
peringatan dini, KPI, grafik dan tabel per interval, komposisi pendapatan dan beban, struktur biaya, konsentrasi, laba rugi,
neraca, arus kas, transaksi terbesar, pajak, pihak berelasi, dan matriks analisa. Di Ringkasan, filter yang sama menggerakkan
total gabungan, perbandingan entitas, posisi IC, dan peringatan per entitas.

**Navigasi antar bagian**: deretan chip di bawah filter dan tombol melayang **Bagian** (kanan bawah) yang tetap ada saat scroll.
Klik untuk loncat ke bagian itu (judulnya berhenti tepat di bawah bar filter), bagian yang sedang dibaca disorot, dan ada
pintasan **Ke atas**. Tutup panel dengan Escape atau klik di luar.

Cara kerjanya: server mengirim buku besar ringkas dari TB dan Entry Jurnal (`lib/ledger.ts`), lalu browser menghitung ulang
semuanya untuk rentang yang dipilih (`lib/engine.ts`). Penyesuaian di luar jurnal (mis. penyusutan dari tab Fixed Asset) dimasukkan
sebagai penyesuaian akhir bulan, jadi untuk rentang penuh dengan interval bulanan angkanya cocok dengan TB. Saldo (kas, piutang, aset)
adalah posisi di tanggal akhir, sedangkan arus (pendapatan, beban, kas masuk) dijumlahkan di dalam rentang.
Uji kecocokan: `npm run test:engine` (data sintetis, membandingkan mesin rentang dengan laporan bulanan TB).

## Analisis yang tersedia

- **Matriks analisa**: rasio likuiditas, solvabilitas, profitabilitas, umur piutang (DSO) dan utang (DPO), plus indikator CFO
  (runway dan burn kas, siklus konversi kas, konversi kas dari arus kas operasi, EBITDA, cakupan bunga, beban gaji, titik impas),
  per interval, dengan status Sehat/Waspada/Perlu perhatian untuk interval terakhir. Ambang batasnya ada di `lib/analysis.ts`.
- **Pajak**: saldo PPN dan PPh (dibayar dimuka dan utang), jatuh tempo masa pajak, dan monitor omzet terhadap batas Rp 4,8 M.
- **Pihak berelasi dan antar perusahaan (IC)**: saldo piutang dan utang, pendapatan dan beban IC; di Ringkasan ada posisi IC seluruh grup.
  Akun dikenali dari kolom "Pos Laporan Keuangan" (mis. "Utang pajak", "Pajak dibayar dimuka", "...pihak berelasi", "Beban keuangan")
  dan dari nama akun (penyusutan, amortisasi, antar perusahaan/IC); aturannya ada di `lib/classify.ts`.
- **Peringatan dini**: kas atau ekuitas negatif, runway pendek, rasio lancar di bawah 1, kontrol data gagal, saldo awal TB nol,
  akun bersaldo tidak wajar, bulan tanpa transaksi, pendapatan anjlok, rugi berturut-turut, umur piutang panjang, omzet mendekati
  batas Rp 4,8 M, jurnal ganda atau tanpa keterangan atau bertanggal masa depan, dan konsentrasi pendapatan. Ambang batas ada di `lib/alerts.ts`.
- **Struktur biaya dan konsentrasi**: porsi tiap pos biaya terhadap pendapatan dan total biaya, serta 5 pelanggan atau pemasok terbesar.
  Pelanggan dikenali dari nama di awal keterangan jurnal berformat "(PT Contoh) ...".
- Aging per invoice (30/60/90 hari) belum ada karena TB dan Entry Jurnal tidak memuat nomor invoice dan jatuh tempo.
- Bagian "Pengecekan data" (kontrol TB) berlaku untuk seluruh periode dan tidak ikut filter.

## Tombol "Buka spreadsheet"

Tampil di semua entitas. Kalau `<PREFIX>_SHEET_ID` diisi (mis. `DTY_SHEET_ID`, ID di antara `/d/` dan `/edit` pada link spreadsheet),
tombol membuka halaman edit. Kalau tidak, tombol memakai link publish-to-web, yang membuka tampilan publikasi (hanya baca).

## Catatan penting

- Link publish-to-web bisa dibaca **siapa pun yang punya link**, tanpa login. Jangan dibagikan. Untuk menutup:
  Publish to web → "Konten yang dipublikasikan & setelan" → **Hentikan publikasi**. Publikasi ulang menghasilkan link baru.
- CSV memuat angka sesuai tampilan sheet (dibulatkan ke Rupiah), jadi selisih beberapa Rupiah bisa muncul.
- Panel "Pengecekan data" memeriksa: total mutasi TB = 0, aset = liabilitas + ekuitas, dan baris jurnal yang
  tidak terposting (akun tidak ada di COA atau tanggal di luar periode).
- Status aging AR/AP tidak lagi ditampilkan (sumbernya tab AR/AP, yang tidak dibaca).
- Dua template TB didukung: (A) kolom "Mutasi Neto Bulanan (D+ / K-)" (Dorma) dan
  (B) empat kolom per bulan Mutasi D / Mutasi K / Saldo D / Saldo K (Hitaloka). Jangan ganti teks header
  (`*NoAkun`, `Pos Laporan Keuangan`, `Pos Arus Kas`, `Tipe`, `Laporan`) dan struktur blok bulan.

## Jalankan lokal

```bash
cp .env.example .env.local   # isi link CSV dan password
npm install
npm run dev
```

## Uji mesin tanpa Vercel

- `npx tsx scripts/try-tb.ts <folder berisi tb.csv dan ej.csv>` menampilkan ringkasan hasil hitung.
- `npx tsx scripts/test-tb.ts <folder berisi tb.csv, ej.csv, ref.json>` membandingkan dengan tab PL/BS/CF (Dorma).

## Tambah PT baru

Tambah satu objek di `lib/companies.ts` (slug, nama, prefix env), publish tab TB dan Entry Jurnal-nya,
isi `<PREFIX>_TB_CSV_URL` dan `<PREFIX>_EJ_CSV_URL`.

## Fallback Apps Script (opsional, lama)

Kalau `<PREFIX>_TB_CSV_URL` kosong tetapi `<PREFIX>_SCRIPT_URL` ada, dashboard memakai Apps Script
(`apps-script/Code.gs`) yang membaca tab PL, BS, CF, AR, AP dengan `SHEETS_TOKEN`. Tidak perlu dipakai bila semuanya CSV.
