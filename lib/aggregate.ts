import { bucketStart, type Bucket, type Interval, type Snap, type View } from "./engine";

export type GroupView = Pick<View, "buckets" | "tot" | "endSnap" | "startSnap">;

const SNAP_KEYS: (keyof Snap)[] = [
  "cash", "receivables", "currentAssets", "nonCurrentAssets", "totalAssets", "liabilities", "equity", "payables",
  "currentLiabilities", "inventory", "debt", "taxPre", "taxPay", "relRec", "relPay", "icRec", "icPay",
];
const zeroSnap = (): Snap => Object.fromEntries(SNAP_KEYS.map((k) => [k, 0])) as unknown as Snap;
const addSnap = (a: Snap, b: Snap): Snap => {
  const o = { ...a };
  for (const k of SNAP_KEYS) o[k] = a[k] + b[k];
  return o;
};

const FLOW_KEYS: (keyof Bucket)[] = [
  "revenueGross", "returns", "revenue", "cogs", "grossProfit", "opex", "operatingProfit", "otherNet", "tax", "netProfit",
  "ebitda", "dep", "interest", "payroll", "icRev", "icCost", "cashIn", "cashOut", "arNew", "arPaid", "apNew", "apPaid",
  "cfOperating", "cfInvesting", "cfFinancing", "netChange", "lines", "revBase", "costBase", "cogsBase",
];
const CUM_KEYS: (keyof Bucket)[] = ["cumNet", "cumOcf", "cumGross"];

/** Menjumlahkan tampilan beberapa entitas per interval. Entitas yang belum mulai dihitung nol; yang sudah berhenti membawa saldo terakhirnya. */
export function aggregateViews(views: View[], iv: Interval): GroupView {
  const maps = views.map((v) => new Map(v.buckets.map((b) => [bucketStart(b.lo, iv), b])));
  const keys = [...new Set(views.flatMap((v) => v.buckets.map((b) => bucketStart(b.lo, iv))))].sort((a, b) => a - b);

  const buckets: Bucket[] = keys.map((key) => {
    let tpl: Bucket | null = null;
    const acc: Record<string, number> = {};
    for (const k of [...FLOW_KEYS, ...CUM_KEYS]) acc[k as string] = 0;
    let snap = zeroSnap();
    let burn = 0;
    let baseDays = 0;
    views.forEach((v, i) => {
      if (!v.buckets.length) return;
      const hit = maps[i].get(key);
      const firstKey = bucketStart(v.buckets[0].lo, iv);
      if (hit) {
        tpl ??= hit;
        for (const k of FLOW_KEYS) acc[k as string] += hit[k] as number;
        for (const k of CUM_KEYS) acc[k as string] += hit[k] as number;
        snap = addSnap(snap, hit.snap);
        burn += hit.burn ?? 0;
        baseDays = Math.max(baseDays, hit.baseDays);
      } else if (key > firstKey) {
        // entitas sudah berhenti: saldo dan kumulatif terakhir tetap ikut
        const lastB = v.buckets[v.buckets.length - 1];
        for (const k of CUM_KEYS) acc[k as string] += lastB[k] as number;
        snap = addSnap(snap, lastB.snap);
      }
    });
    const t = tpl as Bucket | null;
    const b = (t ?? views.flatMap((v) => v.buckets)[0]) as Bucket;
    const runway = snap.cash <= 0 ? 0 : burn > 0 ? snap.cash / burn : null;
    return {
      ...b,
      ...(acc as unknown as Partial<Bucket>),
      snap,
      burn: burn > 0 ? burn : null,
      runway,
      baseDays: baseDays || b.baseDays,
    };
  });

  const tot = { ...(views[0]?.tot ?? ({} as View["tot"])) } as Record<string, number>;
  for (const k of Object.keys(tot)) tot[k] = views.reduce((s, v) => s + ((v.tot as unknown as Record<string, number>)[k] ?? 0), 0);
  tot.days = Math.max(0, ...views.map((v) => v.tot.days));

  const startSnap = views.reduce((s, v) => addSnap(s, v.startSnap), zeroSnap());
  const endSnap = buckets.length ? buckets[buckets.length - 1].snap : startSnap;
  return { buckets, tot: tot as unknown as View["tot"], startSnap, endSnap };
}
