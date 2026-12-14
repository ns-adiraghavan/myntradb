import { useMemo } from "react";
import { Card, SectionTitle, Tag } from "../components/ui";
import { Kpi } from "../components/KpiTile";
import { TimeChart } from "../components/Charts";
import DataTable, { type Col } from "../components/DataTable";
import InterestFunnel from "../components/InterestFunnel";
import { useUi } from "../components/UiContext";
import { interestedBlock, interestFunnel, meetingScheduled, report, scpSubmitted } from "../data/metrics";
import type { Seller } from "../data/types";
import { num } from "../lib/format";
import { sellerColumns, type TabProps } from "./columns";

export default function Interested({ rows, win, grain }: TabProps) {
  const ui = useUi();
  const B = useMemo(() => interestedBlock(rows, win), [rows, win]);
  const F = useMemo(() => interestFunnel(rows, win), [rows, win]);
  const C = sellerColumns(ui);
  const hasStages = !!F.children[0]?.children.find((c) => c.label === "SCP Submitted")?.children.some((c) => c.sellers.length > 0);
  const series = useMemo(() => report(rows, grain, win).map((r) => ({ label: r.label, "Became interested": r.interested, "Meetings scheduled": r.meetings, "Registrations": r.registrations })), [rows, grain, win]);
  const remark = (s: Seller) => s.calRemark ?? s.remarks ?? s.agentRemark;
  // Post-meeting tracker columns are shown only once the team has started filling them in.
  const hasPhase2 = B.sellers.some((s) => s.phase2), hasFinal = B.sellers.some((s) => s.finalStatus), hasCalStatus = B.sellers.some((s) => s.calStatus);
  const cols: Col<Seller>[] = [C.id, C.brand, C.meetingDate, C.meetingTime, C.meetLink, C.calConnectivity, ...(hasCalStatus ? [C.calStatus] : []), C.regDate, C.scp,
    ...(hasPhase2 ? [C.phase2] : []), ...(hasFinal ? [C.finalStatus] : []),
    { key: "remarkAll", label: "Remarks", value: remark, render: (s) => <span className="clamp" title={remark(s)}>{remark(s) ?? "–"}</span> },
    { key: "follow", label: "Follow-up", value: (s) => (!meetingScheduled(s) ? "Meeting pending" : !scpSubmitted(s) ? "SCP pending" : "On track"),
      render: (s) => !meetingScheduled(s) ? <Tag tone="warn">Meeting pending</Tag> : !scpSubmitted(s) ? <Tag tone="warn">SCP pending</Tag> : <Tag tone="good">On track</Tag> },
  ];
  return (
    <div>
      <div className="kpis">
        <Kpi label="Total interested sellers" value={num(B.total)} onClick={() => ui.openDrill("Interested sellers", B.sellers)} />
        <Kpi label="Meetings scheduled" value={num(B.meetings.length)} onClick={() => ui.openDrill("Meetings scheduled", B.meetings)} />
        <Kpi label="Pending meetings" value={num(B.pendingMeetings.length)} sub="Interested, no meeting yet" onClick={() => ui.openDrill("Pending meetings", B.pendingMeetings)} />
        <Kpi label="Registration completed" value={num(B.registered.length)} onClick={() => ui.openDrill("Registration completed", B.registered)} />
        <Kpi label="SCP submission done" value={num(B.scpDone.length)} onClick={() => ui.openDrill("SCP submission done", B.scpDone)} />
        <Kpi label="SCP submission pending" value={num(B.scpPending.length)} onClick={() => ui.openDrill("SCP submission pending", B.scpPending)} />
      </div>
      <SectionTitle title="Interest funnel" sub={`What happened to each interested seller · % of the block before it · click a block for its sellers${hasStages ? " · click SCP Submitted for the final phase status" : ""}`} />
      <Card><InterestFunnel root={F} /></Card>
      <SectionTitle title="What happens after interest" sub={`By ${grain}`} />
      <Card><TimeChart kind={grain === "day" ? "line" : "bar"} data={series} series={[{ key: "Became interested", label: "Became interested" }, { key: "Meetings scheduled", label: "Meetings scheduled" }, { key: "Registrations", label: "Registrations" }]} /></Card>
      <SectionTitle title="Interested seller details" sub="Sellers with a pending meeting or SCP submission are tagged for follow-up" />
      <Card><DataTable cols={cols} rows={B.sellers} rowKey={(s) => s.key} onRowClick={ui.openSeller} pageSize={25} search exportName="myntra-interested-sellers" rowClass={(s) => (!meetingScheduled(s) ? "amber" : undefined)} /></Card>
    </div>
  );
}
