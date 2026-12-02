// Mesin rentang tanggal: menghitung ulang laba rugi, neraca, arus kas, rasio, pajak, pihak berelasi, struktur biaya,
// dan konsentrasi untuk rentang tanggal + interval apa pun dari buku besar ringkas (lib/ledger.ts).
// Fungsi murni, aman dijalankan di browser. Pada rentang penuh dengan interval bulanan, hasilnya sama dengan
// laporan bulanan dari TB (diuji di scripts/test-engine.ts).

import {
  isApA, isArA, isCash, isContra, isDebtA, isDep, isFinancingLabel, isIcCost, isIcName, isIcRev, isInt,
  isInvestingLabel, isInventory, isPay, isRelPay, isRelRec, isReturn, isTaxPayA, isTaxPre, lead,
} from "./classify";
import { F_FUTURE, F_NODESC, type LDupe, type Ledger } from "./ledger";

export type Interval = "day" | "week" | "month" | "quarter";
export const DAY = 86400000;
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

// ---------- tanggal ----------
export const toMs = (i: number) => Date.UTC(Math.floor(i / 10000), (Math.floor(i / 100) % 100) - 1, i % 100);
export const toInt = (ms: number) => {
  const d = new Date(ms);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};
export const isoOf = (i: number) => {
  const s = String(i);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};
export const fromIso = (s: string) => Number(s.replace(/-/g, ""));
export const fmtDmy = (i: number) => {
  const s = String(i);
  return `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}`;
};

export function bucketStart(ms: number, iv: Interval): number {
  const d = new Date(ms);
  if (iv === "day") return ms;
  if (iv === "week") return ms - ((d.getUTCDay() + 6) % 7) * DAY; // Senin
  if (iv === "month") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1);
}
export function nextStart(ms: number, iv: Interval): number {
  const d = new Date(ms);
  if (iv === "day") return ms + DAY;
  if (iv === "week") return ms + 7 * DAY;
  if (iv === "month") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
}
export function bucketLabel(lo: number, hi: number, iv: Interval): string {
  const a = new Date(lo);
  const b = new Date(hi);
  const dm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")} ${MON[d.getUTCMonth()]}`;
  if (iv === "day") return `${dm(a)} ${String(a.getUTCFullYear()).slice(2)}`;
  if (iv === "week") return lo === hi ? dm(a) : `${dm(a)} – ${dm(b)}`;
  if (iv === "month") return `${MON[a.getUTCMonth()]}-${String(a.getUTCFullYear()).slice(2)}`;
  return `Q${Math.floor(a.getUTCMonth() / 3) + 1} ${a.getUTCFullYear()}`;
}
export const daysIn = (lo: number, hi: number) => Math.round((hi - lo) / DAY) + 1;

/** Pengelompokan otomatis menurut panjang rentang (hari): ≤14 per hari, ≤62 per minggu, ≤366 per bulan, selebihnya per kuartal. */
export const autoInterval = (spanDays: number): Interval =>
  spanDays <= 14 ? "day" : spanDays <= 62 ? "week" : spanDays <= 366 ? "month" : "quarter";

/** "25–31 Okt 2026", "25 Okt – 3 Nov 2026", atau lengkap bila beda tahun. */
export function fmtRange(lo: number, hi: number): string {
  const a = new Date(lo);
  const b = new Date(hi);
  const d = (x: Date) => x.getUTCDate();
  const m = (x: Date) => MON[x.getUTCMonth()];
  const y = (x: Date) => x.getUTCFullYear();
  if (lo === hi) return `${d(a)} ${m(a)} ${y(a)}`;
  if (y(a) !== y(b)) return `${d(a)} ${m(a)} ${y(a)} – ${d(b)} ${m(b)} ${y(b)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${d(a)} ${m(a)} – ${d(b)} ${m(b)} ${y(a)}`;
  return `${d(a)}–${d(b)} ${m(a)} ${y(a)}`;
}
/** Versi pendek tanpa tahun untuk label kolom: "25–31 Okt". */
function fmtShort(lo: number, hi: number): string {
  const a = new Date(lo);
  const b = new Date(hi);
  const m = (x: Date) => MON[x.getUTCMonth()];
  if (lo === hi) return `${a.getUTCDate()} ${m(a)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${a.getUTCDate()} ${m(a)} – ${b.getUTCDate()} ${m(b)}`;
  return `${a.getUTCDate()}–${b.getUTCDate()} ${m(a)}`;
}

