"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { autoInterval, DAY, fmtRange, fromIso, isoOf, toInt, toMs, type Interval } from "@/lib/engine";

export type PresetKey = "7" | "30" | "month" | "quarter" | "all";
export type IvMode = "auto" | Interval;

const PRESETS: { k: PresetKey; l: string }[] = [
  { k: "7", l: "7 hari" },
  { k: "30", l: "30 hari" },
  { k: "month", l: "Bulan terakhir" },
  { k: "quarter", l: "Kuartal terakhir" },
  { k: "all", l: "Semua" },
];
const GROUPS: { v: Interval; l: string; min: number; why: string }[] = [
  { v: "day", l: "Hari", min: 1, why: "" },
  { v: "week", l: "Minggu", min: 7, why: "Rentang lebih pendek dari 1 minggu" },
  { v: "month", l: "Bulan", min: 28, why: "Rentang lebih pendek dari 1 bulan" },
  { v: "quarter", l: "Kuartal", min: 84, why: "Rentang lebih pendek dari 1 kuartal" },
];
const IV_NAME: Record<Interval, string> = { day: "hari", week: "minggu", month: "bulan", quarter: "kuartal" };

interface RangeCtx {
  from: number; // yyyymmdd
  to: number;
  iv: Interval; // pengelompokan yang berlaku (sudah memperhitungkan mode otomatis)
  ivMode: IvMode;
  min: number;
  max: number;
  lastData: number;
  defaultTo: number;
  active: PresetKey | "custom";
  customOpen: boolean;
  isDefault: boolean;
  setFrom: (iso: string) => void;
  setTo: (iso: string) => void;
  setIvMode: (m: IvMode) => void;
  preset: (k: PresetKey) => void;
  openCustom: () => void;
  reset: () => void;
}

