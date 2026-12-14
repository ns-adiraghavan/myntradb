import { useMemo, useState } from "react";
import { Card, SectionTitle, Tag, Info } from "../components/ui";
import { Kpi } from "../components/KpiTile";
import { TimeChart } from "../components/Charts";
import DataTable, { type Col } from "../components/DataTable";
import { useUi } from "../components/UiContext";
import { PENDING_ACTIVITIES, STAGES, STAGE_HELP, list, pendingOnboarding, report, type Pending } from "../data/metrics";
import { fmtDate, num } from "../lib/format";
import { sellerColumns, type TabProps } from "./columns";

export default function Onboarding({ rows, win, grain, meta }: TabProps) {
  const ui = useUi();
  const C = sellerColumns(ui);
  const [act, setAct] = useState<string | null>(null);
  const pend = useMemo(() => pendingOnboarding(rows, meta.dataAsOf), [rows, meta]);
  const shown = act ? pend.filter((p) => p.activity === act) : pend;
  const series = useMemo(() => report(rows, grain, win).map((r) => ({ label: r.label, Interested: r.interested, Registered: r.registrations, "Account activated": r.activations, "Catalogue uploaded": r.uploads, "Catalogue live": r.goLive })), [rows, grain, win]);
  const milestoneRows = useMemo(() => rows.filter((s) => s.interested || s.regDate || s.activationDate || s.uploadDate || s.goLiveDate), [rows]);
  const pcols: Col<Pending>[] = [
    { key: "brand", label: "Brand name", value: (p) => p.seller.brand, render: (p) => <button className="link" onClick={(e) => { e.stopPropagation(); ui.openSeller(p.seller); }}>{p.seller.brand ?? p.seller.id}</button> },
    { key: "id", label: "Seller ID", value: (p) => p.seller.id, render: (p) => <span className="mono" style={{ fontSize: 11.5 }}>{p.seller.id}</span> },
    { key: "stage", label: "Current stage", value: (p) => p.seller.stage, render: (p) => (p.seller.stage ? <Tag tone="blue">{p.seller.stage}</Tag> : <>–</>) },
    { key: "activity", label: "Pending activity", value: (p) => p.activity, render: (p) => <b>{p.activity}</b> },
    { key: "since", label: "Waiting since", value: (p) => p.since, render: (p) => <>{fmtDate(p.since)}</> },
    { key: "days", label: "Days pending", align: "r", value: (p) => p.days, render: (p) => (p.days == null ? <>–</> : <Tag tone={p.days >= 7 ? "crit" : p.days >= 3 ? "warn" : undefined}>{p.days === 0 ? "today" : `${p.days}d`}</Tag>) },
    { key: "remark", label: "Latest remark", value: (p) => p.remark, render: (p) => <span className="clamp" title={p.remark}>{p.remark ?? "–"}</span> },
  ];
  const kp = (label: string, ev: Parameters<typeof list>[1]) => <Kpi label={label} value={num(list(rows, ev, win).length)} onClick={() => ui.openDrill(label, list(rows, ev, win))} />;
  return (
    <div>
      <SectionTitle title="Current stage" sub="Where every seller is right now (a current snapshot, not date-filtered). Click a stage for the sellers." />
      <div className="kpis">
        {STAGES.map((st) => { const l = rows.filter((s) => s.stage === st); return <Kpi key={st} label={st} help={STAGE_HELP[st]} value={num(l.length)} onClick={() => ui.openDrill(`Stage: ${st}`, l)} />; })}
      </div>

      <SectionTitle title="Onboarding milestones" sub={`Completed by ${grain}, dated by each milestone's own date`} />
      <div className="grid g2">
        <Card title="Milestones over time"><TimeChart kind={grain === "day" ? "line" : "bar"} data={series} series={[{ key: "Interested", label: "Interested" }, { key: "Registered", label: "Registered" }, { key: "Account activated", label: "Account activated" }, { key: "Catalogue live", label: "Catalogue live" }]} /></Card>
        <Card title="Milestone totals" sub="Selected period">
          <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}>
            {kp("Interested", "interested")}{kp("Registered", "registration")}{kp("Account activated", "activation")}{kp("Catalogue uploaded", "upload")}{kp("Catalogue live", "golive")}
          </div>
        </Card>
      </div>
      <div style={{ height: 14 }} />
      <Card title="Onboarding milestone report" sub="Every seller who has shown interest, with the date of each milestone">
        <DataTable cols={[C.id, C.brand, C.interestedDate, C.regDate, C.activationDate, C.uploadDate, C.goLiveDate, C.liveOptions, C.stage]} rows={milestoneRows} rowKey={(s) => s.key} onRowClick={ui.openSeller} pageSize={20} search exportName="myntra-onboarding-milestones" />
      </Card>

      <SectionTitle title="Pending onboarding" sub="Interested sellers who are stuck or incomplete" />
      <Card
        title={<>Sellers needing action <Info text={`Days pending run from the last completed milestone to the latest data date (${fmtDate(meta.dataAsOf)}). Amber: 3+ days, red: 7+ days.`} /></>}
        right={<div className="legend" style={{ margin: 0 }}><span><i style={{ background: "var(--s-warn)" }} />3+ days</span><span><i style={{ background: "var(--s-crit)" }} />7+ days</span></div>}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <button className={`btn sm ${act === null ? "primary" : ""}`} onClick={() => setAct(null)}>All · {pend.length}</button>
          {PENDING_ACTIVITIES.map((a) => <button key={a} className={`btn sm ${act === a ? "primary" : ""}`} onClick={() => setAct(act === a ? null : a)}>{a} · {pend.filter((p) => p.activity === a).length}</button>)}
        </div>
        <DataTable cols={pcols} rows={shown} rowKey={(p) => p.seller.key} onRowClick={(p) => ui.openSeller(p.seller)} pageSize={20} search exportName="myntra-pending-onboarding"
          rowClass={(p) => (p.days != null && p.days >= 7 ? "red" : p.days != null && p.days >= 3 ? "amber" : undefined)} defaultSort={{ key: "days", dir: -1 }} />
      </Card>
    </div>
  );
}