// ---------- persiapan (sekali per entitas) ----------
interface AF {
  rep: "N" | "L";
  lead: string;
  cash: boolean;
  ar: boolean;
  ap: boolean;
  ret: boolean;
  inv: boolean;
  debt: boolean;
  dep: boolean;
  int: boolean;
  pay: boolean;
  taxPre: boolean;
  taxPay: boolean;
  relRec: boolean;
  relPay: boolean;
  icName: boolean;
  icRev: boolean;
  icCost: boolean;
  contra: boolean;
  cur: boolean; // akun 11xxxx (aset lancar)
  cl: boolean; // akun 21xxxx (liabilitas jangka pendek)
  cfKind: 0 | 1 | 2; // 0 operasi, 1 investasi, 2 pendanaan
  grp: string;
  name: string;
}

interface Flow {
  revGross: number; ret: number; cogs: number; opex: number; other: number; tax: number; unk: number;
  dep: number; int: number; pay: number; icRev: number; icCost: number;
  cfInv: number; cfFin: number; cfOpAdj: number; cashBal: number;
  cashIn: number; cashOut: number; arNew: number; arPaid: number; apNew: number; apPaid: number;
  lines: number;
}
const newFlow = (): Flow => ({
  revGross: 0, ret: 0, cogs: 0, opex: 0, other: 0, tax: 0, unk: 0, dep: 0, int: 0, pay: 0, icRev: 0, icCost: 0,
  cfInv: 0, cfFin: 0, cfOpAdj: 0, cashBal: 0, cashIn: 0, cashOut: 0, arNew: 0, arPaid: 0, apNew: 0, apPaid: 0, lines: 0,
});
const netOf = (f: Flow) => f.revGross + f.ret - f.cogs - f.opex + f.other - f.tax - f.unk;

export interface Prepared {
  L: Ledger;
  f: AF[];
  pd: number[]; // tanggal posting (urut)
  pa: number[];
  pv: number[];
  openCash: number;
  // tabel harian kumulatif (nilai setelah semua posting pada hari itu)
  dayMs: number[];
  cumCash: number[];
  cumRev: number[];
  cumCost: number[];
  cumCogs: number[];
  cumNet: number[];
  cumOcf: number[];
  cumGross: number[];
  startMs: number;
  endMs: number;
  firstMs: number; // tanggal posting pertama
  lastMs: number; // tanggal posting terakhir
}

function applyPosting(a: AF, v: number, F: Flow) {
  if (a.rep === "L") {
    switch (a.lead) {
      case "4": if (a.ret) F.ret += -v; else F.revGross += -v; break;
      case "5": F.cogs += v; break;
      case "6": F.opex += v; break;
      case "7": F.other += -v; break;
      case "8": F.tax += v; break;
      default: F.unk += v;
    }
    if (a.dep) F.dep += v;
    if (a.int) F.int += v;
    if (a.pay) F.pay += v;
    if (a.icRev) F.icRev += -v;
    if (a.icCost) F.icCost += v;
  } else {
    if (a.cash) {
      F.cashBal += v; // kas tidak ikut arus kas, hanya hasilnya
      return;
    }
    if (a.cfKind === 1) F.cfInv += -v;
    else if (a.cfKind === 2) F.cfFin += -v;
    else F.cfOpAdj += -v;
  }
}

