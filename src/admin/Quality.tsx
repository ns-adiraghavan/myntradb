import { useState } from "react";
import { Card, Tag } from "../components/ui";
import type { DqIssue } from "../data/types";

export default function Quality({ issues }: { issues: DqIssue[] | null }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!issues) return <Card title="Data quality"><div className="muted">No data-quality report available yet.</div></Card>;
  return (
    <Card title="Data quality" sub="Checks run on every upload. These do not block publishing; they flag things worth asking the calling team about.">
      {!issues.length && <div className="callout good">No issues found.</div>}
      {issues.map((i) => (
        <div key={i.code} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}><Tag tone={i.severity === "warn" ? "warn" : "blue"}>{i.count}</Tag><b>{i.title}</b>
            {i.rows.length > 0 && <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setOpen(open === i.code ? null : i.code)}>{open === i.code ? "Hide" : "Show"} rows</button>}</div>
          <div className="muted" style={{ fontSize: 12.5, margin: "4px 0 0" }}>{i.detail}</div>
          {open === i.code && <div className="tbl-wrap" style={{ maxHeight: 280, marginTop: 8 }}><table className="t"><tbody>{i.rows.slice(0, 200).map((r) => <tr key={r.key + r.detail}><td className="mono">{r.id}</td><td>{r.brand ?? "–"}</td><td>{r.detail}</td></tr>)}</tbody></table></div>}
        </div>))}
    </Card>
  );
}
