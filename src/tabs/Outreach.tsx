import { useMemo } from "react";
import { Card, SectionTitle } from "../components/ui";
import { Kpi } from "../components/KpiTile";
import { HBars } from "../components/Charts";
import DataTable from "../components/DataTable";
import { useUi } from "../components/UiContext";
import { kpis, list, tally } from "../data/metrics";
import { num, pct } from "../lib/format";
import { sellerColumns, type TabProps } from "./columns";

// Known values are listed so a category with no sellers yet still shows as 0 and fills in once it is populated.
const CONNECTIVITY = ["Connected", "RNR (No Response)", "Not Reachable / Switched Off"];
const DISPOSITIONS = ["Interested for Onboarding", "Call Back Requested", "Not Interested", "RNR (No Response)", "Not Reachable / Switched Off", "Picked & Disconnected"];

export default function Outreach({ rows, win }: TabProps) {
  const ui = useUi();
  const k = useMemo(() => kpis(rows, win), [rows, win]);
  const called = useMemo(() => list(rows, "contacted", win), [rows, win]);
  const C = sellerColumns(ui);
  const by = (title: string, pick: (s: (typeof rows)[number]) => string | undefined) => (n: string) => ui.openDrill(`${title}: ${n}`, called.filter((s) => pick(s) === n));
  return (
    <div>
      <div className="kpis">
        <Kpi label="Calling attempts" value={num(k.attempts)} sub={k.contacted ? `${(k.attempts / k.contacted).toFixed(2)} per seller` : ""} />
        <Kpi label="Connected" value={num(k.connected)} sub={k.contacted ? `${pct(k.connected / k.contacted)} of contacted` : ""} onClick={() => ui.openDrill("Connected sellers", list(rows, "connected", win))} />
        <Kpi label="RNR" value={num(k.rnr)} onClick={() => ui.openDrill("RNR", list(rows, "rnr", win))} />
        <Kpi label="Not reachable / off" value={num(k.notReachable)} onClick={() => ui.openDrill("Not reachable / switched off", list(rows, "notReachable", win))} />
        <Kpi label="Callbacks required" value={num(k.callbacks)} onClick={() => ui.openDrill("Callbacks required", list(rows, "callback", win))} />
      </div>

      <SectionTitle title="Call outcomes" sub={`Among ${num(called.length)} sellers called in the selected period`} />
      <div className="grid g3">
        <Card title="Connectivity status"><HBars data={tally(called, (s) => s.connectivity, CONNECTIVITY, undefined, true)} total={called.length} onPick={by("Connectivity", (s) => s.connectivity)} /></Card>
        <Card title="Call disposition"><HBars data={tally(called, (s) => s.disposition, DISPOSITIONS, undefined, true)} total={called.length} onPick={by("Disposition", (s) => s.disposition)} /></Card>
        <Card title="Not-interested reasons"><HBars data={tally(called.filter((s) => s.disposition === "Not Interested"), (s) => s.niReason, undefined, "Reason not logged")} onPick={(n) => ui.openDrill(`Not interested: ${n}`, called.filter((s) => s.disposition === "Not Interested" && (s.niReason ?? "Reason not logged") === n))} /></Card>
        <Card title="Existing on Myntra"><HBars data={tally(called, (s) => s.existing, ["Yes", "No", "Yet to identify"], undefined, true)} onPick={by("Existing on Myntra", (s) => s.existing)} /></Card>
      </div>

      <SectionTitle title="Seller calling details" sub="Search any seller or brand; click a row for its full journey" />
      <Card>
        <DataTable cols={[C.id, C.brand, C.sellerName, C.callDate, C.attempts, C.connectivity, C.disposition, C.niReason, C.agentRemark]} rows={called} rowKey={(s) => s.key} onRowClick={ui.openSeller} pageSize={25} search exportName="myntra-seller-calling-details" />
      </Card>
    </div>
  );
}
