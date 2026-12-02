"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Ledger } from "@/lib/ledger";
import type { Control } from "@/lib/parse";
import { computeView, defaultRange, prepare, type View } from "@/lib/engine";
import { aggregateViews } from "@/lib/aggregate";
import { buildAlerts, countAlerts } from "@/lib/alerts";
import { runwayOf } from "@/lib/analysis";
import { FilterBar, RangeProvider, useRange } from "@/components/RangeContext";
import { RangeKpis } from "@/components/Kpis";
import { RangeCharts, RangeTables } from "@/components/RangeAnalysis";
import { Section } from "@/components/Ui";
import { SectionNav, type NavItem } from "@/components/SectionNav";
import { pct, rp, rpShort } from "@/lib/format";

const NAV: NavItem[] = [
  { id: "peringatan", label: "Peringatan" },
  { id: "gabungan", label: "Ringkasan gabungan" },
  { id: "kinerja", label: "Kinerja" },
  { id: "perbandingan", label: "Perbandingan entitas" },
  { id: "ic", label: "Antar entitas (IC)" },
  { id: "entitas", label: "Per entitas" },
];

export interface HomeEntity {
  slug: string;
  short: string;
  name: string;
  ledger: Ledger;
  controls: Control[];
}
export interface HomeError {
  slug: string;
  name: string;
  error: string;
}

const nf1 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const runwayText = (v: View) => {
  const r = runwayOf(v);
  if (!r) return "–";
  if (r.state === "negatif") return "Kas negatif";
  if (r.state === "aman") return "Aman";
  return `${nf1.format(r.months ?? 0)} bln`;
};

export function HomeDashboard({ entities, errors }: { entities: HomeEntity[]; errors: HomeError[] }) {
  const prepared = useMemo(() => entities.map((e) => prepare(e.ledger)), [entities]);
  const min = Math.min(...entities.map((e) => e.ledger.start));
  const max = Math.max(...entities.map((e) => e.ledger.end));
  const lastData = Math.max(...prepared.map((p) => defaultRange(p).last));
  const defaultTo = Math.max(...prepared.map((p) => defaultRange(p).to));
  return (
    <RangeProvider min={min} max={max} lastData={lastData} defaultTo={defaultTo}>
      <Inner entities={entities} errors={errors} prepared={prepared} />
    </RangeProvider>
  );
}

