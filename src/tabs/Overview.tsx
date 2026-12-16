import { useMemo, useState } from "react";
import { Card, SectionTitle } from "../components/ui";
import { Kpi } from "../components/KpiTile";
import { Funnel, HBars, TimeChart } from "../components/Charts";
import { useUi } from "../components/UiContext";
import { EVENTS, funnel, kpis, list, report, stageCounts, tally, type EventKey } from "../data/metrics";
import { num, pct } from "../lib/format";
import type { TabProps } from "./columns";

export const DEFINITIONS: [string, string][] = [
  ["Seller record", "One Netscribes Seller ID. Each tracker row is a call; the seller shows its latest call (latest Date of calling, top-most row on the same date), as on the workbook's Sort tab. An ID logged with more than one brand name is still one seller (latest brand shown) and is flagged for the team."],
  ["Dating", "Each metric uses its own activity date: calls by Date of calling, registrations by Registration Date, go-live by Catalogue Go-Live Date, and so on. Weeks run Monday to Sunday."],
  ["Interested", "A seller with an Interested Date, or whose LATEST call is Interested for Onboarding, Onboarding Process WIP or Seller Registration Submitted. A seller interested on an earlier call but not on the latest one is not counted (listed under Data quality). Where the logged call disposition disagrees with a later Interested Date, the dated milestone wins. Date-wise views use the Interested Date, or the call date when it is blank."],
  ["Interested (SAM service)", "Shown as its own disposition and not counted as onboarding interest."],
  ["Connected / RNR / Not reachable", "From the Connectivity Status logged on the call."],
  ["Callbacks, Not interested", "Call outcomes after the interested rule above is applied (so a seller who later became interested is not also counted as a callback)."],
  ["Calling attempts", "The Attempted column; a called seller with no value is counted as 1 attempt."],
  ["Current stage", "As logged in the tracker. Where blank it is derived: no stage + interested = Onboarding WIP; no stage + open outcome (callback, RNR, unreachable, dropped call) = Outreach WIP. Stage counts are a current snapshot and are not date-filtered."],
  ["Pending onboarding", "Interested sellers who are not live, with the first missing step: registration, account activation, catalogue upload or go-live. Days pending run from the last completed milestone to the latest data date."],
];

// Equal-sized tiles. Catalogue-level tiles (activation onwards) are drawn only once at least one seller has reached that step.
const SLOTS = ["contacted", "connected", "notInterested", "callback", "registration", "activation", "upload", "liveOptions", "golive"] as const;
const LATE = new Set<string>(["activation", "upload", "liveOptions", "golive"]);
const LATE_STAGES = new Set(["Cataloguing", "Inventory Upload", "Catalogue Go-Live"]);
const DISPOSITIONS = ["RNR (No Response)", "Not Reachable / Switched Off", "Not Interested", "Picked & Disconnected", "Call Back Requested", "Interested for Onboarding", "Onboarding Process WIP", "Seller Registration Submitted"];
// Activity-chart lines: the first three always show; later milestones join the chart as soon as they have data in the selected period.
const LINES: { key: "contacted" | "connected" | "interested" | "registrations" | "activations" | "uploads" | "goLive"; label: string; always?: boolean }[] = [
  { key: "contacted", label: "Contacted", always: true }, { key: "connected", label: "Connected", always: true }, { key: "interested", label: "Interested", always: true },
  { key: "registrations", label: "Registered" }, { key: "activations", label: "Account activated" }, { key: "uploads", label: "Catalogue uploaded" }, { key: "goLive", label: "Catalogue live" },
];

