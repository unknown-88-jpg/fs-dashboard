// Uji mesin rentang tanggal (lib/engine.ts) terhadap mesin TB bulanan (lib/tb.ts) memakai data sintetis.
// Jalankan: npx tsx scripts/test-engine.ts
import { writeFileSync } from "node:fs";
import { buildModelFromTB } from "../lib/tb";
import { autoInterval, computeView, fmtRange, prepare, toInt, toMs, type Interval } from "../lib/engine";
import type { Cell } from "../lib/parse";

// ---------- data sintetis ----------
let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const money = (lo: number, hi: number) => Math.round((lo + rnd() * (hi - lo)) / 1000) * 1000;

interface A { no: number; name: string; pos: string; cf: string; rep: "Neraca" | "Laba Rugi"; open: number }
const COA: A[] = [
  { no: 110101, name: "Kas Kecil", pos: "Kas dan setara kas", cf: "Kas", rep: "Neraca", open: 10e6 },
  { no: 110201, name: "Bank BCA", pos: "Kas dan setara kas", cf: "Kas", rep: "Neraca", open: 40e6 },
  { no: 110401, name: "Piutang Usaha", pos: "Piutang usaha - pihak ketiga, neto", cf: "Piutang usaha", rep: "Neraca", open: 20e6 },
  { no: 110601, name: "Piutang Antar Perusahaan (IC)", pos: "Piutang pihak berelasi", cf: "Piutang pihak berelasi", rep: "Neraca", open: 0 },
  { no: 110801, name: "Persediaan", pos: "Persediaan", cf: "Persediaan", rep: "Neraca", open: 10e6 },
  { no: 111001, name: "PPN Masukan", pos: "Pajak dibayar dimuka", cf: "Pajak dibayar dimuka", rep: "Neraca", open: 0 },
  { no: 120101, name: "Peralatan", pos: "Aset tetap - neto", cf: "Perolehan aset tetap", rep: "Neraca", open: 100e6 },
  { no: 120201, name: "Akum. Penyusutan - Peralatan", pos: "Aset tetap - neto", cf: "Penyusutan", rep: "Neraca", open: 0 },
  { no: 210101, name: "Utang Usaha - Pihak Ketiga", pos: "Utang usaha - pihak ketiga", cf: "Utang usaha", rep: "Neraca", open: -15e6 },
  { no: 210201, name: "Utang Antar Perusahaan (IC)", pos: "Utang pihak berelasi", cf: "Utang pihak berelasi", rep: "Neraca", open: 0 },
  { no: 210301, name: "PPN Keluaran", pos: "Utang pajak", cf: "Utang pajak", rep: "Neraca", open: 0 },
  { no: 210501, name: "Utang Bank Jangka Pendek", pos: "Pinjaman jangka pendek", cf: "Pinjaman bank", rep: "Neraca", open: 0 },
  { no: 310101, name: "Modal Saham", pos: "Modal saham", cf: "Setoran modal", rep: "Neraca", open: -165e6 },
  { no: 410101, name: "Penjualan Jasa", pos: "Pendapatan jasa", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 410201, name: "Pendapatan Antar Perusahaan (IC)", pos: "Pendapatan antar perusahaan", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 410901, name: "Retur Penjualan", pos: "Retur dan potongan penjualan", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 510101, name: "Beban Pokok Jasa", pos: "Beban pokok pendapatan", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 530101, name: "Gaji Tenaga Kerja Langsung", pos: "Tenaga kerja langsung", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 610101, name: "Gaji Pokok", pos: "Beban karyawan", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 620601, name: "Penyusutan Peralatan", pos: "Beban penyusutan dan amortisasi", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 620701, name: "Beban Umum", pos: "Beban umum lainnya", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 620706, name: "Beban Manajemen Antar Perusahaan (IC)", pos: "Beban umum lainnya", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 710101, name: "Pendapatan Bunga", pos: "Pendapatan keuangan", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 720101, name: "Beban Bunga Bank", pos: "Beban keuangan", cf: "", rep: "Laba Rugi", open: 0 },
  { no: 810101, name: "Beban Pajak Kini", pos: "Beban pajak kini", cf: "", rep: "Laba Rugi", open: 0 },
];
const A_ = Object.fromEntries(COA.map((a) => [a.no, a]));
const MONTHS = [
  { label: "Sep-26", y: 2026, m: 9 }, { label: "Okt-26", y: 2026, m: 10 }, { label: "Nov-26", y: 2026, m: 11 }, { label: "Des-26", y: 2026, m: 12 },
];

