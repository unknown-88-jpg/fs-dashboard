import { COMPANIES } from "@/lib/companies";
import { safeModel } from "@/lib/data";
import { wibTime } from "@/lib/format";
import { HomeDashboard, type HomeEntity, type HomeError } from "@/components/HomeDashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const results = await Promise.all(COMPANIES.map(async (c) => ({ c, r: await safeModel(c) })));
  const fetched = results.find((x) => x.r.ok);
  const at = fetched && fetched.r.ok ? new Date(fetched.r.model.fetchedAt) : null;

  const entities: HomeEntity[] = [];
  const errors: HomeError[] = [];
  for (const { c, r } of results) {
    if (!r.ok) errors.push({ slug: c.slug, name: c.name, error: r.error });
    else if (r.model.ledger) {
      // Ringkasan tidak butuh teks keterangan; dibuang supaya data yang dikirim ke browser lebih kecil
      entities.push({
        slug: c.slug,
        short: c.short,
        name: c.name,
        ledger: { ...r.model.ledger, descs: [], parties: [], dupes: r.model.ledger.dupes.slice(0, 5) },
        controls: r.model.controls,
      });
    } else errors.push({ slug: c.slug, name: c.name, error: "Sumber Apps Script tidak memuat Entry Jurnal, jadi tidak bisa ikut ringkasan berbasis tanggal." });
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>Ringkasan</h1>
          <div className="muted small">
            {at ? `Data diambil dari Google Sheets: ${wibTime(at)}` : "Data belum bisa diambil"}
          </div>
        </div>
        <form action="/api/refresh" method="post">
          <button className="btn primary" type="submit">
            Refresh data sekarang
          </button>
        </form>
      </div>

      {entities.length ? (
        <HomeDashboard entities={entities} errors={errors} />
      ) : (
        <div className="grid g-2">
          {errors.map((x) => (
            <div className="err" key={x.slug}>
              <strong>{x.name}</strong>
              <div style={{ marginTop: 6 }}>Gagal ambil data dari spreadsheet.</div>
              <code>{x.error}</code>
            </div>
          ))}
        </div>
      )}

      <footer>
        Angka dibaca langsung dari spreadsheet masing-masing entitas dan dihitung ulang dari Entry Jurnal sesuai rentang tanggal yang dipilih, jadi
        dashboard ini otomatis ikut berubah saat Entry Jurnal di spreadsheet diisi. Cache {Number(process.env.SHEETS_CACHE_SECONDS || 600) / 60} menit.
        Total gabungan adalah penjumlahan sederhana per entitas (tanpa eliminasi antar entitas), bukan laporan konsolidasi resmi.
      </footer>
    </>
  );
}
