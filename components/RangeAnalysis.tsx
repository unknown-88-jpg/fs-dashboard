"use client";

import { useState } from "react";
import type { Bucket, View } from "@/lib/engine";
import { BalanceChart, MonthlyChart } from "@/components/Charts";
import { rp, rpShort } from "@/lib/format";

const nf1 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const pctOf = (a: number, b: number) => (b ? `${nf1.format((a / b) * 100)}%` : "–");
const tone = (n: number) => (n < 0 ? "neg" : "");
const runwayText = (r: number | null) => (r === null ? "Aman" : r === 0 ? "Kas ≤ 0" : `${nf1.format(r)} bln`);

type Tot = View["tot"];

export function RangeCharts({ buckets }: { buckets: Bucket[] }) {
  return (
    <div className="grid g-2">
      <div className="card">
        <div className="chart-title">Pendapatan, beban, dan laba</div>
        <MonthlyChart data={buckets.map((b) => ({ month: b.label, pendapatan: b.revenue, beban: b.cogs + b.opex, laba: b.netProfit }))} />
      </div>
      <div className="card">
        <div className="chart-title">Saldo kas, piutang, dan utang usaha</div>
        <BalanceChart data={buckets.map((b) => ({ month: b.label, kas: b.snap.cash, piutang: b.snap.receivables, utang: b.snap.payables }))} />
      </div>
    </div>
  );
}

export function RangeTables({ buckets, tot }: { buckets: Bucket[]; tot: Tot }) {
  const [view, setView] = useState<"ops" | "cfo">("ops");
  if (!buckets.length) return <div className="muted">Rentang tanggal tidak valid.</div>;
  const last = buckets[buckets.length - 1];
  return (
    <div>
      <div className="seg">
        <button type="button" data-on={view === "ops"} onClick={() => setView("ops")}>Operasional, piutang & utang</button>
        <button type="button" data-on={view === "cfo"} onClick={() => setView("cfo")}>Indikator CFO</button>
      </div>
      {view === "cfo" ? (
        <div className="card scroll" style={{ marginTop: 8, maxHeight: 460 }}>
          <table>
            <thead>
              <tr>
                <th>Periode</th><th>EBITDA</th><th>Margin</th><th>Bunga</th><th>Gaji</th><th>Gaji ÷ pend.</th>
                <th>Burn/30 hari</th><th>Runway</th><th>Pajak dimuka</th><th>Utang pajak</th>
                <th>Piutang berelasi</th><th>Utang berelasi</th><th>Pend. IC</th><th>Beban IC</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b, i) => (
                <tr key={i}>
                  <td>{b.label}</td>
                  <td className={tone(b.ebitda)}>{rp(b.ebitda)}</td>
                  <td>{pctOf(b.ebitda, b.revenue)}</td>
                  <td>{rp(b.interest)}</td>
                  <td>{rp(b.payroll)}</td>
                  <td>{pctOf(b.payroll, b.revenue)}</td>
                  <td>{b.burn === null ? "–" : rp(b.burn)}</td>
                  <td className={b.runway !== null && b.runway < 3 ? "neg" : ""}>{runwayText(b.runway)}</td>
                  <td>{rp(b.snap.taxPre)}</td>
                  <td>{rp(b.snap.taxPay)}</td>
                  <td>{rp(b.snap.relRec)}</td>
                  <td>{rp(b.snap.relPay)}</td>
                  <td>{rp(b.icRev)}</td>
                  <td>{rp(b.icCost)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total / akhir rentang</td>
                <td className={tone(tot.ebitda)}>{rp(tot.ebitda)}</td>
                <td>{pctOf(tot.ebitda, tot.revenue)}</td>
                <td>{rp(tot.interest)}</td>
                <td>{rp(tot.payroll)}</td>
                <td>{pctOf(tot.payroll, tot.revenue)}</td>
                <td>{last.burn === null ? "–" : rp(last.burn)}</td>
                <td>{runwayText(last.runway)}</td>
                <td>{rp(last.snap.taxPre)}</td>
                <td>{rp(last.snap.taxPay)}</td>
                <td>{rp(last.snap.relRec)}</td>
                <td>{rp(last.snap.relPay)}</td>
                <td>{rp(tot.icRev)}</td>
                <td>{rp(tot.icCost)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card scroll" style={{ marginTop: 8, maxHeight: 460 }}>
          <table>
            <thead>
              <tr>
                <th>Periode</th><th>Pendapatan</th><th>Beban</th><th>Laba</th><th>Kas masuk</th><th>Kas keluar</th>
                <th>Piutang baru</th><th>Pelunasan</th><th>Utang baru</th><th>Bayar utang</th>
                <th>Saldo kas</th><th>Saldo piutang</th><th>Saldo utang</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b, i) => (
                <tr key={i}>
                  <td>{b.label}</td>
                  <td>{rp(b.revenue)}</td>
                  <td>{rp(b.cogs + b.opex)}</td>
                  <td className={tone(b.netProfit)}>{rp(b.netProfit)}</td>
                  <td>{rp(b.cashIn)}</td>
                  <td>{rp(b.cashOut)}</td>
                  <td>{rp(b.arNew)}</td>
                  <td>{rp(b.arPaid)}</td>
                  <td>{rp(b.apNew)}</td>
                  <td>{rp(b.apPaid)}</td>
                  <td className={tone(b.snap.cash)}>{rp(b.snap.cash)}</td>
                  <td>{rp(b.snap.receivables)}</td>
                  <td>{rp(b.snap.payables)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total / akhir rentang</td>
                <td>{rp(tot.revenue)}</td>
                <td>{rp(tot.cogs + tot.opex)}</td>
                <td className={tone(tot.netProfit)}>{rp(tot.netProfit)}</td>
                <td>{rp(tot.cashIn)}</td>
                <td>{rp(tot.cashOut)}</td>
                <td>{rp(tot.arNew)}</td>
                <td>{rp(tot.arPaid)}</td>
                <td>{rp(tot.apNew)}</td>
                <td>{rp(tot.apPaid)}</td>
                <td className={tone(last.snap.cash)}>{rp(last.snap.cash)}</td>
                <td>{rp(last.snap.receivables)}</td>
                <td>{rp(last.snap.payables)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="muted small" style={{ marginTop: 8 }}>
        Piutang baru = debit piutang usaha, pelunasan = kredit piutang usaha; utang baru = kredit utang usaha, bayar utang = debit utang usaha.
        Kas masuk/keluar tidak menghitung pemindahan antar akun kas. Burn dan runway dihitung dari kas bersih 90 hari terakhir sampai akhir tiap
        interval. EBITDA = laba usaha + penyusutan. Saldo adalah posisi di akhir tiap interval, jadi hanya berubah bila tanggal akhir berubah.
        Total {rpShort(tot.cashIn - tot.cashOut)} kas bersih (kas masuk − keluar) pada rentang ini.
      </div>
    </div>
  );
}
