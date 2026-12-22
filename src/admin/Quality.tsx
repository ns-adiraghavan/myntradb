import { useMemo, useState } from "react";
import { Card, Tag } from "../components/ui";
import { reconcileLive } from "../data/reconcile";
import { num } from "../lib/format";
import type { DqIssue, Meta, Seller } from "../data/types";

function Reconciliation({ rows, meta, issues, onShow }: { rows: Seller[]; meta: Meta | null; issues: DqIssue[]; onShow: (code: string) => void }) {
  const r = useMemo(() => reconcileLive(rows, meta, issues), [rows, meta, issues]);
  return (
    <Card title="File reconciliation" sub="Compares the AT status file with the Seller Pool Master, matched by Seller ID. Shows the live data and updates with every upload.">
      {!r ? <div className="callout">The live data has no AT status file, so there is nothing to compare. Upload it under Refresh data.</div> : <>
        {r.ok
          ? <div className="callout good"><b>The two files reconcile.</b> No differences found.</div>
          : <div className="callout"><b>The two files do not fully reconcile.</b> The dashboard counts a seller as attempted when it has calls in the Master.</div>}
        <p style={{ margin: "12px 0", fontSize: 13 }}><b>{num(r.pool)}</b> sellers = <b>{num(r.attempted)}</b> attempted + <b>{num(r.notAttempted)}</b> not attempted</p>
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th style={{ cursor: "default" }}>Check</th><th className="r" style={{ cursor: "default" }}>Sellers checked</th><th className="r" style={{ cursor: "default" }}>Differences</th><th style={{ cursor: "default" }} /></tr></thead>
          <tbody>{r.checks.map((c) => (
            <tr key={c.label}><td>{c.label}</td><td className="r num">{num(c.checked)}</td><td className="r"><Tag tone={c.differ ? "warn" : "good"}>{num(c.differ)}</Tag></td>
              <td>{c.differ > 0 && c.code && <button className="btn sm" onClick={() => onShow(c.code)}>Show sellers</button>}</td></tr>))}</tbody>
        </table></div>
        <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>Files: {meta?.atSourceFile ?? "AT status file"} · {meta?.sourceFile ?? "Seller Pool Master"} ({meta?.versionId})</p>
      </>}
    </Card>
  );
}

export default function Quality({ issues, rows, meta }: { issues: DqIssue[] | null; rows: Seller[]; meta: Meta | null }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!issues) return <Card title="Data quality"><div className="muted">No data-quality report available yet.</div></Card>;
  const show = (code: string) => { setOpen(code); setTimeout(() => document.getElementById(`dq-${code}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); };
  return (
    <>
      <Reconciliation rows={rows} meta={meta} issues={issues} onShow={show} />
      <Card title="Data quality" sub="Checks run on every upload. These do not block publishing; they flag things worth asking the calling team about.">
        {!issues.length && <div className="callout good">No issues found.</div>}
        {issues.map((i) => (
          <div key={i.code} id={`dq-${i.code}`} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}><Tag tone={i.severity === "warn" ? "warn" : "blue"}>{i.count}</Tag><b>{i.title}</b>
              {i.rows.length > 0 && <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setOpen(open === i.code ? null : i.code)}>{open === i.code ? "Hide" : "Show"} rows</button>}</div>
            <div className="muted" style={{ fontSize: 12.5, margin: "4px 0 0" }}>{i.detail}</div>
            {open === i.code && <div className="tbl-wrap" style={{ maxHeight: 280, marginTop: 8 }}><table className="t"><tbody>{i.rows.map((r, n) => <tr key={n}><td className="mono">{r.id}</td><td>{r.brand ?? "–"}</td><td>{r.detail}</td></tr>)}</tbody></table></div>}
            {open === i.code && i.count > i.rows.length && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Showing the first {num(i.rows.length)} of {num(i.count)}.</div>}
          </div>))}
      </Card>
    </>
  );
}
