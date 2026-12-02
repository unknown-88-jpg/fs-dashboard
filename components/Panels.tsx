"use client";

import type { Bucket, Conc, View } from "@/lib/engine";
import { DAY, fmtDmy, toInt, toMs } from "@/lib/engine";
import { pct, rp, rpShort } from "@/lib/format";

const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const PKP_LIMIT = 4.8e9;
const pctN = (v: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(v * 100) + "%";
const dm = (ms: number) => fmtDmy(toInt(ms));

/** Jatuh tempo kewajiban pajak untuk masa pajak = bulan dari tanggal akhir rentang. */
function deadlines(endMs: number) {
  const d = new Date(endMs);
  const ny = d.getUTCMonth() === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  const nm = (d.getUTCMonth() + 1) % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const f = (day: number) => `${day} ${MON[nm]} ${ny}`;
  return {
    masa: `${MON[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`,
    items: [
      { what: "Setor PPh 21, 22, 23, 26, 4(2), dan 25", when: f(10) },
      { what: "Lapor SPT Masa PPh", when: f(20) },
      { what: "Setor dan lapor SPT Masa PPN", when: f(last) },
    ],
  };
}

export function TaxPanel({ view, startInt }: { view: View; startInt: number }) {
  const last = view.buckets[view.buckets.length - 1];
  if (!last) return null;
  const dimuka = view.taxRows.filter((r) => r.kind === "dimuka");
  const utang = view.taxRows.filter((r) => r.kind === "utang");
  const net = view.endSnap.taxPay - view.endSnap.taxPre;
  const netStart = view.startSnap.taxPay - view.startSnap.taxPre;
  const gross = last.cumGross;
  const monthsElapsed = Math.max(1, (last.hi - toMs(startInt)) / DAY / 30.4);
  const runRate = (gross / monthsElapsed) * 12;
  const used = gross / PKP_LIMIT;
  const tone = used >= 0.95 ? "bad" : used >= 0.75 ? "warn" : "ok";
  const dl = deadlines(view.to);
  const rows = (list: typeof view.taxRows) =>
    list.map((r) => (
      <tr key={r.kind + r.name}>
        <td>{r.name}</td>
        <td>{rp(r.start)}</td>
        <td>{rp(r.end)}</td>
      </tr>
    ));
  return (
    <div className="grid g-2">
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Posisi pajak</th>
              <th>Awal ({dm(view.from)})</th>
              <th>Akhir ({dm(view.to)})</th>
            </tr>
          </thead>
          <tbody>
            <tr className="group"><td colSpan={3}>Pajak dibayar dimuka (aset)</td></tr>
            {dimuka.length ? rows(dimuka) : <tr><td colSpan={3} className="muted">Tidak ada saldo.</td></tr>}
            <tr className="group"><td colSpan={3}>Utang pajak (liabilitas)</td></tr>
            {utang.length ? rows(utang) : <tr><td colSpan={3} className="muted">Tidak ada saldo.</td></tr>}
            <tr className="total">
              <td>{net >= 0 ? "Posisi bersih: kurang bayar" : "Posisi bersih: lebih bayar"}</td>
              <td>{rp(netStart)}</td>
              <td className={net >= 0 ? "" : "pos"}>{rp(net)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="card">
        <div className="chart-title">Jatuh tempo untuk masa pajak {dl.masa}</div>
        <div className="checks">
          {dl.items.map((d) => (
            <div className="check" key={d.what}>
              <span>{d.what}</span>
              <strong>{d.when}</strong>
            </div>
          ))}
        </div>
        <div className="chart-title" style={{ marginTop: 18 }}>Omzet terhadap batas Rp 4,8 M</div>
        <div className="bar-track" role="img" aria-label={`Omzet ${pct(used)} dari batas`}>
          <div className={`bar-fill ${tone}`} style={{ width: `${Math.min(100, used * 100)}%` }} />
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>
          Omzet bruto kumulatif sejak awal TB sampai {dm(view.to)}: {rpShort(gross)} ({pct(used)} dari batas). Proyeksi setahun dengan
          laju sekarang: {rpShort(runRate)}. Angka ini hanya dari periode yang ada di TB; konfirmasi dengan konsultan pajak
          untuk batas PKP dan PPh final UMKM yang berlaku.
        </div>
      </div>
    </div>
  );
}

export function RelatedPanel({ view }: { view: View }) {
  const rec = view.relRows.filter((r) => r.kind === "piutang");
  const pay = view.relRows.filter((r) => r.kind === "utang");
  const net = view.endSnap.relRec - view.endSnap.relPay;
  const netStart = view.startSnap.relRec - view.startSnap.relPay;
  if (!view.relRows.length && Math.abs(view.tot.icRev) + Math.abs(view.tot.icCost) < 1) {
    return <div className="card muted">Tidak ada saldo atau transaksi dengan pihak berelasi pada rentang ini.</div>;
  }
  const rows = (list: typeof view.relRows) =>
    list.map((r) => (
      <tr key={r.kind + r.name}>
        <td>{r.name}</td>
        <td>{rp(r.start)}</td>
        <td>{rp(r.end)}</td>
      </tr>
    ));
  return (
    <div className="card scroll">
      <table>
        <thead>
          <tr>
            <th>Pihak berelasi</th>
            <th>Awal ({dm(view.from)})</th>
            <th>Akhir ({dm(view.to)})</th>
          </tr>
        </thead>
        <tbody>
          <tr className="group"><td colSpan={3}>Piutang</td></tr>
          {rec.length ? rows(rec) : <tr><td colSpan={3} className="muted">Tidak ada saldo.</td></tr>}
          <tr className="group"><td colSpan={3}>Utang</td></tr>
          {pay.length ? rows(pay) : <tr><td colSpan={3} className="muted">Tidak ada saldo.</td></tr>}
          <tr className="total">
            <td>{net >= 0 ? "Posisi bersih: entitas ini menalangi pihak lain" : "Posisi bersih: entitas ini dibiayai pihak lain"}</td>
            <td>{rp(netStart)}</td>
            <td>{rp(net)}</td>
          </tr>
        </tbody>
      </table>
      <div className="muted small" style={{ padding: "8px 16px 4px" }}>
        Transaksi antar perusahaan dalam rentang: pendapatan {rpShort(view.tot.icRev)}, beban {rpShort(view.tot.icCost)}. Bagian ini perlu dieliminasi
        saat menggabungkan laporan grup.
      </div>
    </div>
  );
}

export function CostStructure({ view }: { view: View }) {
  const rev = view.tot.revenue;
  const cogs = view.tot.cogs;
  const opex = view.tot.opex;
  const total = cogs + opex;
  const lines = [
    ...view.cogsLines.map((l) => ({ ...l, grp: "Beban pokok" })),
    ...view.opexLines.map((l) => ({ ...l, grp: "Beban usaha" })),
  ].sort((a, b) => b.ytd - a.ytd);
  if (!lines.length || total <= 0) return <div className="card muted">Tidak ada biaya pada rentang ini.</div>;
  return (
    <div className="card scroll">
      <table>
        <thead>
          <tr>
            <th>Pos biaya</th>
            <th>Kelompok</th>
            <th>Rp</th>
            <th>% pendapatan</th>
            <th>% total biaya</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.grp + l.label}>
              <td>{l.label}</td>
              <td>{l.grp}</td>
              <td>{rp(l.ytd)}</td>
              <td>{rev > 0 ? pctN(l.ytd / rev) : "–"}</td>
              <td>
                {pctN(l.ytd / total)} <span className="share-bar" style={{ width: Math.max(2, (l.ytd / total) * 60) }} />
              </td>
            </tr>
          ))}
          <tr className="total">
            <td>Total biaya</td>
            <td></td>
            <td>{rp(total)}</td>
            <td>{rev > 0 ? pctN(total / rev) : "–"}</td>
            <td>100%</td>
          </tr>
        </tbody>
      </table>
      <div className="muted small" style={{ padding: "8px 16px 4px" }}>
        Beban pokok {pctN(cogs / total)} dari total biaya (cenderung ikut volume penjualan), beban usaha {pctN(opex / total)} (cenderung tetap).
        {rev > 0 ? ` Biaya gaji dan tenaga kerja ${rpShort(view.tot.payroll)} = ${pctN(view.tot.payroll / rev)} dari pendapatan.` : ""}
      </div>
    </div>
  );
}

