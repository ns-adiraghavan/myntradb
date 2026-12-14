import { useMemo } from "react";
import { Card, SectionTitle } from "../components/ui";
import DataTable, { type Col } from "../components/DataTable";
import { TimeChart } from "../components/Charts";
import { useUi } from "../components/UiContext";
import { list, report, sumReport, type EventKey, type ReportRow } from "../data/metrics";
import { num } from "../lib/format";
import type { TabProps } from "./columns";

type Num = Exclude<keyof ReportRow, "period" | "label" | "start" | "end">;
const COLS: { key: Num; label: string; ev?: EventKey; title: string }[] = [
  { key: "contacted", label: "Sellers contacted", ev: "contacted", title: "Unique sellers called in the period" },
  { key: "attempts", label: "Calling attempts", title: "Sum of Attempted for calls made in the period" },
  { key: "connected", label: "Connected", ev: "connected", title: "Sellers connected" },
  { key: "rnr", label: "RNR", ev: "rnr", title: "Ring, no response" },
  { key: "callbacks", label: "Callbacks", ev: "callback", title: "Callback requested" },
  { key: "interested", label: "Interested", ev: "interested", title: "Dated by Interested Date" },
  { key: "notInterested", label: "Not interested", ev: "notInterested", title: "Dated by call date" },
  { key: "meetings", label: "Meetings scheduled", ev: "meeting", title: "Dated by Meeting Schedule Date" },
  { key: "registrations", label: "Registrations", ev: "registration", title: "Dated by Registration Date" },
  { key: "activations", label: "Accounts activated", ev: "activation", title: "Dated by Account Activation Date" },
  { key: "uploads", label: "Catalogue uploaded", ev: "upload", title: "Dated by Catalogue Upload Date" },
  { key: "goLive", label: "Catalogue go-live", ev: "golive", title: "Dated by Go-Live Date" },
  { key: "liveOptions", label: "Live options", title: "Live options on catalogues that went live in the period" },
];
const GRAIN_NAME = { day: "Day-wise", week: "Week-wise", month: "Month-wise" } as const;

export default function Reports({ rows, win, grain }: TabProps) {
  const ui = useUi();
  const data = useMemo(() => report(rows, grain, win), [rows, grain, win]);
  const totals = useMemo(() => sumReport(data), [data]);
  const cell = (c: (typeof COLS)[number], r: ReportRow) => {
    const v = r[c.key];
    if (!c.ev || !v) return v ? num(v) : <span className="muted">–</span>;
    return <button className="link" onClick={() => ui.openDrill(`${c.label} · ${r.label}`, list(rows, c.ev!, { from: r.start, to: r.end }))}>{num(v)}</button>;
  };
  const cols: Col<ReportRow>[] = [
    { key: "label", label: grain === "day" ? "Date" : grain === "week" ? "Week" : "Month", value: (r) => r.start, render: (r) => <b style={{ whiteSpace: "nowrap" }}>{r.label}</b> },
    ...COLS.map((c): Col<ReportRow> => ({ key: c.key, label: c.label, title: c.title, align: "r", value: (r) => r[c.key], render: (r) => cell(c, r) })),
  ];
  const chartSeries = data.map((r) => ({ label: r.label, Contacted: r.contacted, Connected: r.connected, Interested: r.interested, Registrations: r.registrations, "Accounts activated": r.activations, "Catalogue live": r.goLive }));
  return (
    <div>
      <SectionTitle title={`${GRAIN_NAME[grain]} report`} sub="Each figure is dated by the actual activity date. Use the Day / Week / Month switch and the date range above; click any number for the sellers behind it." />
      <div className="grid g2">
        <Card title="Calling activity" sub={`By ${grain}`}><TimeChart kind={grain === "day" ? "line" : "bar"} data={chartSeries} series={[{ key: "Contacted", label: "Contacted" }, { key: "Connected", label: "Connected" }, { key: "Interested", label: "Interested" }]} /></Card>
        <Card title="Onboarding progress" sub={`Registrations, activations and go-lives by ${grain}`}><TimeChart kind={grain === "day" ? "line" : "bar"} data={chartSeries} series={[{ key: "Registrations", label: "Registrations" }, { key: "Accounts activated", label: "Accounts activated" }, { key: "Catalogue live", label: "Catalogue live" }]} /></Card>
      </div>
      <div style={{ height: 14 }} />
      <Card title={`${GRAIN_NAME[grain]} table`} sub="Latest period first" >
        <DataTable cols={cols} rows={[...data].reverse()} rowKey={(r) => r.period} pageSize={31} exportName={`myntra-${grain}-report`}
          totals={Object.fromEntries([["label", "Total"], ...COLS.map((c) => [c.key, num(totals[c.key])])])} empty="No dated activity in this selection." />
      </Card>
    </div>
  );
}
