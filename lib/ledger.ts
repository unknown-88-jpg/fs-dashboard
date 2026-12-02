// Buku besar ringkas dari TB + Entry Jurnal, dikirim ke browser supaya semua analisis bisa dihitung ulang
// untuk rentang tanggal dan interval apa pun (lihat lib/engine.ts).

export interface LAcct {
  no: number;
  name: string;
  pos: string; // Pos Laporan Keuangan
  cf: string; // Pos Arus Kas
  rep: "N" | "L"; // Neraca / Laba rugi
  open: number; // saldo awal, D+ / K-
}

/** [tanggal yyyymmdd, indeks akun debit, indeks akun kredit, nominal, indeks pihak, indeks keterangan, flags] */
export type LLine = [number, number, number, number, number, number, number];
/** Penyesuaian di luar jurnal (mis. penyusutan dari tab Fixed Asset): [tanggal akhir bulan, indeks akun, nilai D+ / K-] */
export type LAdj = [number, number, number];

export const F_NODESC = 1; // baris tanpa keterangan
export const F_FUTURE = 2; // bertanggal setelah hari ini

export interface LDupe {
  desc: string;
  d: number; // yyyymmdd
  amount: number;
  count: number;
}

export interface Ledger {
  accts: LAcct[];
  lines: LLine[]; // urut tanggal
  adj: LAdj[]; // urut tanggal
  parties: string[]; // nama pelanggan/pemasok untuk konsentrasi
  descs: string[]; // keterangan unik (kosong di Ringkasan supaya payload kecil)
  dupes: LDupe[];
  start: number; // hari pertama bulan pertama di TB
  end: number; // hari terakhir bulan terakhir di TB
  openingZero: boolean; // semua saldo awal neraca nol
}
