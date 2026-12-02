import type { Bucket, View } from "./engine";

export type Tone = "ok" | "warn" | "bad" | "none";
export type Fmt = "x" | "pct" | "days" | "rp" | "months";

export interface Indicator {
  key: string;
  label: string;
  hint: string;
  fmt: Fmt;
  group:
    | "Likuiditas"
    | "Solvabilitas"
    | "Profitabilitas"
    | "Utang & piutang"
    | "Kas & modal kerja"
    | "EBITDA, bunga & biaya"
    | "Pajak"
    | "Antar entitas (pihak berelasi)";
  values: (number | null)[]; // per interval pada rentang yang dipilih
  tone: Tone; // penilaian interval terakhir
}

const div = (a: number, b: number): number | null => (Math.abs(b) < 1 ? null : a / b);

/** Tinggi = bagus. */
const high = (v: number | null, ok: number, warn: number): Tone =>
  v === null ? "none" : v >= ok ? "ok" : v >= warn ? "warn" : "bad";
/** Rendah = bagus. */
const low = (v: number | null, ok: number, warn: number): Tone =>
  v === null ? "none" : v <= ok ? "ok" : v <= warn ? "warn" : "bad";
const sign = (v: number | null): Tone => (v === null ? "none" : v >= 0 ? "ok" : "bad");
const signWarn = (v: number | null): Tone => (v === null ? "none" : v >= 0 ? "ok" : "warn");