interface J { y: number; m: number; d: number; desc: string; amt: number; deb: number; cre: number }
function genJournal(): J[] {
  const out: J[] = [];
  const customers = ["(PT Alfa Jaya)", "(PT Beta Makmur)", "(CV Gamma)", "(PT Delta)"];
  for (const mo of MONTHS.slice(0, 3)) {
    for (let k = 0; k < 40; k++) {
      const d = 1 + Math.floor(rnd() * 28);
      const cust = pick(customers);
      const add = (desc: string, amt: number, deb: number, cre: number) => out.push({ y: mo.y, m: mo.m, d, desc, amt, deb, cre });
      switch (Math.floor(rnd() * 14)) {
        case 0: add(`${cust} Invoice jasa`, money(5e6, 40e6), 110401, 410101); break;
        case 1: add(`${cust} Pelunasan invoice`, money(3e6, 30e6), 110201, 110401); break;
        case 2: add(`${cust} Penjualan tunai`, money(1e6, 9e6), 110201, 410101); break;
        case 3: add(`${cust} Retur`, money(5e5, 3e6), 410901, 110401); break;
        case 4: add("Beli persediaan", money(2e6, 12e6), 110801, 210101); break;
        case 5: add("HPP", money(2e6, 10e6), 510101, 110801); break;
        case 6: add("Bayar pemasok", money(2e6, 10e6), 210101, 110201); break;
        case 7: add("Gaji karyawan", money(8e6, 14e6), 610101, 110201); break;
        case 8: add("Upah langsung", money(3e6, 6e6), 530101, 110201); break;
        case 9: add("", money(5e5, 2e6), 620701, 110101); break; // tanpa keterangan
        case 10: add("PPN masukan pembelian", money(5e5, 2e6), 111001, 110201); break;
        case 11: add("Pinjaman bank", money(10e6, 20e6), 110201, 210501); add("Bunga bank", money(2e5, 8e5), 720101, 110201); break;
        case 12: add("Talangan ke PT Induk", money(2e6, 8e6), 110601, 110201); add("Jasa manajemen grup", money(1e6, 4e6), 620706, 210201); add("(PT Induk) Pendapatan IC", money(3e6, 6e6), 110601, 410201); break;
        default: add("Beli peralatan", money(5e6, 12e6), 120101, 110201); add("Bayar pajak", money(1e6, 3e6), 810101, 210301); break;
      }
    }
  }
  // duplikat sengaja
  out.push({ y: 2026, m: 10, d: 12, desc: "Uang masuk termin", amt: 5e6, deb: 110201, cre: 110401 });
  out.push({ y: 2026, m: 10, d: 12, desc: "Uang masuk termin", amt: 5e6, deb: 110201, cre: 110401 });
  return out;
}

