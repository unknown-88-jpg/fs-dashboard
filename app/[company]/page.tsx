import { notFound } from "next/navigation";
import { getCompany, sheetUrlOf } from "@/lib/companies";
import { safeModel } from "@/lib/data";
import type { CompanyModel, Line } from "@/lib/parse";
import { pct, rp, rpShort, wibTime } from "@/lib/format";
import { Kpi, Section } from "@/components/Ui";
import { CompanyDashboard } from "@/components/CompanyDashboard";

export const dynamic = "force-dynamic";

const isOk = (s: string | null) => !!s && /^ok$/i.test(s.trim());

export default async function CompanyPage({ params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const c = getCompany(company);
  if (!c) notFound();

  const r = await safeModel(c);
  if (!r.ok) {
    return (
      <div className="err">
        <strong>Gagal ambil data {c.name}</strong>
        <div style={{ margin: "6px 0" }}>
          {c.source.kind === "csv" ? (
            <>
              Cek env <code>{c.prefix}_TB_CSV_URL</code> dan <code>{c.prefix}_EJ_CSV_URL</code>{" "}
              di Vercel, dan pastikan publikasi web di spreadsheet masih aktif.
            </>
          ) : (
            <>
              Cek env <code>{c.prefix}_SCRIPT_URL</code> dan <code>SHEETS_TOKEN</code> di Vercel, dan
              pastikan deployment Apps Script-nya aktif.
            </>
          )}
        </div>
        <code>{r.error}</code>
      </div>
    );
  }

  const m = r.model;
  const sheetUrl = sheetUrlOf(c);
  const isTb = m.source === "tb" && !!m.ledger;

  if (m.reportIdx < 0) {
    return (
      <>
        <h1>{c.name}</h1>
        <p className="muted">Belum ada transaksi di sheet. Isi Entry Jurnal dulu.</p>
      </>
    );
  }

  const failed = m.controls.filter((x) => !x.ok);
  const subs = [
    { name: "Aging piutang (AR) vs TB", s: m.subledger.ar },
    { name: "Aging utang (AP) vs TB", s: m.subledger.ap },
  ];

  return (
    <>
      <div className="head">
        <div>
          <h1>{c.name}</h1>
          <div className="muted small">
            Periode TB {m.months[0]} s.d. {m.months[m.months.length - 1]} · diambil {wibTime(new Date(m.fetchedAt))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {sheetUrl ? (
            <a className="btn" href={sheetUrl} target="_blank" rel="noreferrer">
              Buka spreadsheet
            </a>
          ) : null}
          <form action="/api/refresh" method="post">
            <button className="btn" type="submit">
              Refresh
            </button>
          </form>
        </div>
      </div>

      {isTb ? <CompanyDashboard ledger={m.ledger!} controls={m.controls} /> : <LegacyStatements m={m} />}

      <Section
        id="pengecekan"
        title="Pengecekan data"
        hint={isTb ? "Dihitung dari TB dan Entry Jurnal, berlaku untuk seluruh periode" : "Dibaca dari kolom control & status di spreadsheet"}
      >
        <div className="card checks">
          <div className="check">
            <span>
              {isTb ? "Kontrol internal data" : "Kontrol internal PL / BS / CF"}{" "}
              <span className="muted small">({m.controls.length - failed.length}/{m.controls.length} lolos)</span>
            </span>
            <span className={`badge ${failed.length ? "bad" : "ok"}`}>{failed.length ? "Ada selisih" : "OK"}</span>
          </div>
          {failed.map((f) => (
            <div className="check" key={f.sheet + f.label}>
              <span className="small">
                {f.sheet}: {f.label}
              </span>
              <span className="neg small">{f.note ?? `selisih ${rp(f.maxAbs)}`}</span>
            </div>
          ))}
          {(isTb ? [] : subs).map(({ name, s }) => (
            <div className="check" key={name}>
              <span>
                {name}
                {s.diff !== null && s.diff !== 0 && !isOk(s.status) ? (
                  <span className="muted small">
                    {" "}
                    · selisih {typeof s.diff === "number" ? rp(s.diff) : s.diff}
                  </span>
                ) : null}
              </span>
              <span className={`badge ${isOk(s.status) ? "ok" : "warn"}`}>{s.status ?? "tidak ada"}</span>
            </div>
          ))}
        </div>
      </Section>

      <footer>
        {isTb
          ? `Sumber: tab TB dan Entry Jurnal spreadsheet ${c.short}. Semua angka dihitung ulang dari jurnal untuk rentang tanggal yang dipilih; penyesuaian di luar jurnal (mis. penyusutan dari Fixed Asset) ikut sebagai penyesuaian akhir bulan sehingga cocok dengan TB. Angka dari link publish-to-web dibulatkan ke Rupiah.`
          : `Sumber: sheet PL, BS, CF, AR, AP pada spreadsheet ${c.short}.`}{" "}
        Nilai dalam Rupiah.
      </footer>
    </>
  );
}

/** Sumber Apps Script (tab PL/BS/CF) tidak memuat jurnal, jadi tidak bisa difilter per tanggal. */
function LegacyStatements({ m }: { m: CompanyModel }) {
  const { pl, bs } = m;
  const act = m.activeMonths;
  const cur = bs.current;
  const plRows: { l: Line; cls?: string }[] = [
    { l: { ...pl.revenue, label: "Pendapatan neto" }, cls: "total" },
    { l: { ...pl.grossProfit, label: "Laba bruto" }, cls: "total" },
    { l: { ...pl.operatingProfit, label: "Laba usaha" }, cls: "total" },
    { l: { ...pl.netProfit, label: "Laba (rugi) bersih" }, cls: "total" },
  ];
  return (
    <>
      <div className="card muted small" style={{ marginBottom: 16 }}>
        Entitas ini memakai sumber Apps Script (tab PL, BS, CF) yang tidak memuat Entry Jurnal, jadi filter tanggal dan analisis harian tidak tersedia.
        Isi <code>_TB_CSV_URL</code> dan <code>_EJ_CSV_URL</code> untuk mengaktifkannya.
      </div>
      <div className="grid g-kpi">
        <Kpi label="Pendapatan neto (YTD)" value={rpShort(pl.revenue.ytd)} />
        <Kpi label="Laba bersih (YTD)" value={rpShort(pl.netProfit.ytd)} tone={pl.netProfit.ytd < 0 ? "neg" : "pos"} sub={`Net margin ${pct(pl.revenue.ytd ? pl.netProfit.ytd / pl.revenue.ytd : null)}`} />
        <Kpi label={`Kas akhir ${m.reportLabel}`} value={rpShort(cur.cash)} />
        <Kpi label="Ekuitas" value={rpShort(cur.equity)} tone={cur.equity < 0 ? "neg" : "neutral"} />
      </div>
      <Section title="Laba rugi ringkas">
        <div className="card scroll">
          <table>
            <thead>
              <tr>
                <th>Rp</th>
                {act.map((i) => (
                  <th key={i}>{m.months[i]}</th>
                ))}
                <th>YTD</th>
              </tr>
            </thead>
            <tbody>
              {plRows.map(({ l, cls }) => (
                <tr key={l.label} className={cls}>
                  <td>{l.label}</td>
                  {act.map((i) => (
                    <td key={i} className={l.m[i] < 0 ? "neg" : ""}>{rp(l.m[i])}</td>
                  ))}
                  <td className={l.ytd < 0 ? "neg" : ""}>{rp(l.ytd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
