import { useEffect, useMemo, useState } from "react";
import { Card, Tag } from "../components/ui";
import Progress, { type Pending } from "./Progress";
import { loadDiff } from "../data/store";
import { b64FromString, getRaw, putFile } from "../lib/github";
import { GITHUB } from "../config";
import { ago, bytes, fmtDate, fmtDateTime, val } from "../lib/format";
import type { Diff, Manifest, Meta, VersionEntry } from "../data/types";

export default function Versions({ token, manifest, meta, who, onDone }: { token: string; manifest: Manifest | null; meta: Meta | null; who: string; onDone: () => void }) {
  const versions = manifest?.versions ?? [];
  const [sel, setSel] = useState<string | null>(null);
  const [diff, setDiff] = useState<Diff | null | "loading">("loading");
  const [kind, setKind] = useState<"all" | "changed" | "added" | "removed">("all");
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [job, setJob] = useState<Pending | null>(null);
  const [err, setErr] = useState("");
  const cur = versions.find((v) => v.id === (sel ?? manifest?.activeId)) ?? versions[0];

  useEffect(() => { if (!cur) return; setDiff("loading"); setKind("all"); setQ(""); setConfirm(false); loadDiff(cur.id).then(setDiff); }, [cur?.id]);
  const rows = useMemo(() => {
    if (!diff || diff === "loading") return [];
    const n = q.trim().toLowerCase();
    return diff.rows.filter((r) => (kind === "all" || r.kind === kind) && (!n || `${r.id} ${r.brand}`.toLowerCase().includes(n)));
  }, [diff, kind, q]);

  async function restore(v: VersionEntry) {
    setErr(""); setConfirm(false);
    try {
      const since = Date.now();
      await putFile(GITHUB.restorePath, b64FromString(JSON.stringify({ version: v.id, requestedBy: who, ts: new Date().toISOString() }, null, 2) + "\n"), `restore ${v.id} by ${who}`, token);
      setJob({ since, prevVersion: meta?.versionId ?? null, label: `Restoring ${v.id}` });
    } catch (e) { setErr((e as Error).message); }
  }
  async function download(v: VersionEntry, which: "tracker" | "at" = "tracker") {
    setErr("");
    try {
      const path = which === "at" ? v.atFile! : v.file;
      const blob = await getRaw(path, token);
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${v.id}_${which === "at" ? v.atFilename ?? "at.xlsx" : v.filename}`; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { setErr((e as Error).message); }
  }
  const files = (v: VersionEntry) => {
    const changed = new Set(v.uploaded ?? ["tracker"]);
    const mark = (k: "tracker" | "at") => (v.type === "upload" && changed.has(k) ? " (new)" : "");
    return `${v.filename}${mark("tracker")}${v.atFilename ? ` + ${v.atFilename}${mark("at")}` : ""}`;
  };
  if (!versions.length) return <Card title="Version history"><div className="muted">No versions yet. Publish a refresh to create the first one.</div></Card>;
  const active = manifest?.activeId;
  return (
    <div className="vlist">
      <div>
        <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>Versions are kept for {manifest?.retentionDays ?? 90} days. The current version is always kept.</div>
        {versions.map((v) => (
          <button key={v.id} className={`vitem ${cur?.id === v.id ? "on" : ""}`} onClick={() => setSel(v.id)}>
            <div className="top"><span>{v.type === "restore" ? `↺ ${v.note}` : v.id}</span>{v.id === active && <Tag tone="good">Current</Tag>}</div>
            <div className="muted" style={{ fontSize: 12 }}>{fmtDateTime(v.ts)} · {ago(v.ts)}</div>
            <div style={{ fontSize: 12.5, marginTop: 2 }}>{v.uploader ?? "unknown"} · {files(v)}</div>
            {v.note && v.type === "upload" && <div style={{ fontSize: 12.5, fontStyle: "italic" }}>“{v.note}”</div>}
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
              {v.diff.added > 0 && <Tag tone="good">+{v.diff.added} added</Tag>}{v.diff.changed > 0 && <Tag tone="warn">~{v.diff.changed} changed</Tag>}{v.diff.removed > 0 && <Tag tone="crit">−{v.diff.removed} removed</Tag>}
              {!v.diff.added && !v.diff.changed && !v.diff.removed && <Tag>no changes</Tag>}
            </div>
          </button>
        ))}
      </div>
      <Card>
        {cur && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div><h3 style={{ margin: 0, fontSize: 16 }}>{cur.id}{cur.type === "restore" ? ` · restored from ${cur.restoredFrom}` : ""}</h3>
                <div className="muted" style={{ fontSize: 12 }}>{fmtDateTime(cur.ts)} by {cur.uploader ?? "unknown"} · {cur.rows.toLocaleString("en-IN")} sellers · {bytes(cur.size)}{cur.dateRange ? ` · calls ${fmtDate(cur.dateRange[0])} – ${fmtDate(cur.dateRange[1])}` : ""}</div></div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn sm" onClick={() => download(cur)} disabled={!token}>⬇ Master workbook</button>
                {cur.atFile && <button className="btn sm" onClick={() => download(cur, "at")} disabled={!token}>⬇ AT file</button>}
                {cur.id !== active && !confirm && <button className="btn sm primary" onClick={() => setConfirm(true)} disabled={!token || !!job}>Restore this version</button>}
              </div>
            </div>
            {confirm && <div className="callout" style={{ marginTop: 10 }}>Make <b>{cur.id}</b> the live data again? The current version stays in history, so you can switch back. <div style={{ marginTop: 8, display: "flex", gap: 8 }}><button className="btn sm primary" onClick={() => restore(cur)}>Yes, restore</button><button className="btn sm" onClick={() => setConfirm(false)}>Cancel</button></div></div>}
            {err && <div className="callout bad" style={{ marginTop: 10 }}>{err}</div>}
            {job && <Progress token={token} job={job} onDone={() => { onDone(); }} />}

            <div style={{ borderTop: "1px solid var(--line)", margin: "14px 0 10px" }} />
            {diff === "loading" ? <div className="muted">Loading changes…</div> : !diff ? <div className="muted">No change record for this version.</div> : !diff.vs ? (
              <div className="callout info">First version: {diff.summary.added.toLocaleString("en-IN")} sellers loaded. There is nothing earlier to compare with.</div>
            ) : (
              <>
                <div className="lbl" style={{ marginBottom: 6 }}>Changes compared with {diff.vs}</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {(["all", "changed", "added", "removed"] as const).map((k) => <button key={k} className={`btn sm ${kind === k ? "primary" : ""}`} onClick={() => setKind(k)}>{k === "all" ? `All ${diff.rows.length}` : `${k[0].toUpperCase() + k.slice(1)} ${diff.summary[k]}`}</button>)}
                  <div className="field" style={{ marginLeft: "auto", minWidth: 200 }}><input className="plain" placeholder="Search seller…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                </div>
                {Object.keys(diff.summary.fields).length > 0 && <div className="muted" style={{ fontSize: 12, margin: "8px 0" }}>{diff.summary.cells} cells changed · Most edited: {Object.entries(diff.summary.fields).slice(0, 5).map(([f, n]) => `${f} (${n})`).join(", ")}</div>}
                <div className="tbl-wrap" style={{ maxHeight: 520 }}>
                  <table className="t"><thead><tr><th style={{ cursor: "default", width: 24 }}></th><th style={{ cursor: "default" }}>Seller</th><th style={{ cursor: "default" }}>What changed</th></tr></thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.kind + r.key}>
                          <td>{r.kind === "added" ? <Tag tone="good">+</Tag> : r.kind === "removed" ? <Tag tone="crit">−</Tag> : <Tag tone="warn">~</Tag>}</td>
                          <td><b>{r.brand ?? r.id}</b><div className="mono muted" style={{ fontSize: 11 }}>{r.id}</div></td>
                          <td>{r.kind === "changed" ? r.changes!.map((c, i) => <div key={i} style={{ marginBottom: 3 }}><span className="muted">{c.f}: </span><span className="diff-old">{val(c.o)}</span> → <span className="diff-new">{val(c.n)}</span></div>)
                            : <span className="muted">{r.kind === "added" ? "New seller" : "No longer in the workbook"} · {Object.entries(r.info ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>}</td>
                        </tr>
                      ))}
                      {!rows.length && <tr><td colSpan={3} style={{ textAlign: "center", padding: 20 }} className="muted">No changes match.</td></tr>}
                    </tbody>
                  </table>
                </div>
                {diff.truncated && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Showing the first {diff.rows.length.toLocaleString("en-IN")} changes. The summary counts above are complete.</div>}
              </>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