function Inner({ entities, errors, prepared }: { entities: HomeEntity[]; errors: HomeError[]; prepared: ReturnType<typeof prepare>[] }) {
  const r = useRange();
  const views = useMemo(() => prepared.map((p) => computeView(p, r.from, r.to, r.iv)), [prepared, r.from, r.to, r.iv]);
  const mviews = useMemo(
    () => (r.iv === "month" ? views : prepared.map((p) => computeView(p, r.from, r.to, "month"))),
    [prepared, r.from, r.to, r.iv, views]
  );
  const group = useMemo(() => aggregateViews(views, r.iv), [views, r.iv]);
  const alerts = useMemo(
    () => entities.map((e, i) => buildAlerts(views[i], mviews[i], { controls: e.controls, openingZero: e.ledger.openingZero })),
    [entities, views, mviews]
  );

  const rows = entities.map((e, i) => ({ e, v: views[i], a: alerts[i] }));
  const tot = group.tot;
  const g = group.endSnap;
  const sumIc = (k: "icRec" | "icPay") => rows.reduce((s, x) => s + x.v.endSnap[k], 0);
  const sumOth = (k: "relRec" | "relPay", ic: "icRec" | "icPay") => rows.reduce((s, x) => s + x.v.endSnap[k] - x.v.endSnap[ic], 0);
  const mismatch = sumIc("icRec") - sumIc("icPay");

  return (
    <>
      <FilterBar note="Entitas yang mulai setelah tanggal awal dihitung sejak tanggal mulainya." />
      <SectionNav items={NAV} />

      <Section id="peringatan" title="Peringatan dini" hint="Ringkasan pengecekan otomatis tiap entitas pada rentang terpilih">
        <div className="card scroll">
          <table>
            <thead>
              <tr>
                <th>Entitas</th>
                <th>Kritis</th>
                <th>Waspada</th>
                <th>Catatan</th>
                <th>Temuan utama</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, a }) => {
                const n = countAlerts(a);
                return (
                  <tr key={e.slug}>
                    <td>
                      <Link href={`/${e.slug}`}>{e.short}</Link>
                    </td>
                    <td>{n.bad ? <span className="badge bad">{n.bad}</span> : "0"}</td>
                    <td>{n.warn ? <span className="badge warn">{n.warn}</span> : "0"}</td>
                    <td>{n.info}</td>
                    <td className="alert-top">{a.length ? a.slice(0, 2).map((x) => x.title).join(" · ") : "Tidak ada peringatan"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="gabungan" title="Ringkasan gabungan" hint={`Penjumlahan sederhana ${entities.length} entitas, tanpa eliminasi antar entitas`}>
        <RangeKpis view={group} />
      </Section>

      <Section id="kinerja" title="Kinerja gabungan per interval" hint="Mengikuti tanggal dan interval di atas">
        <RangeCharts buckets={group.buckets} />
        <div style={{ marginTop: 16 }}>
          <RangeTables buckets={group.buckets} tot={group.tot} />
        </div>
      </Section>

      <Section id="perbandingan" title="Perbandingan entitas" hint="Pada rentang terpilih; saldo adalah posisi di tanggal akhir">
        <div className="card scroll">
          <table>
            <thead>
              <tr>
                <th>Entitas</th>
                <th>Pendapatan neto</th>
                <th>Laba bersih</th>
                <th>Net margin</th>
                <th>EBITDA</th>
                <th>Kas</th>
                <th>Runway</th>
                <th>Piutang</th>
                <th>Total aset</th>
                <th>Ekuitas</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, v }) => (
                <tr key={e.slug}>
                  <td>
                    <Link href={`/${e.slug}`}>{e.short}</Link>
                  </td>
                  <td>{rp(v.tot.revenue)}</td>
                  <td className={v.tot.netProfit < 0 ? "neg" : ""}>{rp(v.tot.netProfit)}</td>
                  <td>{pct(v.tot.revenue ? v.tot.netProfit / v.tot.revenue : null)}</td>
                  <td className={v.tot.ebitda < 0 ? "neg" : ""}>{rp(v.tot.ebitda)}</td>
                  <td className={v.endSnap.cash < 0 ? "neg" : ""}>{rp(v.endSnap.cash)}</td>
                  <td>{runwayText(v)}</td>
                  <td>{rp(v.endSnap.receivables)}</td>
                  <td>{rp(v.endSnap.totalAssets)}</td>
                  <td className={v.endSnap.equity < 0 ? "neg" : ""}>{rp(v.endSnap.equity)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total gabungan</td>
                <td>{rp(tot.revenue)}</td>
                <td className={tot.netProfit < 0 ? "neg" : ""}>{rp(tot.netProfit)}</td>
                <td>{pct(tot.revenue ? tot.netProfit / tot.revenue : null)}</td>
                <td className={tot.ebitda < 0 ? "neg" : ""}>{rp(tot.ebitda)}</td>
                <td className={g.cash < 0 ? "neg" : ""}>{rp(g.cash)}</td>
                <td></td>
                <td>{rp(g.receivables)}</td>
                <td>{rp(g.totalAssets)}</td>
                <td className={g.equity < 0 ? "neg" : ""}>{rp(g.equity)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="ic" title="Posisi antar entitas (IC)" hint="Saldo di tanggal akhir; pendapatan dan beban IC dalam rentang">
        <div className="card scroll">
          <table>
            <thead>
              <tr>
                <th>Entitas</th>
                <th>Piutang IC</th>
                <th>Utang IC</th>
                <th>Piutang berelasi lain</th>
                <th>Utang berelasi lain</th>
                <th>Pendapatan IC</th>
                <th>Beban IC</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, v }) => (
                <tr key={e.slug}>
                  <td>
                    <Link href={`/${e.slug}`}>{e.short}</Link>
                  </td>
                  <td>{rp(v.endSnap.icRec)}</td>
                  <td>{rp(v.endSnap.icPay)}</td>
                  <td>{rp(v.endSnap.relRec - v.endSnap.icRec)}</td>
                  <td>{rp(v.endSnap.relPay - v.endSnap.icPay)}</td>
                  <td>{rp(v.tot.icRev)}</td>
                  <td>{rp(v.tot.icCost)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total</td>
                <td>{rp(sumIc("icRec"))}</td>
                <td>{rp(sumIc("icPay"))}</td>
                <td>{rp(sumOth("relRec", "icRec"))}</td>
                <td>{rp(sumOth("relPay", "icPay"))}</td>
                <td>{rp(tot.icRev)}</td>
                <td>{rp(tot.icCost)}</td>
              </tr>
            </tbody>
          </table>
          <div className="muted small" style={{ padding: "8px 16px 4px" }}>
            Piutang IC dikurangi utang IC seluruh grup = {rp(mismatch)}
            {Math.abs(mismatch) > 1000 ? " (seharusnya nol bila semua entitas mencatat pasangan transaksinya; periksa pencatatan atau periode yang berbeda)" : " (cocok)"}.
            Pendapatan neto gabungan setelah mengeliminasi pendapatan IC: {rpShort(tot.revenue - tot.icRev)}; laba bersih tidak berubah bila beban IC
            pasangannya ikut dieliminasi.
          </div>
        </div>
      </Section>

      <Section id="entitas" title="Per entitas" hint="Klik untuk membuka detail">
        <div className="grid g-2">
          {errors.map((x) => (
            <div className="err" key={x.slug}>
              <strong>{x.name}</strong>
              <div style={{ marginTop: 6 }}>Gagal ambil data dari spreadsheet.</div>
              <code>{x.error}</code>
            </div>
          ))}
          {rows.map(({ e, v }) => (
            <Link href={`/${e.slug}`} className="card co-card" key={e.slug}>
              <h3>{e.name}</h3>
              <div className="muted small">
                {v.buckets.length ? `${v.buckets[0].label} s.d. ${v.buckets[v.buckets.length - 1].label}` : "Tidak ada data pada rentang ini"}
              </div>
              <div className="co-stats">
                <div>
                  <div className="l">Pendapatan neto</div>
                  <div className="v">{rpShort(v.tot.revenue)}</div>
                </div>
                <div>
                  <div className="l">Laba bersih</div>
                  <div className={`v ${v.tot.netProfit < 0 ? "neg" : "pos"}`}>{rpShort(v.tot.netProfit)}</div>
                </div>
                <div>
                  <div className="l">Net margin</div>
                  <div className="v">{pct(v.tot.revenue ? v.tot.netProfit / v.tot.revenue : null)}</div>
                </div>
                <div>
                  <div className="l">Kas akhir</div>
                  <div className="v">{rpShort(v.endSnap.cash)}</div>
                </div>
                <div>
                  <div className="l">Total aset</div>
                  <div className="v">{rpShort(v.endSnap.totalAssets)}</div>
                </div>
                <div>
                  <div className="l">Ekuitas</div>
                  <div className={`v ${v.endSnap.equity < 0 ? "neg" : ""}`}>{rpShort(v.endSnap.equity)}</div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </Section>
    </>
  );
}
