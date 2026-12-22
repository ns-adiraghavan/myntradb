import { Fragment, useMemo, useState } from "react";
import { Card, SectionTitle } from "../components/ui";
import { Kpi } from "../components/KpiTile";
import { HBars } from "../components/Charts";
import DataTable from "../components/DataTable";
import { useUi } from "../components/UiContext";
import { NI_PENDING, atBreakdown, buAtBreakdown, dispositionTally, isAttempted, kpis, list, niReasonTally, poolGroupsOf, tally } from "../data/metrics";
import { fmtDate, num, pct } from "../lib/format";
import { sellerColumns, type TabProps } from "./columns";
import type { Seller } from "../data/types";

// Known values are listed so a category with no sellers yet still shows as 0 and fills in once it is populated.
const CONNECTIVITY = ["Connected", "Not Connected", "RNR (No Response)", "Not Reachable / Switched Off"];

/** Lead-group buckets of the seller pool: unique Seller IDs, attempted (called at least once), not attempted. */
function PoolCoverage({ rows, open }: { rows: Seller[]; open: (title: string, sellers: Seller[], sub?: string) => void }) {
  const groups = poolGroupsOf(rows);
  const tot = groups.reduce((a, g) => ({ pool: a.pool + g.pool, called: a.called + g.called }), { pool: 0, called: 0 });
  const inGroup = (g: string | null) => (g == null ? rows : rows.filter((s) => (s.group ?? "Not in pool") === g));
  const row = (name: string, g: string | null, pool: number, called: number) => (
    <>
      <td>{name}</td><td className="r">{num(pool)}</td>
      <td className="r"><button className="link" onClick={() => open(`Attempted · ${name}`, inGroup(g).filter(isAttempted))}>{num(called)}</button></td>
      <td className="r"><button className="link" onClick={() => open(`Not attempted · ${name}`, inGroup(g).filter((s) => !isAttempted(s)))}>{num(pool - called)}</button></td>
      <td className="cov">
        <span className="cov-track"><span className="cov-fill" style={{ width: `${pool ? (called / pool) * 100 : 0}%` }} /></span>
        <span className="cov-val">{pct(pool ? called / pool : 0)}</span>
      </td>
    </>
  );
  return (
    <div className="tbl-wrap" style={{ maxHeight: "none" }}>
      <table className="t">
        <thead><tr><th>Lead group</th><th className="r">Pool (unique IDs)</th><th className="r">Attempted</th><th className="r">Not attempted</th><th>Coverage</th></tr></thead>
        <tbody>{groups.map((g) => <tr key={g.group}>{row(g.group, g.group, g.pool, g.called)}</tr>)}</tbody>
        <tfoot><tr>{row("Total", null, tot.pool, tot.called)}</tr></tfoot>
      </table>
    </div>
  );
}