export function prepare(L: Ledger): Prepared {
  const f: AF[] = L.accts.map((a) => ({
    rep: a.rep,
    lead: lead(a),
    cash: isCash(a),
    ar: isArA(a),
    ap: isApA(a),
    ret: isReturn(a),
    inv: isInventory(a),
    debt: isDebtA(a),
    dep: isDep(a),
    int: isInt(a),
    pay: isPay(a),
    taxPre: isTaxPre(a),
    taxPay: isTaxPayA(a),
    relRec: isRelRec(a),
    relPay: isRelPay(a),
    icName: isIcName(a),
    icRev: isIcRev(a),
    icCost: isIcCost(a),
    contra: isContra(a),
    cur: String(a.no).startsWith("11"),
    cl: String(a.no).startsWith("21"),
    cfKind: isInvestingLabel(a.cf || "Lainnya") ? 1 : isFinancingLabel(a.cf || "Lainnya") ? 2 : 0,
    grp: a.pos || a.name,
    name: a.name,
  }));

  // posting satu sisi, urut tanggal (stabil)
  const n = L.lines.length * 2 + L.adj.length;
  const idx = new Array<number>(n);
  const d0 = new Array<number>(n);
  const a0 = new Array<number>(n);
  const v0 = new Array<number>(n);
  let k = 0;
  for (const ln of L.lines) {
    d0[k] = ln[0]; a0[k] = ln[1]; v0[k] = ln[3]; idx[k] = k; k++;
    d0[k] = ln[0]; a0[k] = ln[2]; v0[k] = -ln[3]; idx[k] = k; k++;
  }
  for (const ad of L.adj) {
    d0[k] = ad[0]; a0[k] = ad[1]; v0[k] = ad[2]; idx[k] = k; k++;
  }
  idx.sort((x, y) => d0[x] - d0[y] || x - y);
  const pd = idx.map((i) => d0[i]);
  const pa = idx.map((i) => a0[i]);
  const pv = idx.map((i) => v0[i]);

  const openCash = L.accts.reduce((s, a, i) => s + (f[i].cash && f[i].lead === "1" && f[i].rep === "N" ? a.open : 0), 0);

  const cum = newFlow();
  const dayMs: number[] = [];
  const cumCash: number[] = [];
  const cumRev: number[] = [];
  const cumCost: number[] = [];
  const cumCogs: number[] = [];
  const cumNet: number[] = [];
  const cumOcf: number[] = [];
  const cumGross: number[] = [];
  for (let i = 0; i < pd.length; i++) {
    applyPosting(f[pa[i]], pv[i], cum);
    if (i === pd.length - 1 || pd[i + 1] !== pd[i]) {
      const net = netOf(cum);
      dayMs.push(toMs(pd[i]));
      cumCash.push(openCash + cum.cashBal);
      cumRev.push(cum.revGross + cum.ret);
      cumCost.push(cum.cogs + cum.opex);
      cumCogs.push(cum.cogs);
      cumNet.push(net);
      cumOcf.push(net + cum.cfOpAdj);
      cumGross.push(cum.revGross);
    }
  }
  return {
    L, f, pd, pa, pv, openCash, dayMs, cumCash, cumRev, cumCost, cumCogs, cumNet, cumOcf, cumGross,
    startMs: toMs(L.start),
    endMs: toMs(L.end),
    // tanggal transaksi dari jurnal saja; penyesuaian akhir bulan dari TB (mis. penyusutan) tidak dihitung
    firstMs: L.lines.length ? toMs(L.lines[0][0]) : toMs(L.start),
    lastMs: L.lines.length ? toMs(L.lines[L.lines.length - 1][0]) : toMs(L.start),
  };
}

