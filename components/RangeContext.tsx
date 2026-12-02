"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { DAY, fromIso, isoOf, toInt, toMs, type Interval } from "@/lib/engine";

interface RangeCtx {
  from: number; // yyyymmdd
  to: number;
  iv: Interval;
  min: number; // batas bawah input tanggal
  max: number; // batas atas input tanggal
  lastData: number; // tanggal transaksi terakhir
  defaultTo: number; // akhir bulan transaksi terakhir
  setFrom: (iso: string) => void;
  setTo: (iso: string) => void;
  setIv: (iv: Interval) => void;
  preset: (kind: "7" | "30" | "month" | "quarter" | "all") => void;
  isDefault: boolean;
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
  const [iv, setIv] = useState<Interval>("month");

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
    (kind: "7" | "30" | "month" | "quarter" | "all") => {
      const endMs = toMs(lastData);
      if (kind === "all") {
        setFromS(min);
        setToS(defaultTo);
        setIv("month");
        return;
      }
      let f: number;
      if (kind === "7") f = toInt(endMs - 6 * DAY);
      else if (kind === "30") f = toInt(endMs - 29 * DAY);
      else {
        const d = new Date(endMs);
        const m = kind === "month" ? d.getUTCMonth() : Math.floor(d.getUTCMonth() / 3) * 3;
        f = toInt(Date.UTC(d.getUTCFullYear(), m, 1));
      }
      setFromS(clamp(f, min, max));
      // bulan/kuartal terakhir berakhir di akhir bulan (ikut penyesuaian akhir bulan); 7 dan 30 hari berakhir di tanggal transaksi terakhir
      setToS(kind === "7" || kind === "30" ? lastData : defaultTo);
      setIv(kind === "quarter" ? "week" : "day");
    },
    [min, max, lastData, defaultTo]
  );

  const value = useMemo<RangeCtx>(
    () => ({ from, to, iv, min, max, lastData, defaultTo, setFrom, setTo, setIv, preset, isDefault: from === min && to === defaultTo && iv === "month" }),
    [from, to, iv, min, max, lastData, defaultTo, setFrom, setTo, preset]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const INTERVALS: { v: Interval; l: string }[] = [
  { v: "day", l: "Harian" },
  { v: "week", l: "Mingguan" },
  { v: "month", l: "Bulanan" },
  { v: "quarter", l: "Kuartal" },
];

/** Filter global: tanggal awal, tanggal akhir, interval. Menempel di atas dan mengubah semua section di bawahnya. */
export function FilterBar({ note }: { note?: string }) {
  const r = useRange();
  const span = Math.round((toMs(r.to) - toMs(r.from)) / DAY) + 1;
  return (
    <div className="filter-bar">
      <div className="range-bar">
        <div className="field">
          <label>Dari</label>
          <input type="date" value={isoOf(r.from)} min={isoOf(r.min)} max={isoOf(r.max)} onChange={(e) => r.setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label>Sampai</label>
          <input type="date" value={isoOf(r.to)} min={isoOf(r.min)} max={isoOf(r.max)} onChange={(e) => r.setTo(e.target.value)} />
        </div>
        <div className="field">
          <label>Interval</label>
          <div className="seg">
            {INTERVALS.map((x) => (
              <button key={x.v} type="button" data-on={r.iv === x.v} onClick={() => r.setIv(x.v)}>
                {x.l}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label>Cepat</label>
          <div className="seg">
            <button type="button" onClick={() => r.preset("7")}>7 hari</button>
            <button type="button" onClick={() => r.preset("30")}>30 hari</button>
            <button type="button" onClick={() => r.preset("month")}>Bulan terakhir</button>
            <button type="button" onClick={() => r.preset("quarter")}>Kuartal terakhir</button>
            <button type="button" onClick={() => r.preset("all")}>Semua</button>
          </div>
        </div>
      </div>
      <div className="muted small filter-note">
        {span} hari dipilih, {isoOf(r.from)} s.d. {isoOf(r.to)}. Semua bagian di bawah mengikuti filter ini.
        {note ? ` ${note}` : ""}
      </div>
    </div>
  );
}