/** BU -> AT category, attempted / not attempted (mapping: src/lib/bu_at.json). */
function BuAtTable({ rows, open }: { rows: Seller[]; open: (title: string, sellers: Seller[], sub?: string) => void }) {
  const data = useMemo(() => buAtBreakdown(rows), [rows]);
  if (!data.length) return <div className="muted">No targeted AT details in the AT file.</div>;
  const link = (n: number, title: string, l: Seller[], ats?: string) => <button className="link" onClick={() => open(title, l, [`${num(n)} seller-AT entries, ${num(l.length)} unique`, ats].filter(Boolean).join(" · "))}>{num(n)}</button>;
  return (
    <>
      <div className="tbl-wrap" style={{ maxHeight: 620 }}>
        <table className="t">
          <thead><tr><th>BU / AT category</th><th className="r">Attempted</th><th className="r">Not attempted</th><th className="r">Unique attempted</th><th className="r">Unique not attempted</th><th className="r">AT count · attempted</th><th className="r">AT count · not attempted</th></tr></thead>
          <tbody>{data.map((b) => {
            const only = b.cats.length === 1 && b.cats[0].name === b.bu; // Jewellery, Footwear: no sub-categories
            const t = b.cats.reduce((a, c) => ({ e: a.e + c.attemptedEntries, f: a.f + c.notAttemptedEntries, x: a.x + c.attemptedCount, y: a.y + c.notAttemptedCount }), { e: 0, f: 0, x: 0, y: 0 });
            return (
              <Fragment key={b.bu}>
                <tr style={{ background: "var(--bg)", fontWeight: 600 }} title={only ? b.cats[0].ats.join(", ") : undefined}>
                  <td>{b.bu}</td><td className="r">{link(t.e, `${b.bu} · attempted`, b.attempted)}</td><td className="r">{link(t.f, `${b.bu} · not attempted`, b.notAttempted)}</td>
                  <td className="r num">{num(b.attempted.length)}</td><td className="r num">{num(b.notAttempted.length)}</td><td className="r num">{num(t.x)}</td><td className="r num">{num(t.y)}</td>
                </tr>
                {!only && b.cats.map((c) => (
                  <tr key={c.name} title={c.ats.join(", ")}>
                    <td style={{ paddingLeft: 26 }}>{c.name}</td>
                    <td className="r">{link(c.attemptedEntries, `${b.bu} - ${c.name} · attempted`, c.attempted, c.ats.join(", "))}</td>
                    <td className="r">{link(c.notAttemptedEntries, `${b.bu} - ${c.name} · not attempted`, c.notAttempted, c.ats.join(", "))}</td>
                    <td className="r num">{num(c.attempted.length)}</td><td className="r num">{num(c.notAttempted.length)}</td><td className="r num">{num(c.attemptedCount)}</td><td className="r num">{num(c.notAttemptedCount)}</td>
                  </tr>))}
              </Fragment>);
          })}</tbody>
        </table>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Attempted / Not attempted sellers are counted as in the client deck: once for every AT the seller has in the category. The Unique columns count each seller once per row, and a click lists those sellers. AT names overlap (e.g. Dresses / Women Dresses), so AT counts can include the same listings twice. Hover a row to see its ATs.</div>
    </>
  );
}

/** Targeted ATs (AT file) by attempted / not attempted sellers. */
function AtTable({ rows, open }: { rows: Seller[]; open: (title: string, sellers: Seller[], sub?: string) => void }) {
  const [all, setAll] = useState(false);
  const data = useMemo(() => atBreakdown(rows), [rows]);
  if (!data.length) return <div className="muted">No targeted AT details in the AT file.</div>;
  const shown = all ? data : data.slice(0, 15);
  const sellersWith = (at: string, attempted: boolean) => rows.filter((s) => (s.ats?.[at] ?? 0) > 0 && isAttempted(s) === attempted);
  return (
    <>
      <div className="tbl-wrap" style={{ maxHeight: all ? 560 : "none" }}>
        <table className="t">
          <thead><tr><th>AT (article type)</th><th className="r">Attempted sellers</th><th className="r">Not attempted sellers</th><th className="r">AT count · attempted</th><th className="r">AT count · not attempted</th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.at}>
              <td>{r.at}</td>
              <td className="r"><button className="link" onClick={() => open(`${r.at} · attempted`, sellersWith(r.at, true))}>{num(r.attemptedSellers)}</button></td>
              <td className="r"><button className="link" onClick={() => open(`${r.at} · not attempted`, sellersWith(r.at, false))}>{num(r.notAttemptedSellers)}</button></td>
              <td className="r num">{num(r.attemptedCount)}</td><td className="r num">{num(r.notAttemptedCount)}</td>
            </tr>))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 12 }}>AT names overlap (e.g. Kurtis / Women Kurtis), so a seller's listings can be counted under more than one AT; do not add AT counts across rows.</span>
        {data.length > 15 && <button className="btn sm" onClick={() => setAll(!all)}>{all ? "Show top 15" : `Show all ${data.length} ATs`}</button>}
      </div>
    </>
  );
}