function build() {
  const J_ = genJournal();
  const mut: Record<number, number[]> = {};
  for (const a of COA) mut[a.no] = [0, 0, 0, 0];
  for (const j of J_) {
    const i = MONTHS.findIndex((m) => m.m === j.m);
    mut[j.deb][i] += j.amt;
    mut[j.cre][i] -= j.amt;
  }
  // penyusutan di luar jurnal (seperti dari tab Fixed Asset)
  for (let i = 0; i < 4; i++) {
    mut[620601][i] += 1.5e6;
    mut[120201][i] -= 1.5e6;
  }
  const tb: Cell[][] = [
    ["TB"],
    ["", "", "Saldo Awal Neto", "Mutasi Neto Bulanan (D+ / K-)", "", "", "", "Pemetaan"],
    ["*NoAkun", "*NamaAkun", "D+/K-", ...MONTHS.map((m) => m.label), "Pos Laporan Keuangan", "Pos Arus Kas", "Tipe", "Laporan"],
    [100000, "ASET", 0, 0, 0, 0, 0, "", "", "Header", "Neraca"],
    ...COA.map((a) => [a.no, a.name, a.open, ...mut[a.no], a.pos, a.cf, "Detail", a.rep] as Cell[]),
  ];
  const ej: Cell[][] = [
    ["Tanggal", "Keterangan", "Ref", "Nominal", "COA 1", "Nama COA 1", "COA 2", "Nama COA 2"],
    ...J_.map((j, i) => [
      `${j.y}-${String(j.m).padStart(2, "0")}-${String(j.d).padStart(2, "0")} 00:00:00`, j.desc, `JB-${i}`, j.amt,
      j.deb, A_[j.deb].name, j.cre, A_[j.cre].name,
    ] as Cell[]),
  ];
  return { model: buildModelFromTB(tb, ej), mut };
}

// ---------- pembanding ----------
let fails = 0;
let checks = 0;
const close = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;
function eq(name: string, a: number, b: number, tol = 1) {
  checks++;
  if (!close(a, b, tol)) {
    fails++;
    console.log(`  GAGAL ${name}: mesin=${a.toFixed(2)} tb=${b.toFixed(2)}`);
  }
}

const { model: m, mut } = build();
// saldo akun hasil hitung langsung dari data generator (referensi independen)
const balOf = (no: number, i: number) => A_[no].open + mut[no].slice(0, i + 1).reduce((x, y) => x + y, 0);
const L = m.ledger!;
console.log(`akun ${L.accts.length}, baris jurnal ${L.lines.length}, penyesuaian ${L.adj.length}, bulan ${m.months.join(" ")}`);
if (process.env.DUMP_LEDGER) writeFileSync(process.env.DUMP_LEDGER, JSON.stringify({ ledger: L, controls: m.controls }));
const P = prepare(L);

// 1) rentang penuh, interval bulanan == laporan bulanan TB
{
  const v = computeView(P, L.start, L.end, "month");
  eq("jumlah bucket", v.buckets.length, m.months.length, 0);
  v.buckets.forEach((b, i) => {
    const t = (k: string) => `[${m.months[i]}] ${k}`;
    eq(t("pendapatan bruto"), b.revenueGross, m.pl.revenueGross.m[i]);
    eq(t("retur"), b.returns, m.pl.returns.m[i]);
    eq(t("pendapatan neto"), b.revenue, m.pl.revenue.m[i]);
    eq(t("beban pokok"), b.cogs, m.pl.cogs.m[i]);
    eq(t("laba bruto"), b.grossProfit, m.pl.grossProfit.m[i]);
    eq(t("beban usaha"), b.opex, m.pl.opex.m[i]);
    eq(t("laba usaha"), b.operatingProfit, m.pl.operatingProfit.m[i]);
    eq(t("lain-lain"), b.otherNet, m.pl.otherNet.m[i]);
    eq(t("pajak"), b.tax, m.pl.tax.m[i]);
    eq(t("laba bersih"), b.netProfit, m.pl.netProfit.m[i]);
    eq(t("arus kas operasi"), b.cfOperating, m.cf.operating.m[i]);
    eq(t("arus kas investasi"), b.cfInvesting, m.cf.investing.m[i]);
    eq(t("arus kas pendanaan"), b.cfFinancing, m.cf.financing.m[i]);
    eq(t("kenaikan kas"), b.netChange, m.cf.netChange.m[i]);
    const bs = m.bs.perMonth[i];
    eq(t("kas"), b.snap.cash, bs.cash);
    eq(t("piutang"), b.snap.receivables, bs.receivables);
    eq(t("aset lancar"), b.snap.currentAssets, bs.currentAssets);
    eq(t("aset tidak lancar"), b.snap.nonCurrentAssets, bs.nonCurrentAssets);
    eq(t("total aset"), b.snap.totalAssets, bs.totalAssets);
    eq(t("liabilitas"), b.snap.liabilities, bs.liabilities);
    eq(t("ekuitas"), b.snap.equity, bs.equity);
    eq(t("utang usaha"), b.snap.payables, -balOf(210101, i));
    eq(t("liabilitas jk pendek"), b.snap.currentLiabilities, -(balOf(210101, i) + balOf(210201, i) + balOf(210301, i) + balOf(210501, i)));
    eq(t("persediaan"), b.snap.inventory, balOf(110801, i));
    eq(t("utang bank"), b.snap.debt, -balOf(210501, i));
    eq(t("penyusutan"), b.dep, mut[620601][i]);
    eq(t("bunga"), b.interest, mut[720101][i]);
    eq(t("gaji"), b.payroll, mut[530101][i] + mut[610101][i]);
    eq(t("pajak dimuka"), b.snap.taxPre, balOf(111001, i));
    eq(t("utang pajak"), b.snap.taxPay, -balOf(210301, i));
    eq(t("piutang berelasi"), b.snap.relRec, balOf(110601, i));
    eq(t("utang berelasi"), b.snap.relPay, -balOf(210201, i));
    eq(t("piutang IC"), b.snap.icRec, balOf(110601, i));
    eq(t("utang IC"), b.snap.icPay, -balOf(210201, i));
    eq(t("pendapatan IC"), b.icRev, -mut[410201][i]);
    eq(t("beban IC"), b.icCost, mut[620706][i]);
  });
  // komposisi pos biaya = baris TB
  const sumLines = (ls: { ytd: number }[]) => ls.reduce((s, x) => s + x.ytd, 0);
  eq("total komposisi beban pokok", sumLines(v.cogsLines), m.pl.cogs.ytd);
  eq("total komposisi beban usaha", sumLines(v.opexLines), m.pl.opex.ytd);
  eq("total komposisi pendapatan", sumLines(v.revenueLines), m.pl.revenueGross.ytd);
}

