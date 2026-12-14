import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, BAR, BLUE_RAMP, GRID, INK2, SERIES } from "../lib/theme";
import { num, pct } from "../lib/format";
import type { Tally } from "../data/metrics";

/** Horizontal bar list: name, thin bar, direct value. Rows are buttons when onPick is given (drill-down). */
export function HBars({ data, onPick, color = BAR, total, empty = "No data in this selection." }: { data: Tally[]; onPick?: (name: string) => void; color?: string; total?: number; empty?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <div style={{ color: "var(--ink-3)", padding: "10px 0" }}>{empty}</div>;
  return (
    <div>
      {data.map((d) => {
        const inner = (
          <>
            <span className="n" title={d.name}>{d.name}</span>
            <span className="track"><span className="fill" style={{ width: `${(d.value / max) * 100}%`, background: color, display: "block" }} /></span>
            <span className="val">{num(d.value)}{total ? <span className="muted" style={{ fontWeight: 400 }}> · {pct(d.value / total)}</span> : null}</span>
          </>
        );
        return onPick ? <button key={d.name} className="hb" onClick={() => onPick(d.name)} title="Click to see these sellers">{inner}</button> : <div key={d.name} className="hb">{inner}</div>;
      })}
    </div>
  );
}

/** Ordinal funnel: lighter -> darker steps of one hue; conversion shown against the previous stage. */
export function Funnel({ stages, onPick }: { stages: { name: string; value: number }[]; onPick?: (i: number) => void }) {
  const max = Math.max(1, stages[0]?.value ?? 1);
  const ramp = stages.map((_, i) => BLUE_RAMP[Math.min(BLUE_RAMP.length - 1, Math.round((i / Math.max(1, stages.length - 1)) * (BLUE_RAMP.length - 1)))]);
  return (
    <div>
      {stages.map((s, i) => {
        const prev = i === 0 ? null : stages[i - 1].value;
        return (
          <button key={s.name} className="hb" style={{ gridTemplateColumns: "minmax(110px, 30%) 1fr auto" }} onClick={() => onPick?.(i)} title="Click to see these sellers">
            <span className="n">{s.name}</span>
            <span className="track" style={{ height: 14 }}><span className="fill" style={{ width: `${(s.value / max) * 100}%`, background: ramp[i], display: "block" }} /></span>
            <span className="val" style={{ minWidth: 110 }}>{num(s.value)}<span className="muted" style={{ fontWeight: 400 }}> {prev ? `· ${pct(prev ? s.value / prev : 0)} of prev` : ""}</span></span>
          </button>
        );
      })}
    </div>
  );
}

export interface TSeries { key: string; label: string }
const Tip = ({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) =>
  active && payload?.length ? (
    <div className="tip"><b>{label}</b>{payload.map((p) => <div key={p.name}><span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: p.color, marginRight: 6 }} />{p.name}</span><span className="num">{num(p.value)}</span></div>)}</div>
  ) : null;

/** Time chart: lines for daily series, thin grouped columns for week / month. One axis, one unit. */
export function TimeChart({ data, series: allSeries, kind, height = 240 }: { data: Record<string, number | string>[]; series: TSeries[]; kind: "line" | "bar"; height?: number }) {
  // a series with no values in the selection stays off the chart until it has data
  const live = allSeries.filter((s) => data.some((d) => Number(d[s.key]) > 0));
  const series = live.length ? live : allSeries;
  if (!data.length) return <div style={{ color: "var(--ink-3)", padding: 20 }}>No dated activity in this selection.</div>;
  const common = { data, margin: { top: 8, right: 8, bottom: 0, left: -8 } };
  const axes = (
    <>
      <CartesianGrid stroke={GRID} vertical={false} />
      <XAxis dataKey="label" tick={{ fill: INK2, fontSize: 11 }} stroke={AXIS} tickLine={false} interval="preserveStartEnd" />
      <YAxis tick={{ fill: INK2, fontSize: 11 }} stroke={AXIS} tickLine={false} allowDecimals={false} width={44} />
      <Tooltip content={<Tip />} cursor={{ fill: "rgba(37,125,224,.06)" }} />
      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, paddingTop: 6 }} formatter={(v) => <span style={{ color: INK2 }}>{v}</span>} />
    </>
  );
  return (
    <div role="img" aria-label={`Chart of ${series.map((s) => s.label).join(", ")} over time`}>
      <ResponsiveContainer width="100%" height={height}>
        {kind === "line" ? (
          <LineChart {...common}>{axes}{series.map((s, i) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES[i]} strokeWidth={2} dot={{ r: 4, stroke: "#fff", strokeWidth: 2, fill: SERIES[i] }} activeDot={{ r: 5 }} />)}</LineChart>
        ) : (
          <BarChart {...common} barGap={2} barCategoryGap="28%">{axes}{series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={22} />)}</BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