export default function Outreach({ rows: all, win, meta }: TabProps) {
  const ui = useUi();
  const rows = useMemo(() => all.filter(isAttempted), [all]);
  const k = useMemo(() => kpis(rows, win), [rows, win]);
  const called = useMemo(() => list(rows, "contacted", win), [rows, win]);
  const niRows = useMemo(() => called.filter((s) => s.disposition === "Not Interested"), [called]);
  const C = sellerColumns(ui);
  const by = (title: string, pick: (s: Seller) => string | undefined) => (n: string) => ui.openDrill(`${title}: ${n}`, called.filter((s) => pick(s) === n));
  const hasPool = all.some((s) => s.group || s.attempted === false);
  return (
    <div>
      <div className="kpis">
        <Kpi label="Calling attempts" value={num(k.attempts)} sub={k.contacted ? `${(k.attempts / k.contacted).toFixed(2)} per seller` : ""} />
        <Kpi label="Connected" value={num(k.connected)} sub={k.contacted ? `${pct(k.connected / k.contacted)} of contacted` : ""} onClick={() => ui.openDrill("Connected sellers", list(rows, "connected", win))} />
        <Kpi label="RNR" value={num(k.rnr)} onClick={() => ui.openDrill("RNR", list(rows, "rnr", win))} />
        <Kpi label="Not reachable / off" value={num(k.notReachable)} onClick={() => ui.openDrill("Not reachable / switched off", list(rows, "notReachable", win))} />
        <Kpi label="Callbacks required" value={num(k.callbacks)} onClick={() => ui.openDrill("Callbacks required", list(rows, "callback", win))} />
      </div>

      {hasPool && (
        <>
          <SectionTitle title="Attempted vs not attempted" sub={`Seller pool from the ${meta.poolSource === "at" ? "AT status file" : meta.sheets?.pool ?? "pool sheet"}. Attempted = at least one call on the tracker. Filters apply; dates do not.`} />
          <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
            <Card title="By lead group"><PoolCoverage rows={all} open={ui.openDrill} /></Card>
            <Card title="By BU-AT category" sub="Targeted ATs grouped by BU, as in the client deck"><BuAtTable rows={all} open={ui.openDrill} /></Card>
            <Card title="By targeted AT" sub="Sellers with each AT in the AT file"><AtTable rows={all} open={ui.openDrill} /></Card>
          </div>
        </>
      )}

      <SectionTitle title="Call outcomes" sub={`Among ${num(called.length)} sellers called in the selected period`} />
      <div className="grid g3">
        <Card title="Connectivity status" sub="Latest call"><HBars data={tally(called, (s) => s.connectivity, CONNECTIVITY).filter((t) => t.value > 0 || t.name === "Connected")} total={called.length} onPick={by("Connectivity", (s) => s.connectivity)} /></Card>
        <Card title="Call disposition" sub={meta.sortCutoff ? `Sort tab to ${fmtDate(meta.sortCutoff)}, newer calls from the tracker` : undefined}><HBars data={dispositionTally(called)} total={called.length} onPick={(n) => ui.openDrill(`Disposition: ${n}`, called.filter((s) => (s.disposition ?? "Not logged") === n))} /></Card>
        <Card title="Not-interested reasons" sub={`${num(niRows.length)} sellers`}><HBars data={niReasonTally(niRows)} total={niRows.length} onPick={(n) => ui.openDrill(`Not interested: ${n}`, niRows.filter((s) => (s.niReason ?? NI_PENDING) === n))} /></Card>
        <Card title="Existing on Myntra"><HBars data={tally(called, (s) => s.existing, ["Yes", "No", "Yet to identify"], undefined, true)} onPick={by("Existing on Myntra", (s) => s.existing)} /></Card>
      </div>

      <SectionTitle title="Seller calling details" sub="Search any seller or brand; click a row for its full journey" />
      <Card>
        <DataTable cols={[C.id, C.brand, C.group, C.callDate, C.attempts, C.connectivity, C.disposition, C.niReason, C.agentRemark]} rows={called} rowKey={(s) => s.key} onRowClick={ui.openSeller} pageSize={25} search exportName="myntra-seller-calling-details" />
      </Card>
    </div>
  );
}
