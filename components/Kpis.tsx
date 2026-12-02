"use client";

import type { View } from "@/lib/engine";
import { runwayOf } from "@/lib/analysis";
import { pct, rpShort } from "@/lib/format";
import { Kpi } from "@/components/Ui";

type V = Pick<View, "tot" | "endSnap" | "startSnap" | "buckets">;
const nf1 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

export function RangeKpis({ view, suffix = "" }: { view: V; suffix?: string }) {
  const t = view.tot;
  const e = view.endSnap;
  const rw = runwayOf(view as View);
  const margin = (n: number) => (t.revenue ? pct(n / t.revenue) : "–");
  return (
    <>
      <div className="grid g-kpi">
        <Kpi label={`Pendapatan neto${suffix}`} value={rpShort(t.revenue)} sub={`${t.lines} baris jurnal`} />
        <Kpi label="Laba bruto" value={rpShort(t.grossProfit)} sub={`Gross margin ${margin(t.grossProfit)}`} />
        <Kpi label="Laba bersih" value={rpShort(t.netProfit)} tone={t.netProfit < 0 ? "neg" : "pos"} sub={`Net margin ${margin(t.netProfit)}`} />
        <Kpi label="EBITDA" value={rpShort(t.ebitda)} tone={t.ebitda < 0 ? "neg" : "pos"} sub={`Margin ${margin(t.ebitda)}`} />
        <Kpi
          label="Kas akhir rentang"
          value={rpShort(e.cash)}
          tone={e.cash < 0 ? "neg" : "neutral"}
          sub={`Perubahan ${rpShort(e.cash - view.startSnap.cash)} dalam rentang`}
        />
        <Kpi label="Piutang usaha" value={rpShort(e.receivables)} sub={`Total aset ${rpShort(e.totalAssets)}`} />
        <Kpi label="Ekuitas" value={rpShort(e.equity)} tone={e.equity < 0 ? "neg" : "neutral"} sub={`Liabilitas ${rpShort(e.liabilities)}`} />
        {rw ? (
          <Kpi
            label="Runway kas"
            value={rw.state === "aman" ? "Aman" : rw.state === "negatif" ? "Kas negatif" : `${nf1.format(rw.months ?? 0)} bulan`}
            tone={rw.state === "negatif" || (rw.months !== null && rw.months < 3) ? "neg" : "neutral"}
            sub={rw.burn > 0 ? `Burn ${rpShort(rw.burn)} per 30 hari (90 hari terakhir)` : "Kas tidak turun 90 hari terakhir"}
          />
        ) : null}
      </div>
      <div className="grid g-kpi" style={{ marginTop: 12 }}>
        <Kpi label="Kas masuk" value={rpShort(t.cashIn)} />
        <Kpi label="Kas keluar" value={rpShort(t.cashOut)} sub={`Bersih ${rpShort(t.cashIn - t.cashOut)}`} />
        <Kpi label="Tagihan baru ke pelanggan" value={rpShort(t.arNew)} sub={`Pelunasan ${rpShort(t.arPaid)}`} />
        <Kpi label="Tagihan baru dari pemasok" value={rpShort(t.apNew)} sub={`Dibayar ${rpShort(t.apPaid)}`} />
      </div>
    </>
  );
}