/** Nilai deret kumulatif pada akhir hari `ms` (init bila belum ada posting). */
function at(P: Prepared, arr: number[], ms: number, init = 0): number {
  let lo = 0;
  let hi = P.dayMs.length - 1;
  let r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (P.dayMs[mid] <= ms) { r = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return r < 0 ? init : arr[r];
}

// ---------- hasil ----------
export interface Snap {
  cash: number; receivables: number; currentAssets: number; nonCurrentAssets: number; totalAssets: number;
  liabilities: number; equity: number; payables: number; currentLiabilities: number; inventory: number; debt: number;
  taxPre: number; taxPay: number; relRec: number; relPay: number; icRec: number; icPay: number;
}

export interface Bucket {
  label: string;
  lo: number; // ms
  hi: number; // ms
  days: number;
  revenueGross: number; returns: number; revenue: number; cogs: number; grossProfit: number; opex: number;
  operatingProfit: number; otherNet: number; tax: number; netProfit: number;
  ebitda: number; dep: number; interest: number; payroll: number; icRev: number; icCost: number;
  cashIn: number; cashOut: number; arNew: number; arPaid: number; apNew: number; apPaid: number;
  cfOperating: number; cfInvesting: number; cfFinancing: number; netChange: number;
  lines: number; // jumlah baris jurnal pada interval
  snap: Snap; // saldo akhir interval
  // dasar hitung rasio berbasis hari
  revBase: number; costBase: number; cogsBase: number; baseDays: number;
  burn: number | null; // kas bersih keluar per 30 hari (rata-rata 90 hari), null = kas tidak turun
  runway: number | null; // bulan; 0 = kas nol/negatif; null = aman
  cumNet: number; // laba bersih kumulatif sejak awal TB
  cumOcf: number;
  cumGross: number;
}

export interface LineSum { label: string; ytd: number }
export interface Conc { total: number; count: number; top: { name: string; value: number }[] }
export interface AcctRow { name: string; kind: string; start: number; end: number }
export interface View {
  from: number; // ms
  to: number; // ms
  iv: Interval;
  buckets: Bucket[];
  tot: Omit<Bucket, "label" | "lo" | "hi" | "snap" | "burn" | "runway" | "revBase" | "costBase" | "cogsBase" | "baseDays" | "cumNet" | "cumOcf" | "cumGross">;
  startSnap: Snap;
  endSnap: Snap;
  revenueLines: LineSum[];
  cogsLines: LineSum[];
  opexLines: LineSum[];
  taxRows: AcctRow[];
  relRows: AcctRow[];
  abnormal: { name: string; bal: number; expect: "debit" | "kredit" }[];
  revConc: Conc;
  costConc: Conc;
  journal: {
    count: number;
    noDesc: number;
    future: number;
    dupes: LDupe[];
    largest: { d: number; desc: string; debit: string; credit: string; amount: number }[];
  };
}

function snapshot(P: Prepared, bal: Float64Array): Snap {
  const s: Snap = {
    cash: 0, receivables: 0, currentAssets: 0, nonCurrentAssets: 0, totalAssets: 0, liabilities: 0, equity: 0,
    payables: 0, currentLiabilities: 0, inventory: 0, debt: 0, taxPre: 0, taxPay: 0, relRec: 0, relPay: 0, icRec: 0, icPay: 0,
  };
  for (let i = 0; i < P.f.length; i++) {
    const a = P.f[i];
    const b = bal[i];
    if (a.rep === "N" && a.lead === "1") {
      s.totalAssets += b;
      if (a.cur) s.currentAssets += b; else s.nonCurrentAssets += b;
      if (a.cash) s.cash += b;
      if (a.ar) s.receivables += b;
      if (a.inv) s.inventory += b;
    }
    if (a.rep === "N" && a.lead === "2") s.liabilities -= b;
    if (a.rep === "N" && a.ap) s.payables -= b;
    if (a.rep === "N" && a.cl) s.currentLiabilities -= b;
    if (a.debt) s.debt -= b;
    if ((a.rep === "N" && a.lead === "3") || a.rep === "L") s.equity -= b;
    if (a.taxPre) s.taxPre += b;
    if (a.taxPay) s.taxPay -= b;
    if (a.relRec) { s.relRec += b; if (a.icName) s.icRec += b; }
    if (a.relPay) { s.relPay -= b; if (a.icName) s.icPay -= b; }
  }
  return s;
}

const concOf = (m: Map<string, number>, topN = 8): Conc => {
  const pos = [...m.entries()].filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  return {
    total: pos.reduce((s, [, v]) => s + v, 0),
    count: pos.length,
    top: pos.slice(0, topN).map(([name, value]) => ({ name, value })),
  };
};

export function computeView(P: Prepared, fromInt: number, toInt_: number, iv: Interval): View {
  const L = P.L;
  const fromMs = Math.max(toMs(fromInt), P.startMs);
  const toMs_ = Math.min(toMs(toInt_), P.endMs);
  const nA = L.accts.length;
  const bal = new Float64Array(nA);
  for (let i = 0; i < nA; i++) bal[i] = L.accts[i].open;

  let pi = 0;
  let li = 0;
  const lines = L.lines;
  const fromKey = toInt(fromMs);

  // 1) saldo sebelum rentang
  while (pi < P.pd.length && P.pd[pi] < fromKey) { bal[P.pa[pi]] += P.pv[pi]; pi++; }
  while (li < lines.length && lines[li][0] < fromKey) li++;
  const startSnap = snapshot(P, bal);
  const startBal = Float64Array.from(bal);

  const buckets: Bucket[] = [];
  const accFlow = new Float64Array(nA); // arus per akun dalam rentang
  const emptyView = fromMs > toMs_;

  if (!emptyView) {
    let s = bucketStart(fromMs, iv);
    let guard = 0;
    while (s <= toMs_ && guard++ < 1500) {
      const lo = Math.max(s, fromMs);
      const hi = Math.min(nextStart(s, iv) - DAY, toMs_);
      const hiKey = toInt(hi);
      const F = newFlow();
      while (pi < P.pd.length && P.pd[pi] <= hiKey) {
        const a = P.pa[pi];
        const v = P.pv[pi];
        bal[a] += v;
        accFlow[a] += v;
        applyPosting(P.f[a], v, F);
        pi++;
      }
      while (li < lines.length && lines[li][0] <= hiKey) {
        const ln = lines[li++];
        const da = P.f[ln[1]];
        const ca = P.f[ln[2]];
        const amt = ln[3];
        F.lines++;
        if (da.cash && !ca.cash) F.cashIn += amt;
        if (ca.cash && !da.cash) F.cashOut += amt;
        if (da.ar) F.arNew += amt;
        if (ca.ar) F.arPaid += amt;
        if (ca.ap) F.apNew += amt;
        if (da.ap) F.apPaid += amt;
      }
      const days = daysIn(lo, hi);
      const revenue = F.revGross + F.ret;
      const grossProfit = revenue - F.cogs;
      const operatingProfit = grossProfit - F.opex;
      const netProfit = operatingProfit + F.other - F.tax - F.unk;
      const cfOperating = netProfit + F.cfOpAdj;
      const snap = snapshot(P, bal);

      // dasar hari untuk DSO/DPO: interval itu sendiri bila >= 28 hari, selain itu 30 hari terakhir
      let revBase = revenue;
      let costBase = F.cogs + F.opex;
      let cogsBase = F.cogs;
      let baseDays = days;
      if (days < 28) {
        const w0 = Math.max(P.startMs, hi - 29 * DAY);
        revBase = at(P, P.cumRev, hi) - at(P, P.cumRev, w0 - DAY);
        costBase = at(P, P.cumCost, hi) - at(P, P.cumCost, w0 - DAY);
        cogsBase = at(P, P.cumCogs, hi) - at(P, P.cumCogs, w0 - DAY);
        baseDays = daysIn(w0, hi);
      }
      // burn: kas bersih keluar per 30 hari, rata-rata 90 hari terakhir (atau sejak awal data)
      const w90 = Math.max(P.startMs, hi - 89 * DAY);
      const wd = daysIn(w90, hi);
      const change = at(P, P.cumCash, hi, P.openCash) - at(P, P.cumCash, w90 - DAY, P.openCash);
      const burnM = (-change / wd) * 30;
      const burn = burnM > 0 ? burnM : null;
      const runway = snap.cash <= 0 ? 0 : burn !== null ? snap.cash / burn : null;

      buckets.push({
        // bulan/kuartal yang terpotong rentang diberi tanggal sebenarnya, supaya tidak terkesan satu periode penuh
        label:
          (iv === "month" || iv === "quarter") && (lo > s || hi < nextStart(s, iv) - DAY)
            ? `${bucketLabel(lo, hi, iv)} (${fmtShort(lo, hi)})`
            : bucketLabel(lo, hi, iv),
        lo, hi, days,
        revenueGross: F.revGross, returns: F.ret, revenue, cogs: F.cogs, grossProfit, opex: F.opex, operatingProfit,
        otherNet: F.other, tax: F.tax, netProfit,
        ebitda: operatingProfit + F.dep, dep: F.dep, interest: F.int, payroll: F.pay, icRev: F.icRev, icCost: F.icCost,
        cashIn: F.cashIn, cashOut: F.cashOut, arNew: F.arNew, arPaid: F.arPaid, apNew: F.apNew, apPaid: F.apPaid,
        cfOperating, cfInvesting: F.cfInv, cfFinancing: F.cfFin, netChange: cfOperating + F.cfInv + F.cfFin,
        lines: F.lines, snap, revBase, costBase, cogsBase, baseDays, burn, runway,
        cumNet: at(P, P.cumNet, hi), cumOcf: at(P, P.cumOcf, hi), cumGross: at(P, P.cumGross, hi),
      });
      s = nextStart(s, iv);
    }
  }

  const sum = (k: keyof Bucket) => buckets.reduce((a, b) => a + (b[k] as number), 0);
  const tot = {
    days: emptyView ? 0 : daysIn(fromMs, toMs_),
    revenueGross: sum("revenueGross"), returns: sum("returns"), revenue: sum("revenue"), cogs: sum("cogs"),
    grossProfit: sum("grossProfit"), opex: sum("opex"), operatingProfit: sum("operatingProfit"), otherNet: sum("otherNet"),
    tax: sum("tax"), netProfit: sum("netProfit"), ebitda: sum("ebitda"), dep: sum("dep"), interest: sum("interest"),
    payroll: sum("payroll"), icRev: sum("icRev"), icCost: sum("icCost"), cashIn: sum("cashIn"), cashOut: sum("cashOut"),
    arNew: sum("arNew"), arPaid: sum("arPaid"), apNew: sum("apNew"), apPaid: sum("apPaid"),
    cfOperating: sum("cfOperating"), cfInvesting: sum("cfInvesting"), cfFinancing: sum("cfFinancing"),
    netChange: sum("netChange"), lines: sum("lines"),
  };
  const endSnap = buckets.length ? buckets[buckets.length - 1].snap : startSnap;
  const endBal = bal;

  // ---------- komposisi laba rugi ----------
  const grpSum = (pred: (a: AF) => boolean, sign: 1 | -1): LineSum[] => {
    const m = new Map<string, number>();
    for (let i = 0; i < nA; i++) {
      const a = P.f[i];
      if (a.rep !== "L" || !pred(a)) continue;
      m.set(a.grp, (m.get(a.grp) ?? 0) + sign * accFlow[i]);
    }
    return [...m.entries()]
      .map(([label, ytd]) => ({ label, ytd }))
      .filter((x) => Math.abs(x.ytd) > 0.5)
      .sort((a, b) => b.ytd - a.ytd);
  };
  const revenueLines = grpSum((a) => a.lead === "4" && !a.ret, -1);
  const cogsLines = grpSum((a) => a.lead === "5", 1);
  const opexLines = grpSum((a) => a.lead === "6", 1);

  // ---------- baris akun pajak dan pihak berelasi ----------
  const rowsOf = (pred: (a: AF) => boolean, sign: 1 | -1, kind: string): AcctRow[] => {
    const out: AcctRow[] = [];
    for (let i = 0; i < nA; i++) {
      if (!pred(P.f[i])) continue;
      const start = sign * startBal[i];
      const end = sign * endBal[i];
      if (Math.abs(start) > 0.5 || Math.abs(end) > 0.5) out.push({ name: P.f[i].name, kind, start, end });
    }
    return out;
  };
  const taxRows = [...rowsOf((a) => a.taxPre, 1, "dimuka"), ...rowsOf((a) => a.taxPay, -1, "utang")];
  const relRows = [...rowsOf((a) => a.relRec, 1, "piutang"), ...rowsOf((a) => a.relPay, -1, "utang")];

  // ---------- saldo tidak wajar di akhir rentang ----------
  const abnormal: View["abnormal"] = [];
  for (let i = 0; i < nA; i++) {
    const a = P.f[i];
    const b = endBal[i];
    if (a.rep !== "N" || Math.abs(b) < 1000) continue;
    if (a.lead === "1" && !a.contra && b < 0) abnormal.push({ name: a.name, bal: b, expect: "debit" });
    if (a.lead === "2" && b > 0) abnormal.push({ name: a.name, bal: -b, expect: "kredit" });
  }
  abnormal.sort((x, y) => Math.abs(y.bal) - Math.abs(x.bal));

  // ---------- jurnal dalam rentang: konsentrasi, kualitas, transaksi terbesar ----------
  const revG = new Map<string, number>();
  const costG = new Map<string, number>();
  let count = 0;
  let noDesc = 0;
  let future = 0;
  const inRange: number[] = [];
  const toKey = toInt(toMs_);
  if (!emptyView) {
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (ln[0] < fromKey || ln[0] > toKey) continue;
      count++;
      inRange.push(i);
      if (ln[6] & F_NODESC) noDesc++;
      if (ln[6] & F_FUTURE) future++;
      const g = L.parties[ln[4]] ?? "(tanpa keterangan)";
      const dl = P.f[ln[1]].lead;
      const cl = P.f[ln[2]].lead;
      const amt = ln[3];
      const bump = (m: Map<string, number>, v: number) => m.set(g, (m.get(g) ?? 0) + v);
      if (P.f[ln[2]].rep === "L" && cl === "4") bump(revG, amt);
      if (P.f[ln[1]].rep === "L" && dl === "4") bump(revG, -amt);
      if (P.f[ln[1]].rep === "L" && (dl === "5" || dl === "6")) bump(costG, amt);
      if (P.f[ln[2]].rep === "L" && (cl === "5" || cl === "6")) bump(costG, -amt);
    }
  }
  const largest = inRange
    .map((i) => lines[i])
    .sort((a, b) => b[3] - a[3])
    .slice(0, 8)
    .map((ln) => ({
      d: ln[0],
      desc: L.descs[ln[5]] ?? "",
      debit: P.f[ln[1]].name,
      credit: P.f[ln[2]].name,
      amount: ln[3],
    }));

  return {
    from: fromMs, to: toMs_, iv, buckets, tot, startSnap, endSnap,
    revenueLines, cogsLines, opexLines, taxRows, relRows, abnormal,
    revConc: concOf(revG), costConc: concOf(costG),
    journal: {
      count, noDesc, future,
      dupes: L.dupes.filter((d) => d.d >= fromKey && d.d <= toKey),
      largest,
    },
  };
}

/** Rentang bawaan: dari hari pertama TB sampai akhir bulan transaksi terakhir (supaya penyesuaian akhir bulan dari TB ikut dan cocok dengan laporan bulanan). */
export function defaultRange(P: Prepared): { from: number; to: number; last: number } {
  const d = new Date(P.lastMs);
  const monthEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
  return {
    from: toInt(P.startMs),
    to: toInt(Math.min(Math.max(monthEnd, P.startMs), P.endMs)),
    last: toInt(Math.max(P.lastMs, P.startMs)),
  };
}