// 2) konsistensi lintas interval dan sub-rentang
{
  const ivs: Interval[] = ["day", "week", "month", "quarter"];
  const full = computeView(P, L.start, L.end, "month");
  for (const iv of ivs) {
    const v = computeView(P, L.start, L.end, iv);
    eq(`[${iv}] pendapatan total`, v.tot.revenue, full.tot.revenue);
    eq(`[${iv}] laba bersih total`, v.tot.netProfit, full.tot.netProfit);
    eq(`[${iv}] kas akhir`, v.endSnap.cash, full.endSnap.cash);
    eq(`[${iv}] piutang akhir`, v.endSnap.receivables, full.endSnap.receivables);
    eq(`[${iv}] ekuitas akhir`, v.endSnap.equity, full.endSnap.equity);
    eq(`[${iv}] arus kas operasi total`, v.tot.cfOperating, full.tot.cfOperating);
    eq(`[${iv}] kas masuk total`, v.tot.cashIn, full.tot.cashIn);
  }
  // sub-rentang: aditif dan saldo menyambung
  const cut = 20261015;
  const a = computeView(P, L.start, cut, "week");
  const b = computeView(P, cut + 1, L.end, "week");
  for (const k of ["revenue", "cogs", "opex", "netProfit", "cashIn", "cashOut", "arNew", "arPaid", "cfOperating", "ebitda"] as const) {
    eq(`[sub] ${k} aditif`, a.tot[k] + b.tot[k], full.tot[k]);
  }
  eq("[sub] saldo kas menyambung", b.startSnap.cash, a.endSnap.cash);
  eq("[sub] saldo piutang menyambung", b.startSnap.receivables, a.endSnap.receivables);
  eq("[sub] ekuitas menyambung", b.startSnap.equity, a.endSnap.equity);
  eq("[sub] aset = liabilitas + ekuitas (akhir a)", a.endSnap.totalAssets, a.endSnap.liabilities + a.endSnap.equity);
  eq("[sub] aset = liabilitas + ekuitas (akhir b)", b.endSnap.totalAssets, b.endSnap.liabilities + b.endSnap.equity);
  // rentang satu hari dan rentang kosong tidak boleh error
  const one = computeView(P, 20261012, 20261012, "day");
  eq("[1 hari] satu bucket", one.buckets.length, 1, 0);
  const none = computeView(P, 20261201, 20261130, "day");
  eq("[kosong] nol bucket", none.buckets.length, 0, 0);
  // filter berubah -> hasil berubah
  const early = computeView(P, 20260901, 20260930, "month");
  const late = computeView(P, 20261001, 20261031, "month");
  checks++;
  if (close(early.tot.revenue, late.tot.revenue, 1) || close(early.endSnap.cash, late.endSnap.cash, 1)) {
    fails++;
    console.log("  GAGAL filter tidak mengubah hasil");
  }
  // konsentrasi dan kualitas
  eq("[journal] jumlah baris", full.journal.count, L.lines.length, 0);
  eq("[journal] tanpa keterangan", full.journal.noDesc, L.lines.filter((l) => l[6] & 1).length, 0);
  checks++;
  if (!full.journal.dupes.length) { fails++; console.log("  GAGAL duplikat tidak terdeteksi"); }
  const oct = computeView(P, 20261001, 20261031, "month");
  const nov = computeView(P, 20261101, 20261130, "month");
  checks++;
  if (!oct.journal.dupes.length || nov.journal.dupes.length) { fails++; console.log("  GAGAL duplikat tidak mengikuti rentang"); }
  checks++;
  if (!full.revConc.top.length || !/Alfa|Beta|Gamma|Delta/.test(full.revConc.top[0].name)) { fails++; console.log("  GAGAL konsentrasi pelanggan", full.revConc.top[0]); }
  void toInt; void toMs;
}

