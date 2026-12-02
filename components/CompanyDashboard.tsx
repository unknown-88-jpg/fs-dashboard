"use client";

import { useMemo } from "react";
import type { Ledger } from "@/lib/ledger";
import type { Control } from "@/lib/parse";
import { computeView, defaultRange, prepare } from "@/lib/engine";
import { buildAlerts } from "@/lib/alerts";
import { FilterBar, RangeProvider, useRange } from "@/components/RangeContext";
import { AlertList } from "@/components/Alerts";
import { RangeKpis } from "@/components/Kpis";
import { RangeCharts, RangeTables } from "@/components/RangeAnalysis";
import { Matrix } from "@/components/Matrix";
import { BsTable, Concentration, CostStructure, LargestTx, PlTable, RelatedPanel, TaxPanel } from "@/components/Panels";
import { CashflowChart, HBar } from "@/components/Charts";
import { Section } from "@/components/Ui";
import { rpShort } from "@/lib/format";

interface Props {
  ledger: Ledger;
  controls: Control[];
}

export function CompanyDashboard({ ledger, controls }: Props) {
  const P = useMemo(() => prepare(ledger), [ledger]);
  const d = defaultRange(P);
  return (
    <RangeProvider min={ledger.start} max={ledger.end} lastData={d.last} defaultTo={d.to}>
      <Inner ledger={ledger} controls={controls} P={P} />
    </RangeProvider>
  );
}

function Inner({ ledger, controls, P }: Props & { P: ReturnType<typeof prepare> }) {
  const r = useRange();
  const view = useMemo(() => computeView(P, r.from, r.to, r.iv), [P, r.from, r.to, r.iv]);
  const mview = useMemo(() => (r.iv === "month" ? view : computeView(P, r.from, r.to, "month")), [P, r.from, r.to, r.iv, view]);
  const alerts = useMemo(
    () => buildAlerts(view, mview, { controls, openingZero: ledger.openingZero }),
    [view, mview, controls, ledger.openingZero]
  );

  return (
    <>
      <FilterBar />

      <Section title="Peringatan dini" hint="Pengecekan otomatis atas data dan kinerja pada rentang yang dipilih">
        <AlertList alerts={alerts} />
      </Section>

      <Section title="Ringkasan rentang">
        <RangeKpis view={view} />
      </Section>

      <Section title="Kinerja per interval" hint="Mengikuti tanggal dan interval di atas">
        <RangeCharts buckets={view.buckets} />
        <div style={{ marginTop: 16 }}>
          <RangeTables buckets={view.buckets} tot={view.tot} />
        </div>
      </Section>

      <div className="grid g-2">
        <Section title="Komposisi pendapatan" hint="Rentang terpilih">
          <div className="card">
            <HBar
              color="var(--chart-1)"
              data={view.revenueLines.map((l) => ({ name: l.label.replace(/^Pendapatan\s+/i, ""), value: l.ytd }))}
            />
          </div>
        </Section>
        {view.cogsLines.length ? (
          <Section title="Beban pokok" hint="Rentang terpilih">
            <div className="card">
              <HBar color="var(--chart-2)" data={view.cogsLines.map((l) => ({ name: l.label, value: l.ytd }))} />
            </div>
          </Section>
        ) : null}
        <Section title="Beban usaha" hint="Rentang terpilih">
          <div className="card">
            <HBar
              color="var(--chart-2)"
              data={view.opexLines.map((l) => ({ name: l.label.replace(/^Beban\s+/i, ""), value: l.ytd }))}
            />
          </div>
        </Section>
      </div>

      <Section title="Struktur biaya dan konsentrasi" hint="Porsi tiap pos biaya, dan ketergantungan pada sumber pendapatan atau biaya terbesar">
        <CostStructure view={view} />
        <div style={{ marginTop: 16 }}>
          <Concentration view={view} />
        </div>
      </Section>

      <Section title="Laba rugi ringkas" hint="Per interval">
        <PlTable view={view} />
      </Section>

      <div className="grid g-2">
        <Section title="Neraca ringkas" hint="Saldo akhir tiap interval">
          <BsTable view={view} />
        </Section>
        <Section
          title="Arus kas"
          hint={`Kas awal ${rpShort(view.startSnap.cash)} → akhir ${rpShort(view.endSnap.cash)}`}
        >
          <div className="card">
            <CashflowChart
              data={view.buckets.map((b) => ({ month: b.label, operasi: b.cfOperating, investasi: b.cfInvesting, pendanaan: b.cfFinancing }))}
            />
          </div>
        </Section>
      </div>

      <Section title="Transaksi terbesar" hint={`${view.journal.count} baris Entry Jurnal pada rentang`}>
        <LargestTx view={view} />
      </Section>

      <Section title="Pajak" hint="Posisi PPN dan PPh, jatuh tempo, dan batas omzet">
        <TaxPanel view={view} startInt={ledger.start} />
      </Section>
      <Section title="Pihak berelasi dan antar perusahaan" hint="Saldo dan transaksi dengan entitas grup, pemegang saham">
        <RelatedPanel view={view} />
      </Section>

      <Section title="Matriks analisa" hint="Rasio per interval, status dinilai dari interval terakhir">
        <Matrix view={view} />
      </Section>
    </>
  );
}
