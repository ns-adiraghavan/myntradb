import { useMemo, useState } from "react";
import MultiSelect from "./MultiSelect";
import { Seg } from "./ui";
import { FILTER_FIELDS, NO_FILTERS, activeFilterCount, addDays, bucket, periodEnd, uniqueValues, type Filters, type Grain, type Win } from "../data/metrics";
import type { Seller } from "../data/types";
import { STAGES } from "../data/metrics";

interface Props {
  filters: Filters; setFilters: (f: Filters) => void; win: Win; setWin: (w: Win) => void; grain: Grain; setGrain: (g: Grain) => void;
  rows: Seller[]; shown: number; asOf: string | null; bounds: [string, string] | null;
}
export default function FilterBar({ filters, setFilters, win, setWin, grain, setGrain, rows, shown, asOf, bounds }: Props) {
  const [more, setMore] = useState(false);
  const opts = useMemo(() => Object.fromEntries(FILTER_FIELDS.map((f) => {
    const v = uniqueValues(rows, f.pick);
    return [f.key, f.key === "stage" ? STAGES.filter((s) => v.includes(s)) : v];
  })) as Record<string, string[]>, [rows]);
  const n = activeFilterCount(filters) - (filters.q.trim() ? 1 : 0);
  const end = asOf ?? bounds?.[1] ?? null;
  const preset = (k: "all" | "day" | "7d" | "week" | "month") => {
    if (k === "all" || !end) return setWin({ from: null, to: null });
    if (k === "day") return setWin({ from: end, to: end });
    if (k === "7d") return setWin({ from: addDays(end, -6), to: end });
    if (k === "week") return setWin({ from: bucket(end, "week"), to: periodEnd(bucket(end, "week"), "week") });
    return setWin({ from: end.slice(0, 7) + "-01", to: periodEnd(end.slice(0, 7), "month") });
  };
  const dirty = n > 0 || filters.q.trim() || win.from || win.to;
  return (
    <div className="filterbar">
      <div className="row">
        <div className="field" style={{ width: 240 }}><input className="plain" placeholder="Search Seller ID or brand…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} aria-label="Search seller ID or brand" /></div>
        <div className="field" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="lbl">From</span><input type="date" className="plain" style={{ width: 128 }} value={win.from ?? ""} min={bounds?.[0]} max={bounds?.[1]} onChange={(e) => setWin({ ...win, from: e.target.value || null })} />
          <span className="lbl">To</span><input type="date" className="plain" style={{ width: 128 }} value={win.to ?? ""} min={bounds?.[0]} max={bounds?.[1]} onChange={(e) => setWin({ ...win, to: e.target.value || null })} />
        </div>
        <div className="seg">
          {([["all", "All"], ["day", "Latest day"], ["7d", "7 days"], ["week", "This week"], ["month", "This month"]] as const).map(([k, l]) => <button key={k} onClick={() => preset(k)}>{l}</button>)}
        </div>
        <Seg<Grain> value={grain} onChange={setGrain} options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }]} />
        <button className="btn" onClick={() => setMore((m) => !m)} aria-expanded={more}>⚙ Filters{n ? ` (${n})` : ""}</button>
        {dirty ? <button className="btn" onClick={() => { setFilters(NO_FILTERS); setWin({ from: null, to: null }); }}>✕ Clear all</button> : null}
        <span className="muted" style={{ marginLeft: "auto", fontSize: 12 }}>{shown.toLocaleString("en-IN")} of {rows.length.toLocaleString("en-IN")} sellers{win.from || win.to ? " · date window applied to dated activity" : ""}</span>
      </div>
      {more && (
        <div className="more">
          {FILTER_FIELDS.map((f) => <MultiSelect key={f.key} label={f.label} options={opts[f.key]} selected={filters[f.key]} onChange={(v) => setFilters({ ...filters, [f.key]: v })} />)}
        </div>
      )}
    </div>
  );
}
