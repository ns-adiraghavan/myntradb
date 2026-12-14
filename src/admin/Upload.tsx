import { useRef, useState } from "react";
import { Card, Tag } from "../components/ui";
import Progress, { type Pending } from "./Progress";
import { checkWorkbook, type Check } from "../lib/excel";
import { b64FromFile, b64FromString, putFile } from "../lib/github";
import { GITHUB } from "../config";
import { fmtDate, num } from "../lib/format";
import type { Meta } from "../data/types";

export default function Upload({ token, meta, who, onDone }: { token: string; meta: Meta | null; who: string; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [job, setJob] = useState<Pending | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Versions built before the one-record-per-seller rule have no `sellers` count; there every tracker row was a seller.
  const liveSellers = meta ? meta.counts.sellers ?? meta.counts.trackerRows : undefined;

  async function pick(f: File | undefined) {
    if (!f) return;
    setFile(f); setCheck(null); setErr(""); setJob(null);
    setCheck(await checkWorkbook(f, liveSellers));
  }
  async function publish() {
    if (!file || !check || check.errors.length) return;
    setBusy(true); setErr("");
    try {
      const since = Date.now();
      // meta first, workbook last: only the workbook path triggers the pipeline
      await putFile(GITHUB.metaPath, b64FromString(JSON.stringify({ uploader: who, filename: file.name, note: note.trim(), ts: new Date().toISOString() }, null, 2) + "\n"), `upload meta: ${file.name}`, token);
      await putFile(GITHUB.excelPath, await b64FromFile(file), `upload: ${file.name} by ${who}`, token);
      setJob({ since, prevVersion: meta?.versionId ?? null, label: `Refreshing from ${file.name}` });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const s = check?.summary;
  return (
    <div>
      <Card title="Refresh data" sub="Upload the latest weekly workbook. It replaces the live dataset (the file is cumulative); every earlier version stays available in Version history for 90 days.">
        <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}>
          <input ref={input} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => pick(e.target.files?.[0])} />
          {file ? <div><b>{file.name}</b> <span className="muted">· {(file.size / 1048576).toFixed(2)} MB</span></div> : <div>Drop the Excel workbook here</div>}
          <button className="btn" style={{ marginTop: 10 }} onClick={() => input.current?.click()}>{file ? "Choose a different file" : "Choose file"}</button>
        </div>
        {!token && <div className="callout" style={{ marginTop: 12 }}>Paste a GitHub token above before publishing.</div>}
        {check && check.errors.length > 0 && <div className="callout bad" style={{ marginTop: 12 }}><b>This file can't be published:</b><ul style={{ margin: "6px 0 0 18px", padding: 0 }}>{check.errors.map((e) => <li key={e}>{e}</li>)}</ul><div style={{ marginTop: 6 }}>Nothing was sent to GitHub.</div></div>}
        {check && check.errors.length === 0 && s && (
          <div style={{ marginTop: 12 }}>
            <div className="callout good"><b>Workbook checks passed.</b> Sheets found: {s.sheets.join(", ")}.</div>
            <table className="t" style={{ marginTop: 10, maxWidth: 640 }}>
              <thead><tr><th style={{ cursor: "default" }}>Preview</th><th className="r" style={{ cursor: "default" }}>This file</th><th className="r" style={{ cursor: "default" }}>Live now</th></tr></thead>
              <tbody>
                <tr><td>Sellers (Seller ID + brand)</td><td className="r num">{num(s.sellers)}</td><td className="r num">{num(liveSellers)}</td></tr>
                <tr><td>Tracker rows</td><td className="r num">{num(s.rows)}</td><td className="r num">{num(meta?.counts.trackerRows)}</td></tr>
                <tr><td>Unique Seller IDs</td><td className="r num">{num(s.uniqueIds)}</td><td className="r num">{num(meta?.counts.uniqueIds)}</td></tr>
                <tr><td>Calling dates</td><td className="r">{s.callRange ? `${fmtDate(s.callRange[0])} – ${fmtDate(s.callRange[1])}` : "–"}</td><td className="r">{meta?.callDateRange ? `${fmtDate(meta.callDateRange[0])} – ${fmtDate(meta.callDateRange[1])}` : "–"}</td></tr>
                <tr><td>Interested calendar rows</td><td className="r num">{num(s.calendarRows)}</td><td className="r num">{num(meta?.counts.calendarRows)}</td></tr>
                {(s.masterRows > 0 || (meta?.counts.masterRows ?? 0) > 0) && <tr><td>Sheet8 rows</td><td className="r num">{num(s.masterRows)}</td><td className="r num">{num(meta?.counts.masterRows)}</td></tr>}
              </tbody>
            </table>
            {check.warnings.map((w) => <div key={w} className="callout" style={{ marginTop: 8 }}>⚠ {w}</div>)}
            <p className="muted" style={{ fontSize: 12, margin: "10px 0 6px" }}>The cell-by-cell comparison with the current version appears in Version history once processing finishes (about 1–2 minutes).</p>
            <div className="form-grid" style={{ gridTemplateColumns: "minmax(240px, 520px) auto", alignItems: "end" }}>
              <label>Note for version history (optional)<div className="field"><input className="plain" placeholder="e.g. Week of 24 Nov" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} /></div></label>
              <button className="btn primary" disabled={busy || !token || !!job} onClick={publish}>{busy ? "Publishing…" : "Publish refresh"}</button>
            </div>
          </div>
        )}
        {check && check.errors.length === 0 && check.warnings.length > 0 && !s && null}
        {err && <div className="callout bad" style={{ marginTop: 12 }}>{err}</div>}
        {job && <Progress token={token} job={job} onDone={onDone} />}
      </Card>
      {meta && <p className="muted" style={{ fontSize: 12 }}>Live now: <Tag>{meta.versionId}</Tag> from {meta.sourceFile ?? "workbook"} · {num(liveSellers)} sellers.</p>}
    </div>
  );
}