function ConcTable({ title, c }: { title: string; c: Conc }) {
  const share = (n: number) => (c.total > 0 ? n / c.total : 0);
  const t1 = c.top[0] ? share(c.top[0].value) : 0;
  const t3 = share(c.top.slice(0, 3).reduce((s, x) => s + x.value, 0));
  const t5 = share(c.top.slice(0, 5).reduce((s, x) => s + x.value, 0));
  return (
    <div className="card scroll">
      <div className="chart-title" style={{ padding: "16px 16px 0" }}>{title}</div>
      <table>
        <thead>
          <tr>
            <th>Pelanggan / keterangan</th>
            <th>Rp</th>
            <th>Porsi</th>
          </tr>
        </thead>
        <tbody>
          {c.top.map((x) => (
            <tr key={x.name}>
              <td>{x.name}</td>
              <td>{rp(x.value)}</td>
              <td>
                {pctN(share(x.value))} <span className="share-bar" style={{ width: Math.max(2, share(x.value) * 60) }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted small" style={{ padding: "8px 16px 4px" }}>
        Terbesar 1: {pctN(t1)} · 3 terbesar: {pctN(t3)} · 5 terbesar: {pctN(t5)} dari {c.count} keterangan berbeda.
      </div>
    </div>
  );
}

export function Concentration({ view }: { view: View }) {
  if (!view.revConc.top.length && !view.costConc.top.length) {
    return <div className="card muted">Tidak ada transaksi pada rentang ini.</div>;
  }
  return (
    <>
      <div className="grid g-2">
        {view.revConc.top.length ? <ConcTable title="Konsentrasi pendapatan" c={view.revConc} /> : null}
        {view.costConc.top.length ? <ConcTable title="Konsentrasi biaya" c={view.costConc} /> : null}
      </div>
      <div className="muted small" style={{ marginTop: 8 }}>
        Dikelompokkan per nama di awal kolom Keterangan bila berformat "(PT Contoh) ...", selain itu per keterangan penuh. Hasilnya paling akurat bila
        keterangan memuat nama pelanggan atau pemasok yang konsisten.
      </div>
    </>
  );
}

export function LargestTx({ view }: { view: View }) {
  const l = view.journal.largest;
  if (!l.length) return <div className="card muted">Tidak ada transaksi pada rentang ini.</div>;
  return (
    <div className="card scroll">
      <table>
        <thead>
          <tr>
            <th>Keterangan</th>
            <th>Tanggal</th>
            <th>Debit</th>
            <th>Kredit</th>
            <th>Rp</th>
          </tr>
        </thead>
        <tbody>
          {l.map((t, i) => (
            <tr key={i}>
              <td>{t.desc || "(tanpa keterangan)"}</td>
              <td>{fmtDmy(t.d)}</td>
              <td>{t.debit}</td>
              <td>{t.credit}</td>
              <td>{rp(t.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const neg = (n: number) => (n < 0 ? "neg" : "");

export function PlTable({ view }: { view: View }) {
  const bs = view.buckets;
  const t = view.tot;
  const showTax = Math.abs(t.tax) > 0.5;
  const rows: { label: string; f: (b: Bucket | typeof t) => number; cls?: string }[] = [
    { label: "Pendapatan bruto", f: (b) => b.revenueGross },
    { label: "Retur & potongan", f: (b) => b.returns, cls: "sub" },
    { label: "Pendapatan neto", f: (b) => b.revenue, cls: "total" },
    { label: "Beban pokok", f: (b) => -b.cogs },
    { label: "Laba bruto", f: (b) => b.grossProfit, cls: "total" },
    { label: "Beban usaha", f: (b) => -b.opex },
    { label: "Laba usaha", f: (b) => b.operatingProfit, cls: "total" },
    { label: "Pendapatan (beban) lain-lain", f: (b) => b.otherNet },
    ...(showTax ? [{ label: "Beban pajak penghasilan", f: (b: Bucket | typeof t) => -b.tax }] : []),
    { label: "Laba (rugi) bersih", f: (b) => b.netProfit, cls: "total" },
  ];
  return (
    <div className="card scroll">
      <table>
        <thead>
          <tr>
            <th>Rp</th>
            {bs.map((b, i) => (
              <th key={i}>{b.label}</th>
            ))}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.cls}>
              <td>{r.label}</td>
              {bs.map((b, i) => (
                <td key={i} className={r.cls === "total" ? neg(r.f(b)) : ""}>{rp(r.f(b))}</td>
              ))}
              <td className={r.cls === "total" ? neg(r.f(t)) : ""}>{rp(r.f(t))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BsTable({ view }: { view: View }) {
  const cols = [{ label: `Awal (${dm(view.from)})`, s: view.startSnap }, ...view.buckets.map((b) => ({ label: b.label, s: b.snap }))];
  const rows: { label: string; k: keyof View["endSnap"]; cls?: string }[] = [
    { label: "Kas dan setara kas", k: "cash" },
    { label: "Piutang usaha", k: "receivables" },
    { label: "Aset lancar", k: "currentAssets", cls: "total" },
    { label: "Aset tidak lancar", k: "nonCurrentAssets", cls: "total" },
    { label: "Total aset", k: "totalAssets", cls: "total" },
    { label: "Total liabilitas", k: "liabilities" },
    { label: "Total ekuitas", k: "equity" },
  ];
  return (
    <div className="card scroll">
      <table>
        <thead>
          <tr>
            <th>Rp</th>
            {cols.map((c, i) => (
              <th key={i}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k} className={r.cls}>
              <td>{r.label}</td>
              {cols.map((c, i) => (
                <td key={i} className={neg(c.s[r.k])}>{rp(c.s[r.k])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