// 3) label kolom dan pengelompokan otomatis
{
  const lab = (f: number, t: number, iv: Interval) => computeView(P, f, t, iv).buckets.map((b) => b.label);
  const is = (name: string, ok: boolean) => {
    checks++;
    if (!ok) { fails++; console.log(`  GAGAL ${name}`); }
  };
  is("[label] bulan terpotong diberi tanggal", lab(20261025, 20261031, "month")[0] === "Okt-26 (25–31 Okt)");
  is("[label] kuartal terpotong diberi tanggal", lab(20261025, 20261031, "quarter")[0] === "Q4 2026 (25–31 Okt)");
  is("[label] bulan penuh tanpa keterangan tambahan", lab(20261001, 20261031, "month")[0] === "Okt-26");
  is("[label] bulan terpotong lintas bulan", lab(20260915, 20261105, "month").join("|") === "Sep-26 (15–30 Sep)|Okt-26|Nov-26 (1–5 Nov)");
  is("[label] mingguan memakai tanggal sebenarnya", lab(20261025, 20261031, "week").join("|") === "25 Okt|26 Okt – 31 Okt");
  is("[rentang] satu bulan", fmtRange(toMs(20261025), toMs(20261031)) === "25–31 Okt 2026");
  is("[rentang] lintas bulan", fmtRange(toMs(20261025), toMs(20261103)) === "25 Okt – 3 Nov 2026");
  is("[rentang] lintas tahun", fmtRange(toMs(20261225), toMs(20270103)) === "25 Des 2026 – 3 Jan 2027");
  is("[rentang] satu hari", fmtRange(toMs(20261012), toMs(20261012)) === "12 Okt 2026");
  is("[otomatis] 7 hari per hari", autoInterval(7) === "day");
  is("[otomatis] 14 hari per hari", autoInterval(14) === "day");
  is("[otomatis] 30 hari per minggu", autoInterval(30) === "week");
  is("[otomatis] 91 hari per bulan", autoInterval(91) === "month");
  is("[otomatis] 122 hari per bulan", autoInterval(122) === "month");
  is("[otomatis] 400 hari per kuartal", autoInterval(400) === "quarter");
}

console.log(`${checks - fails}/${checks} pemeriksaan lolos`);
process.exit(fails ? 1 : 0);