export default function Overview({ rows, win, grain }: TabProps) {
  const ui = useUi();
  const k = useMemo(() => kpis(rows, win), [rows, win]);
  const drill = (ev: EventKey, title?: string) => ui.openDrill(title ?? EVENTS[ev].label, list(rows, ev, win));
  const called = useMemo(() => list(rows, "contacted", win), [rows, win]);
  const rep = useMemo(() => report(rows, grain, win), [rows, grain, win]);
  const lines = useMemo(() => LINES.filter((l) => l.always || rep.some((r) => r[l.key] > 0)), [rep]);
  const series = useMemo(() => rep.map((r) => ({ label: r.label, ...Object.fromEntries(lines.map((l) => [l.label, r[l.key]])) })), [rep, lines]);
  const stages = useMemo(() => stageCounts(rows).filter((s) => s.value > 0 || !LATE_STAGES.has(s.name)), [rows]);
  const fun = useMemo(() => funnel(rows, win).filter((f, i) => i < 3 || f.value > 0), [rows, win]);
  const sub = (a: number, b: number, of: string) => (b ? `${pct(a / b)} of ${of}` : "");
  const niRows = called.filter((s) => s.disposition === "Not Interested");
  const [focus, setFocus] = useState<EventKey>("interested");
  const T: { ev: EventKey; label: string; hero: string; value: number; sub: string }[] = [
    { ev: "contacted", label: "Sellers contacted", hero: "sellers contacted at least once", value: k.contacted, sub: `${num(k.attempts)} calling attempts` },
    { ev: "connected", label: "Connected sellers", hero: "sellers successfully connected", value: k.connected, sub: sub(k.connected, k.contacted, "contacted") },
    { ev: "interested", label: "Interested sellers", hero: "sellers are interested in selling on Myntra", value: k.interested, sub: sub(k.interested, k.connected, "connected") },
    { ev: "notInterested", label: "Not interested", hero: "sellers declined onboarding", value: k.notInterested, sub: sub(k.notInterested, k.connected, "connected") },
    { ev: "callback", label: "Callbacks required", hero: "sellers asked for a callback", value: k.callbacks, sub: sub(k.callbacks, k.connected, "connected") },
    { ev: "registration", label: "Registration completed", hero: "sellers completed registration", value: k.registration, sub: sub(k.registration, k.interested, "interested") },
    { ev: "activation", label: "Account activated", hero: "seller accounts activated", value: k.activation, sub: sub(k.activation, k.registration, "registered") },
    { ev: "upload", label: "Catalogue uploaded", hero: "catalogues uploaded", value: k.upload, sub: sub(k.upload, k.activation, "activated") },
    { ev: "golive", label: "Catalogue live", hero: "catalogues live on Myntra", value: k.golive, sub: sub(k.golive, k.upload, "uploaded") },
  ];
  const cur = T.find((t) => t.ev === focus)!;
  const lateValue: Record<string, number> = { activation: k.activation, upload: k.upload, liveOptions: k.liveOptions, golive: k.golive };
  const tiles = SLOTS.filter((sl) => !LATE.has(sl) || lateValue[sl] > 0);
  const heroRows = Math.max(2, Math.ceil(tiles.length / 4));
  const pick = (ev: EventKey) => { setFocus(ev); drill(ev); };
  return (
    <div>
      <div className="bento">
        <button className="hero" style={{ ["--hr" as string]: heroRows }} onClick={() => drill(cur.ev)} title="Click to see these sellers">
          <div>
            <div className="l">{cur.label}</div><div className="v">{num(cur.value)}</div><div className="s">{cur.hero}</div>
          </div>
          <div className="t">
            {cur.ev === "interested" ? `${num(k.connected)} connected of ${num(k.contacted)} contacted · ${cur.sub}` : cur.sub}
            {cur.ev !== "interested" && <span role="button" tabIndex={0} className="hero-reset" onClick={(e) => { e.stopPropagation(); setFocus("interested"); }} onKeyDown={(e) => e.key === "Enter" && setFocus("interested")}>↺ Back to Interested</span>}
          </div>
        </button>
        {tiles.map((sl, i) => {
          if (sl === "liveOptions") return <Kpi key={sl} slot={`c-${sl}`} label="Total live options" value={num(k.liveOptions)} sub="Across all live catalogues" />;
          // the selected metric moves to the big tile; Interested takes its place
          const t = T.find((x) => x.ev === (sl === focus ? "interested" : sl))!;
          return <Kpi key={sl} slot={`c-${sl}`} label={t.label} value={num(t.value)} sub={t.sub} onClick={() => pick(t.ev)} />;
        })}
      </div>

      <SectionTitle title="Progress at a glance" sub="Click any bar or number to see the sellers behind it" />
      <div className="grid g2">
        <Card title="Seller journey" sub="How many sellers reached each step">
          <Funnel stages={fun} onPick={(i) => drill(fun[i].key, fun[i].name)} />
        </Card>
        <Card title={`Activity by ${grain}`} sub="Calls, connections and new interest over time">
          <TimeChart kind={grain === "day" ? "line" : "bar"} data={series} series={lines.map((l) => ({ key: l.label, label: l.label }))} />
        </Card>
      </div>

      <SectionTitle title="Call outcomes" sub="Among sellers called in the selected period" />
      <div className="grid g3">
        <Card title="Call disposition" sub="Final outcome of the call">
          <HBars data={tally(called, (s) => s.disposition, DISPOSITIONS, undefined, true)} total={called.length} onPick={(n) => ui.openDrill(`Disposition: ${n}`, called.filter((s) => s.disposition === n))} />
        </Card>
        <Card title="Not-interested reasons" sub={`${num(niRows.length)} sellers declined`}>
          <HBars data={tally(niRows, (s) => s.niReason, undefined, "Reason not logged")} onPick={(n) => ui.openDrill(`Not interested: ${n}`, niRows.filter((s) => (s.niReason ?? "Reason not logged") === n))} />
        </Card>
        <Card title="Existing on Myntra" sub="Whether the seller is already registered">
          <HBars data={tally(called, (s) => s.existing, ["Yes", "No", "Yet to identify"], undefined, true)} onPick={(n) => ui.openDrill(`Existing on Myntra: ${n}`, called.filter((s) => s.existing === n))} />
        </Card>
      </div>

      <SectionTitle title="Where sellers are right now" sub="Current stage snapshot - not date-filtered" />
      <Card>
        <HBars data={stages} onPick={(n) => ui.openDrill(`Stage: ${n}`, rows.filter((s) => s.stage === n))} />
      </Card>

      <details className="card" style={{ marginTop: 18 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>How these numbers are defined</summary>
        <dl style={{ margin: "12px 0 0", display: "grid", gridTemplateColumns: "minmax(150px, 220px) 1fr", gap: "8px 18px", fontSize: 13 }}>
          {DEFINITIONS.map(([a, b]) => <div key={a} style={{ display: "contents" }}><dt style={{ fontWeight: 600 }}>{a}</dt><dd style={{ margin: 0, color: "var(--ink-2)" }}>{b}</dd></div>)}
        </dl>
      </details>
    </div>
  );
}