/** Indikator per interval pada rentang yang dipilih. Ambang batas sengaja konservatif; sesuaikan di sini. */
export function buildIndicators(v: View): Indicator[] {
  const bs = v.buckets;
  if (!bs.length) return [];
  const out: Indicator[] = [];
  const add = (
    group: Indicator["group"],
    key: string,
    label: string,
    hint: string,
    fmt: Fmt,
    f: (b: Bucket) => number | null,
    tone: (x: number | null) => Tone
  ) => {
    const values = bs.map(f);
    out.push({ key, label, hint, fmt, group, values, tone: tone(values[values.length - 1] ?? null) });
  };
  const cl = (b: Bucket) => b.snap.currentLiabilities;
  const ocf = (b: Bucket) => b.cfOperating;

  // ---- likuiditas ----
  add("Likuiditas", "cr", "Rasio lancar", "Aset lancar ÷ liabilitas jangka pendek. Aman ≥ 1,5x", "x",
    (b) => (cl(b) > 0 ? div(b.snap.currentAssets, cl(b)) : null), (x) => high(x, 1.5, 1));
  add("Likuiditas", "qr", "Rasio cepat", "(Kas + piutang usaha) ÷ liabilitas jangka pendek. Aman ≥ 1x", "x",
    (b) => (cl(b) > 0 ? div(b.snap.cash + b.snap.receivables, cl(b)) : null), (x) => high(x, 1, 0.5));
  add("Likuiditas", "cash", "Rasio kas", "Kas ÷ liabilitas jangka pendek. Aman ≥ 0,2x", "x",
    (b) => (cl(b) > 0 ? div(b.snap.cash, cl(b)) : null), (x) => high(x, 0.2, 0.1));
  add("Likuiditas", "wc", "Modal kerja", "Aset lancar − liabilitas jangka pendek", "rp",
    (b) => b.snap.currentAssets - cl(b), sign);

  // ---- solvabilitas ----
  add("Solvabilitas", "der", "Debt to equity", "Total liabilitas ÷ ekuitas. Aman ≤ 1x (ekuitas negatif = bahaya)", "x",
    (b) => (b.snap.equity <= 0 ? null : div(b.snap.liabilities, b.snap.equity)), (x) => (x === null ? "bad" : low(x, 1, 2)));
  add("Solvabilitas", "dar", "Debt ratio", "Total liabilitas ÷ total aset. Aman ≤ 50%", "pct",
    (b) => div(b.snap.liabilities, b.snap.totalAssets), (x) => low(x, 0.5, 0.8));

  // ---- profitabilitas ----
  add("Profitabilitas", "gpm", "Gross margin", "Laba bruto ÷ pendapatan neto interval itu", "pct",
    (b) => div(b.grossProfit, b.revenue), (x) => high(x, 0.3, 0.15));
  add("Profitabilitas", "opm", "Operating margin", "Laba usaha ÷ pendapatan neto interval itu", "pct",
    (b) => div(b.operatingProfit, b.revenue), (x) => high(x, 0.1, 0));
  add("Profitabilitas", "npm", "Net margin", "Laba bersih ÷ pendapatan neto interval itu", "pct",
    (b) => div(b.netProfit, b.revenue), (x) => high(x, 0.1, 0));
  add("Profitabilitas", "roa", "ROA (kumulatif)", "Laba bersih sejak awal periode TB ÷ total aset (tidak disetahunkan)", "pct",
    (b) => div(b.cumNet, b.snap.totalAssets), (x) => high(x, 0.05, 0));
  add("Profitabilitas", "roe", "ROE (kumulatif)", "Laba bersih sejak awal periode TB ÷ ekuitas (tidak disetahunkan)", "pct",
    (b) => (b.snap.equity <= 0 ? null : div(b.cumNet, b.snap.equity)), (x) => high(x, 0.1, 0));

  // ---- utang & piutang ----
  const dso = (b: Bucket) => {
    const r = div(b.snap.receivables, b.revBase);
    return r === null ? null : r * b.baseDays;
  };
  const dio = (b: Bucket) => {
    if (Math.abs(b.snap.inventory) < 1) return 0;
    const r = div(b.snap.inventory, b.cogsBase);
    return r === null ? null : r * b.baseDays;
  };
  const dpo = (b: Bucket) => {
    const r = div(b.snap.payables, b.costBase);
    return r === null ? null : r * b.baseDays;
  };
  add("Utang & piutang", "ar", "Saldo piutang usaha", "Piutang usaha di akhir interval", "rp", (b) => b.snap.receivables, () => "none");
  add("Utang & piutang", "ap", "Saldo utang usaha", "Utang usaha di akhir interval", "rp", (b) => b.snap.payables, () => "none");
  add("Utang & piutang", "dso", "Umur piutang (DSO)", "Piutang akhir ÷ pendapatan × jumlah hari. Interval pendek memakai 30 hari terakhir. Aman ≤ 45 hari", "days",
    dso, (x) => low(x, 45, 90));
  add("Utang & piutang", "dpo", "Umur utang (DPO)", "Utang usaha akhir ÷ (beban pokok + usaha) × jumlah hari (estimasi)", "days", dpo, () => "none");
  add("Utang & piutang", "arap", "Piutang ÷ utang usaha", "Di atas 1x berarti tagihan ke pelanggan lebih besar dari tagihan pemasok", "x",
    (b) => div(b.snap.receivables, b.snap.payables), () => "none");
  add("Utang & piutang", "net", "Posisi piutang − utang", "Piutang usaha dikurangi utang usaha", "rp",
    (b) => b.snap.receivables - b.snap.payables, signWarn);

  // ---- kas & modal kerja ----
  add("Kas & modal kerja", "chg", "Perubahan kas bersih", "Kenaikan (turun) kas selama interval, dari arus kas operasi + investasi + pendanaan", "rp",
    (b) => b.netChange, () => "none");
  add("Kas & modal kerja", "burn", "Burn rate (per 30 hari)", "Rata-rata kas bersih keluar per 30 hari, dihitung dari 90 hari terakhir (0 = kas tidak turun)", "rp",
    (b) => b.burn ?? 0, () => "none");
  add("Kas & modal kerja", "runway", "Runway kas", "Kas ÷ burn rate. Aman ≥ 6 bulan, ≥ 3 bulan waspada", "months",
    (b) => (b.runway === null ? 999 : b.runway), (x) => high(x, 6, 3));
  add("Kas & modal kerja", "ocf", "Arus kas operasi", "Laba bersih disesuaikan perubahan modal kerja (metode tidak langsung)", "rp", ocf, signWarn);
  add("Kas & modal kerja", "fcf", "Free cash flow", "Arus kas operasi + arus kas investasi", "rp",
    (b) => ocf(b) + b.cfInvesting, signWarn);
  add("Kas & modal kerja", "conv", "Konversi kas (kumulatif)", "Arus kas operasi ÷ laba bersih sejak awal periode TB. Aman ≥ 80%; kosong bila laba kumulatif ≤ 0", "pct",
    (b) => (b.cumNet > 0 ? div(b.cumOcf, b.cumNet) : null), (x) => high(x, 0.8, 0.5));
  add("Kas & modal kerja", "dio", "Umur persediaan (DIO)", "Persediaan ÷ beban pokok × jumlah hari", "days", dio, () => "none");
  add("Kas & modal kerja", "ccc", "Siklus konversi kas (CCC)", "DSO + DIO − DPO. Makin pendek makin baik; negatif berarti pemasok membiayai operasional", "days",
    (b) => {
      const a = dso(b);
      const i = dio(b);
      const p = dpo(b);
      return a === null || i === null ? null : a + i - (p ?? 0);
    }, (x) => low(x, 45, 90));

  // ---- EBITDA, bunga & biaya ----
  add("EBITDA, bunga & biaya", "ebitda", "EBITDA", "Laba usaha + penyusutan & amortisasi", "rp", (b) => b.ebitda, sign);
  add("EBITDA, bunga & biaya", "ebitdam", "Margin EBITDA", "EBITDA ÷ pendapatan neto interval itu. Aman ≥ 15%", "pct",
    (b) => div(b.ebitda, b.revenue), (x) => high(x, 0.15, 0));
  add("EBITDA, bunga & biaya", "int", "Beban bunga", "Beban keuangan (bunga bank, sewa, antar perusahaan)", "rp", (b) => b.interest, () => "none");
  add("EBITDA, bunga & biaya", "icr", "Cakupan bunga", "EBITDA ÷ beban bunga. Aman ≥ 3x; kosong bila tidak ada bunga", "x",
    (b) => (b.interest > 1 ? div(b.ebitda, b.interest) : null), (x) => (x === null ? "none" : high(x, 3, 1.5)));
  add("EBITDA, bunga & biaya", "payroll", "Beban gaji ÷ pendapatan", "Beban karyawan + tenaga kerja langsung ÷ pendapatan neto. Wajar ≤ 40% untuk jasa", "pct",
    (b) => div(b.payroll, b.revenue), (x) => low(x, 0.4, 0.6));
  const gm = (b: Bucket) => div(b.grossProfit, b.revenue);
  add("EBITDA, bunga & biaya", "bep", "Titik impas pendapatan", "Beban usaha ÷ gross margin interval itu (beban usaha dianggap tetap)", "rp",
    (b) => {
      const g = gm(b);
      return g === null || g <= 0.01 ? null : b.opex / g;
    }, () => "none");
  add("EBITDA, bunga & biaya", "mos", "Pendapatan ÷ titik impas", "Di atas 1x berarti sudah melewati titik impas", "x",
    (b) => {
      const g = gm(b);
      return g === null || g <= 0.01 || b.opex < 1 ? null : b.revenue / (b.opex / g);
    }, (x) => high(x, 1.2, 1));

  // ---- pajak ----
  add("Pajak", "taxpre", "Pajak dibayar dimuka", "PPN masukan + PPh dibayar dimuka (aset)", "rp", (b) => b.snap.taxPre, () => "none");
  add("Pajak", "taxpay", "Utang pajak", "PPN keluaran + utang PPh + pajak lainnya (liabilitas)", "rp", (b) => b.snap.taxPay, () => "none");
  add("Pajak", "taxnet", "Posisi pajak bersih", "Utang pajak − pajak dibayar dimuka (positif = kurang bayar)", "rp",
    (b) => b.snap.taxPay - b.snap.taxPre, () => "none");
  add("Pajak", "pkp", "Omzet ÷ batas Rp 4,8 M", "Omzet bruto kumulatif sejak awal periode TB ÷ Rp 4,8 miliar (batas PKP dan PPh final UMKM). Konfirmasi ke konsultan pajak", "pct",
    (b) => b.cumGross / 4.8e9, (x) => low(x, 0.75, 0.95));

  // ---- antar entitas ----
  add("Antar entitas (pihak berelasi)", "relrec", "Piutang pihak berelasi", "Termasuk antar perusahaan (IC), pemegang saham, dan usaha berelasi", "rp",
    (b) => b.snap.relRec, () => "none");
  add("Antar entitas (pihak berelasi)", "relpay", "Utang pihak berelasi", "Termasuk antar perusahaan (IC), pemegang saham, dan usaha berelasi", "rp",
    (b) => b.snap.relPay, () => "none");
  add("Antar entitas (pihak berelasi)", "relnet", "Posisi bersih berelasi", "Piutang − utang pihak berelasi (positif = entitas ini menalangi pihak lain)", "rp",
    (b) => b.snap.relRec - b.snap.relPay, () => "none");
  add("Antar entitas (pihak berelasi)", "icrev", "Pendapatan antar perusahaan", "Pendapatan dari entitas lain dalam grup", "rp", (b) => b.icRev, () => "none");
  add("Antar entitas (pihak berelasi)", "iccost", "Beban antar perusahaan", "Beban pokok dan beban usaha ke entitas lain dalam grup", "rp", (b) => b.icCost, () => "none");

  return out;
}

