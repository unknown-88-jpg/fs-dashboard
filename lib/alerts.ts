import type { Control } from "./parse";
import type { View } from "./engine";
import { fmtDmy } from "./engine";
import { runwayOf } from "./analysis";
import { rpShort } from "./format";

export type AlertLevel = "bad" | "warn" | "info";
export interface Alert {
  level: AlertLevel;
  area: "Kas" | "Ekuitas" | "Kinerja" | "Piutang" | "Pajak" | "Data" | "Jurnal" | "Konsentrasi";
  title: string;
  detail: string;
}

const ORDER: Record<AlertLevel, number> = { bad: 0, warn: 1, info: 2 };
const pctS = (v: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(v * 100) + "%";

export interface AlertCtx {
  controls: Control[]; // kontrol data seluruh periode TB (tidak tergantung rentang)
  openingZero: boolean;
}

/**
 * Peringatan dini untuk rentang yang dipilih.
 * `v` = tampilan pada interval pilihan (untuk saldo akhir, jurnal, konsentrasi),
 * `mv` = tampilan bulanan pada rentang yang sama (untuk tren: penurunan pendapatan, rugi berturut-turut, umur piutang).
 * Ambang batas sengaja konservatif; sesuaikan di sini.
 */
export function buildAlerts(v: View, mv: View, ctx: AlertCtx): Alert[] {
  const out: Alert[] = [];
  if (!v.buckets.length) return out;
  const add = (level: AlertLevel, area: Alert["area"], title: string, detail: string) =>
    out.push({ level, area, title, detail });
  const end = v.endSnap;

  // ---- data dan kontrol ----
  for (const c of ctx.controls) {
    if (!c.ok) add("bad", "Data", `Kontrol gagal: ${c.label}`, c.note ?? `Selisih terbesar ${rpShort(c.maxAbs)}. Angka laporan belum bisa dipercaya penuh. (Berlaku untuk seluruh periode TB.)`);
  }
  if (ctx.openingZero) {
    add("warn", "Data", "Saldo awal TB masih nol", "Semua saldo awal akun neraca nol. Wajar untuk entitas yang baru berdiri; kalau bukan, kas, ekuitas, dan rasio neraca belum mencerminkan posisi sebenarnya, jadi isi saldo awal di TB.");
  }
  if (v.abnormal.length) {
    const top = v.abnormal.slice(0, 3).map((a) => `${a.name} (${rpShort(a.bal)})`).join("; ");
    add("warn", "Data", `${v.abnormal.length} akun neraca bersaldo tidak wajar`, `Aset bersaldo kredit atau liabilitas bersaldo debit pada akhir rentang: ${top}${v.abnormal.length > 3 ? ", dan lainnya" : ""}. Biasanya salah akun, salah arah jurnal, atau pembayaran melebihi tagihan.`);
  }
  const active = mv.buckets.map((b) => b.lines > 0 || Math.abs(b.netProfit) > 0.5 || Math.abs(b.netChange) > 0.5);
  const first = active.indexOf(true);
  const last = active.lastIndexOf(true);
  const empty = first >= 0 ? mv.buckets.filter((_, i) => i > first && i < last && !active[i]).map((b) => b.label) : [];
  if (empty.length) add("warn", "Data", `Bulan tanpa transaksi: ${empty.join(", ")}`, "Ada bulan kosong di antara bulan yang berisi transaksi. Pastikan jurnal bulan itu belum terlewat.");

  // ---- kas dan ekuitas ----
  if (end.cash <= 0) add("bad", "Kas", `Kas ${end.cash < 0 ? "negatif" : "nol"} (${rpShort(end.cash)})`, "Saldo kas dan setara kas tidak positif di akhir rentang. Cek pencatatan bank atau saldo awal.");
  const rw = runwayOf(mv);
  if (rw && rw.state === "terbatas" && rw.months !== null) {
    if (rw.months < 3) add("bad", "Kas", `Runway kas ${rw.months.toFixed(1)} bulan`, `Kas ${rpShort(rw.cash)} dengan burn rata-rata ${rpShort(rw.burn)} per 30 hari (90 hari terakhir).`);
    else if (rw.months < 6) add("warn", "Kas", `Runway kas ${rw.months.toFixed(1)} bulan`, `Kas ${rpShort(rw.cash)} dengan burn rata-rata ${rpShort(rw.burn)} per 30 hari.`);
  }
  if (end.equity < 0) add("bad", "Ekuitas", `Ekuitas negatif (${rpShort(end.equity)})`, "Kerugian kumulatif sudah melebihi modal. Perlu suntikan modal atau restrukturisasi utang.");
  if (end.currentLiabilities > 0 && end.currentAssets / end.currentLiabilities < 1) {
    add("bad", "Kas", `Rasio lancar ${(end.currentAssets / end.currentLiabilities).toFixed(2)}x`, `Aset lancar ${rpShort(end.currentAssets)} lebih kecil dari liabilitas jangka pendek ${rpShort(end.currentLiabilities)}.`);
  }

  // ---- kinerja (per bulan pada rentang) ----
  const am = mv.buckets.filter((_, i) => active[i]);
  if (am.length >= 2) {
    const p = am[am.length - 2];
    const c = am[am.length - 1];
    if (p.revenue > 0 && c.revenue < p.revenue * 0.7) {
      add("warn", "Kinerja", `Pendapatan turun ${pctS(1 - c.revenue / p.revenue)} dari bulan lalu`, `${p.label}: ${rpShort(p.revenue)} menjadi ${c.label}: ${rpShort(c.revenue)}.`);
    }
  }
  let streak = 0;
  for (let k = am.length - 1; k >= 0 && am[k].netProfit < 0; k--) streak++;
  if (streak >= 2) add("warn", "Kinerja", `Rugi bersih ${streak} bulan berturut-turut`, `Laba bersih selama rentang ${rpShort(v.tot.netProfit)}.`);
  else if (v.tot.netProfit < 0) add("info", "Kinerja", `Laba bersih rentang negatif (${rpShort(v.tot.netProfit)})`, "Bulan terakhir tidak rugi, tetapi akumulasi dalam rentang masih rugi.");

  // ---- piutang, pajak ----
  const last3 = am.slice(-3);
  const rev3 = last3.reduce((s, b) => s + b.revenue, 0) / (last3.length || 1); // rata-rata 3 bulan, supaya bulan sepi tidak menggelembungkan DSO
  if (rev3 > 0 && end.receivables > 0) {
    const dso = (end.receivables / rev3) * 30;
    if (dso > 90) add("warn", "Piutang", `Umur piutang sekitar ${Math.round(dso)} hari`, `Piutang ${rpShort(end.receivables)} setara lebih dari 3 bulan penjualan (rata-rata 3 bulan terakhir). Tagih atau periksa piutang macet.`);
  }
  const lastB = v.buckets[v.buckets.length - 1];
  const used = lastB.cumGross / 4.8e9;
  if (used >= 0.95) add("bad", "Pajak", `Omzet ${pctS(used)} dari batas Rp 4,8 M`, "Hampir atau sudah melewati batas PKP dan PPh final UMKM. Konfirmasi status pajak ke konsultan.");
  else if (used >= 0.75) add("warn", "Pajak", `Omzet ${pctS(used)} dari batas Rp 4,8 M`, "Mendekati batas PKP dan PPh final UMKM. Siapkan rencana pajak.");
  if (end.totalAssets > 0 && end.relRec / end.totalAssets > 0.2) {
    add("warn", "Piutang", `Piutang pihak berelasi ${pctS(end.relRec / end.totalAssets)} dari total aset`, `${rpShort(end.relRec)} tertahan di pemegang saham atau entitas grup, tidak tersedia sebagai kas.`);
  }

  // ---- jurnal pada rentang ----
  const j = v.journal;
  if (j.noDesc) add("info", "Jurnal", `${j.noDesc} baris jurnal tanpa keterangan`, "Sulit diaudit dan konsentrasi pelanggan tidak terbaca. Lengkapi kolom Keterangan.");
  if (j.dupes.length) {
    const d = j.dupes[0];
    add("warn", "Jurnal", `${j.dupes.length} kelompok jurnal tampak ganda`, `Contoh: "${d.desc}" ${rpShort(d.amount)} tanggal ${fmtDmy(d.d)}, tercatat ${d.count} kali. Bisa sah (transaksi berulang), tetapi perlu dicek.`);
  }
  if (j.future) add("warn", "Jurnal", `${j.future} baris jurnal bertanggal di masa depan`, "Kemungkinan salah ketik tanggal atau tahun.");
  const rc = v.revConc;
  if (rc.total > 0 && rc.top.length) {
    const t1 = rc.top[0].value / rc.total;
    const t3 = rc.top.slice(0, 3).reduce((s, x) => s + x.value, 0) / rc.total;
    if (t1 <= 0.5 && t3 > 0.9 && rc.count > 3) add("warn", "Konsentrasi", `3 sumber = ${pctS(t3)} pendapatan`, `${rc.top.slice(0, 3).map((x) => x.name).join(", ")}. Ketergantungan tinggi pada sedikit pelanggan.`);
    if (t1 > 0.5 && rc.count > 1) add("warn", "Konsentrasi", `${pctS(t1)} pendapatan dari satu sumber`, `"${rc.top[0].name}" menyumbang ${rpShort(rc.top[0].value)} dari ${rpShort(rc.total)}. Kehilangan sumber ini berdampak besar.`);
  }

  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

export const countAlerts = (a: Alert[]) => ({
  bad: a.filter((x) => x.level === "bad").length,
  warn: a.filter((x) => x.level === "warn").length,
  info: a.filter((x) => x.level === "info").length,
});