const Ctx = createContext<RangeCtx | null>(null);
export const useRange = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useRange harus di dalam RangeProvider");
  return c;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function RangeProvider({
  min,
  max,
  lastData,
  defaultTo,
  children,
}: {
  min: number;
  max: number;
  lastData: number;
  defaultTo: number;
  children: ReactNode;
}) {
  const [from, setFromS] = useState(min);
  const [to, setToS] = useState(defaultTo);
  const [ivMode, setIvMode] = useState<IvMode>("auto");
  const [customOpen, setCustomOpen] = useState(false);

  // rentang tiap tombol periode; "7" dan "30 hari" berakhir di tanggal transaksi terakhir, sisanya di akhir bulan
  const ranges = useMemo(() => {
    const endMs = toMs(lastData);
    const d = new Date(endMs);
    const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    const quarterStart = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1);
    const r = (f: number, t: number) => ({ from: clamp(f, min, max), to: clamp(t, min, max) });
    return {
      "7": r(toInt(endMs - 6 * DAY), lastData),
      "30": r(toInt(endMs - 29 * DAY), lastData),
      month: r(toInt(monthStart), defaultTo),
      quarter: r(toInt(quarterStart), defaultTo),
      all: r(min, defaultTo),
    } as Record<PresetKey, { from: number; to: number }>;
  }, [min, max, lastData, defaultTo]);

  const active: PresetKey | "custom" = useMemo(() => {
    for (const p of PRESETS) if (ranges[p.k].from === from && ranges[p.k].to === to) return p.k;
    return "custom";
  }, [ranges, from, to]);

  const span = Math.round((toMs(to) - toMs(from)) / DAY) + 1;
  const iv: Interval = useMemo(() => {
    if (ivMode !== "auto") {
      const g = GROUPS.find((x) => x.v === ivMode)!;
      if (span >= g.min) return ivMode; // pilihan manual hanya berlaku bila tidak lebih kasar dari rentang
    }
    return autoInterval(span);
  }, [ivMode, span]);

  const setFrom = useCallback(
    (iso: string) => {
      const v = clamp(fromIso(iso), min, max);
      if (Number.isFinite(v) && v > 0) {
        setFromS(v);
        setToS((t) => (t < v ? v : t)); // tanggal akhir tidak boleh sebelum tanggal awal
      }
    },
    [min, max]
  );
  const setTo = useCallback(
    (iso: string) => {
      const v = clamp(fromIso(iso), min, max);
      if (Number.isFinite(v) && v > 0) {
        setToS(v);
        setFromS((f) => (f > v ? v : f));
      }
    },
    [min, max]
  );
  const preset = useCallback(
    (k: PresetKey) => {
      setFromS(ranges[k].from);
      setToS(ranges[k].to);
      setCustomOpen(false);
    },
    [ranges]
  );
  const reset = useCallback(() => {
    setFromS(ranges.all.from);
    setToS(ranges.all.to);
    setIvMode("auto");
    setCustomOpen(false);
  }, [ranges]);

  const value = useMemo<RangeCtx>(
    () => ({
      from, to, iv, ivMode, min, max, lastData, defaultTo, active, customOpen,
      isDefault: from === ranges.all.from && to === ranges.all.to && ivMode === "auto",
      setFrom, setTo, setIvMode, preset, openCustom: () => setCustomOpen(true), reset,
    }),
    [from, to, iv, ivMode, min, max, lastData, defaultTo, active, customOpen, ranges, setFrom, setTo, preset, reset]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Filter global: pilih periode, lalu (opsional) cara pengelompokan. Mengubah semua bagian di bawahnya. */
export function FilterBar({ note }: { note?: string }) {
  const r = useRange();
  const span = Math.round((toMs(r.to) - toMs(r.from)) / DAY) + 1;
  const showDates = r.customOpen || r.active === "custom";
  const fellBack = r.ivMode !== "auto" && r.ivMode !== r.iv;
  return (
    <div className="filter-bar">
      <div className="filter-row">
        <div className="field">
          <label title="Menentukan tanggal yang dihitung: semua angka ikut berubah">Periode</label>
          <div className="seg">
            {PRESETS.map((p) => (
              <button key={p.k} type="button" data-on={r.active === p.k && !showDates} onClick={() => r.preset(p.k)}>
                {p.l}
              </button>
            ))}
            <button type="button" data-on={showDates} onClick={r.openCustom}>
              Kustom
            </button>
          </div>
        </div>
        <div className="field">
          <label title="Hanya mengubah jumlah kolom/baris di grafik dan tabel, bukan total">Kelompokkan per ⓘ</label>
          <div className="seg">
            <button type="button" data-on={r.ivMode === "auto"} onClick={() => r.setIvMode("auto")} title="Dipilih otomatis menurut panjang rentang">
              Otomatis
            </button>
            {GROUPS.map((g) => {
              const disabled = span < g.min;
              return (
                <button
                  key={g.v}
                  type="button"
                  data-on={r.ivMode === g.v && !disabled}
                  disabled={disabled}
                  title={disabled ? g.why : undefined}
                  onClick={() => r.setIvMode(g.v)}
                >
                  {g.l}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {showDates ? (
        <div className="filter-row" style={{ marginTop: 8 }}>
          <div className="field">
            <label>Dari</label>
            <input type="date" value={isoOf(r.from)} min={isoOf(r.min)} max={isoOf(r.max)} onChange={(e) => r.setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label>Sampai</label>
            <input type="date" value={isoOf(r.to)} min={isoOf(r.min)} max={isoOf(r.max)} onChange={(e) => r.setTo(e.target.value)} />
          </div>
        </div>
      ) : null}
      <div className="filter-note">
        <strong>{fmtRange(toMs(r.from), toMs(r.to))}</strong> · {span} hari · dikelompokkan per {IV_NAME[r.iv]}
        {r.ivMode === "auto" ? " (otomatis)" : fellBack ? " (pilihanmu terlalu kasar untuk rentang ini, disesuaikan otomatis)" : ""}
        {note ? ` · ${note}` : ""}
        {!r.isDefault ? (
          <button type="button" className="link-btn" onClick={r.reset}>
            Atur ulang
          </button>
        ) : null}
      </div>
    </div>
  );
}
