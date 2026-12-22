import { useMemo, useRef, useState } from "react";
import { Card, Tag } from "../components/ui";
import Progress, { type Pending } from "./Progress";
import { checkAtWorkbook, checkWorkbook, reconcile, type AtCheck, type Check } from "../lib/excel";
import { b64FromFile, b64FromString, putFiles } from "../lib/github";
import { GITHUB } from "../config";
import { fmtDate, num } from "../lib/format";
import type { Meta } from "../data/types";

function Drop({ file, onPick, label }: { file: File | null; onPick: (f: File | undefined) => void; label: string }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onPick(e.dataTransfer.files[0]); }}>
      <input ref={input} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
      {file ? <div><b>{file.name}</b> <span className="muted">· {(file.size / 1048576).toFixed(2)} MB</span></div> : <div>{label}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 10 }}>
        <button className="btn" onClick={() => input.current?.click()}>{file ? "Choose a different file" : "Choose file"}</button>
        {file && <button className="btn" onClick={() => onPick(undefined)}>Remove</button>}
      </div>
    </div>
  );
}
const Errors = ({ c }: { c: { errors: string[] } }) => (c.errors.length ? <div className="callout bad" style={{ marginTop: 12 }}><b>This file can't be published:</b><ul style={{ margin: "6px 0 0 18px", padding: 0 }}>{c.errors.map((e) => <li key={e}>{e}</li>)}</ul><div style={{ marginTop: 6 }}>Nothing was sent to GitHub.</div></div> : null);
const Warnings = ({ c }: { c: { warnings: string[] } }) => <>{c.warnings.map((w) => <div key={w} className="callout" style={{ marginTop: 8 }}>⚠ {w}</div>)}</>;

export default function Upload({ token, meta, who, liveIds, onDone }: { token: string; meta: Meta | null; who: string; liveIds: Set<string>; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [atFile, setAtFile] = useState<File | null>(null);
  const [atCheck, setAtCheck] = useState<AtCheck | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [job, setJob] = useState<Pending | null>(null);
  // Called sellers in the live data (versions built before the pool join have no `attempted` count; there every row was called).
  const liveSellers = meta ? meta.counts.attempted ?? meta.counts.sellers ?? meta.counts.trackerRows : undefined;

  async function pick(f: File | undefined) {
    setFile(f ?? null); setCheck(null); setErr(""); setJob(null);
    if (f) setCheck(await checkWorkbook(f, liveSellers));
  }
  async function pickAt(f: File | undefined) {
    setAtFile(f ?? null); setAtCheck(null); setErr(""); setJob(null);
    if (f) setAtCheck(await checkAtWorkbook(f));
  }
  // Reconcile the AT file with the master being uploaded, or with the live data when only the AT file changes.
  const trackerIds = check?.ids ?? (file ? null : liveIds);
  const rec = useMemo(() => (atCheck?.status && trackerIds && trackerIds.size ? reconcile(atCheck, trackerIds) : null), [atCheck, trackerIds]);
  const trackerOk = !file || (check && !check.errors.length);
  const atOk = !atFile || (atCheck && !atCheck.errors.length);
  const needsMaster = !!atFile && !file && !meta;
  const ready = (file || atFile) && trackerOk && atOk && !needsMaster;

  async function publish() {
    if (!ready) return;
    setBusy(true); setErr("");
    try {
      const since = Date.now();
      const files = [{ path: GITHUB.metaPath, contentB64: b64FromString(JSON.stringify({ uploader: who, filename: file?.name ?? null, atFilename: atFile?.name ?? null, note: note.trim(), ts: new Date().toISOString() }, null, 2) + "\n") }];
      if (file) files.push({ path: GITHUB.excelPath, contentB64: await b64FromFile(file) });
      if (atFile) files.push({ path: GITHUB.atPath, contentB64: await b64FromFile(atFile) });
      // one commit for all files -> the refresh workflow runs once and creates one version
      await putFiles(files, `upload: ${[file?.name, atFile?.name].filter(Boolean).join(" + ")} by ${who}`, token);
      setJob({ since, prevVersion: meta?.versionId ?? null, label: `Refreshing from ${[file?.name, atFile?.name].filter(Boolean).join(" + ")}` });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const s = check?.summary;
  const a = atCheck?.summary;
  return (
    <div>
      <Card title="Refresh data" sub="Upload either file or both. The file you upload replaces that part of the live data (each file is cumulative); the other one is kept from the current version. Every version stays available in Version history for 90 days.">
        <div className="grid g2">
          <div>
            <div className="lbl" style={{ marginBottom: 6 }}>1 · Seller Pool Master (tracker)</div>
            <Drop file={file} onPick={pick} label="Drop the Myntra x Netscribes Seller Pool Master workbook here" />
            {check && <Errors c={check} />}
            {check && !check.errors.length && s && <div className="callout good" style={{ marginTop: 12 }}><b>Checks passed.</b> Sheets read: {s.sheets.join(", ")}.</div>}
          </div>
          <div>
            <div className="lbl" style={{ marginBottom: 6 }}>2 · AT status bifurcation (seller pool, optional)</div>
            <Drop file={atFile} onPick={pickAt} label="Drop the AT status bifurcation workbook here" />
            {atCheck && <Errors c={atCheck} />}
            {atCheck && !atCheck.errors.length && a && <div className="callout good" style={{ marginTop: 12 }}><b>Checks passed.</b> Sheet read: {a.sheet}.</div>}
            {!atFile && meta && <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>Live pool: {meta.poolSource === "at" ? `AT file${meta.atSourceFile ? ` (${meta.atSourceFile})` : ""}` : meta.poolSource === "sheet" ? "the master's Lead Group Info sheet" : "none - only called sellers"}.</p>}
          </div>
        </div>
        {needsMaster && <div className="callout bad" style={{ marginTop: 12 }}>Upload the Seller Pool Master as well: the AT file is added to an existing dataset.</div>}
        {!token && <div className="callout" style={{ marginTop: 12 }}>Paste a GitHub token above before publishing.</div>}

        {(s || a) && trackerOk && atOk && (
          <div style={{ marginTop: 14 }}>
            <table className="t" style={{ maxWidth: 720 }}>
              <thead><tr><th style={{ cursor: "default" }}>Preview</th><th className="r" style={{ cursor: "default" }}>This upload</th><th className="r" style={{ cursor: "default" }}>Live now</th></tr></thead>
              <tbody>
                {s && <>
                  <tr><td>Called sellers (unique Seller IDs on the tracker)</td><td className="r num">{num(s.sellers)}</td><td className="r num">{num(liveSellers)}</td></tr>
                  <tr><td>Tracker rows (calls)</td><td className="r num">{num(s.rows)}</td><td className="r num">{num(meta?.counts.trackerRows)}</td></tr>
                  <tr><td>Calling dates</td><td className="r">{s.callRange ? `${fmtDate(s.callRange[0])} – ${fmtDate(s.callRange[1])}` : "–"}</td><td className="r">{meta?.callDateRange ? `${fmtDate(meta.callDateRange[0])} – ${fmtDate(meta.callDateRange[1])}` : "–"}</td></tr>
                  <tr><td>Sort tab: sellers classified (with a Not Interested reason)</td><td className="r">{s.sort ? `${num(s.sort.classified)} (${num(s.sort.withReason)}) · to ${fmtDate(s.sort.cutoff)}` : "No Sort tab"}</td><td className="r">{meta?.sortClassified ? `${num(meta.sortClassified)} · to ${fmtDate(meta.sortCutoff)}` : "–"}</td></tr>
                  <tr><td>Interested calendar rows</td><td className="r num">{num(s.calendarRows)}</td><td className="r num">{num(meta?.counts.calendarRows)}</td></tr>
                  {(s.masterRows > 0 || (meta?.counts.masterRows ?? 0) > 0) && <tr><td>Sheet8 rows</td><td className="r num">{num(s.masterRows)}</td><td className="r num">{num(meta?.counts.masterRows)}</td></tr>}
                </>}
                {a && <>
                  <tr><td>Seller pool (AT file)</td><td className="r num">{num(a.sellers)}</td><td className="r num">{num(meta?.poolTotal)}</td></tr>
                  <tr><td>… marked Attempted / Not Attempted</td><td className="r">{num(a.attempted)} / {num(a.notAttempted)}</td><td className="r">{meta?.counts.attempted != null ? `${num(meta.counts.attempted)} / ${num(meta.counts.notAttempted)}` : "–"}</td></tr>
                  <tr><td>… with targeted ATs</td><td className="r num">{num(a.withAts)}</td><td className="r">–</td></tr>
                </>}
              </tbody>
            </table>
            {rec && (rec.ok
              ? <div className="callout good" style={{ marginTop: 10 }}><b>The two files reconcile.</b> Every Seller ID on the tracker is marked Attempted in the AT file, and every Attempted seller has calls on the tracker{file ? "" : " (checked against the live data)"}.</div>
              : <div className="callout" style={{ marginTop: 10 }}><b>The files do not fully reconcile{file ? "" : " with the live data"}.</b> You can still publish; the dashboard counts a seller as attempted when it has calls on the tracker and lists every difference under Data quality.
                <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                  {rec.attemptedNoCalls.length > 0 && <li>{num(rec.attemptedNoCalls.length)} marked Attempted in the AT file but not on the tracker (e.g. {rec.attemptedNoCalls.slice(0, 3).join(", ")})</li>}
                  {rec.calledNotAttempted.length > 0 && <li>{num(rec.calledNotAttempted.length)} called on the tracker but marked Not Attempted (e.g. {rec.calledNotAttempted.slice(0, 3).join(", ")})</li>}
                  {rec.notInPool.length > 0 && <li>{num(rec.notInPool.length)} called on the tracker but not in the AT file (e.g. {rec.notInPool.slice(0, 3).join(", ")})</li>}
                </ul></div>)}
            {check && <Warnings c={check} />}
            {atCheck && <Warnings c={atCheck} />}
            <p className="muted" style={{ fontSize: 12, margin: "10px 0 6px" }}>The cell-by-cell comparison with the current version appears in Version history once processing finishes (about 1–2 minutes).</p>
            <div className="form-grid" style={{ gridTemplateColumns: "minmax(240px, 520px) auto", alignItems: "end" }}>
              <label>Note for version history (optional)<div className="field"><input className="plain" placeholder="e.g. Week of 15 Dec" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} /></div></label>
              <button className="btn primary" disabled={busy || !token || !!job || !ready} onClick={publish}>{busy ? "Publishing…" : `Publish ${file && atFile ? "both files" : file ? "master" : "AT file"}`}</button>
            </div>
          </div>
        )}
        {err && <div className="callout bad" style={{ marginTop: 12 }}>{err}</div>}
        {job && <Progress token={token} job={job} onDone={onDone} />}
      </Card>
      {meta && <p className="muted" style={{ fontSize: 12 }}>Live now: <Tag>{meta.versionId}</Tag> from {meta.sourceFile ?? "workbook"}{meta.atSourceFile ? ` + ${meta.atSourceFile}` : ""} · {num(liveSellers)} called sellers{meta.counts.notAttempted ? ` · ${num(meta.counts.notAttempted)} not attempted` : ""}.</p>}
    </div>
  );
}