/** Runway kas di akhir rentang. */
export function runwayOf(v: View): { cash: number; burn: number; months: number | null; state: "negatif" | "aman" | "terbatas" } | null {
  const b = v.buckets[v.buckets.length - 1];
  if (!b) return null;
  const cash = b.snap.cash;
  if (cash <= 0) return { cash, burn: b.burn ?? 0, months: 0, state: "negatif" };
  if (b.burn === null) return { cash, burn: 0, months: null, state: "aman" };
  return { cash, burn: b.burn, months: cash / b.burn, state: "terbatas" };
}

export function fmtValue(v: number | null, f: Fmt): string {
  if (v === null || !isFinite(v)) return "–";
  if (Math.abs(v) < 1e-9) v = 0; // hindari "-0"
  const nf = (d: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: d });
  if (f === "x") return nf(2).format(v) + "x";
  if (f === "pct") return nf(1).format(v * 100) + "%";
  if (f === "months") return v >= 999 ? "Aman" : nf(1).format(v) + " bln";
  if (f === "days") return nf(0).format(Math.abs(v) < 0.5 ? 0 : v) + " hari";
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${nf(2).format(a / 1e9)} M`;
  if (a >= 1e6) return `${s}${nf(1).format(a / 1e6)} jt`;
  if (a >= 1e3) return `${s}${nf(0).format(a / 1e3)} rb`;
  return `${s}${nf(0).format(a)}`;
}
