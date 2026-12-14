import { useEffect, useRef, useState } from "react";
import { listRuns } from "../lib/github";
import { loadMeta } from "../data/store";

type Phase = "queued" | "running" | "publishing" | "done" | "failed" | "norun";
export interface Pending { since: number; prevVersion: string | null; label: string }

/** Follows one refresh: Action run -> new data visible on the site. */
export default function Progress({ token, job, onDone }: { token: string; job: Pending; onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>("queued");
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const fired = useRef(false);

  useEffect(() => {
    let stop = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      const started = Date.now();
      let runSeen = false;
      while (!stop && Date.now() - started < 12 * 60_000) {
        try {
          const runs = await listRuns(token);
          const run = runs.find((r) => new Date(r.created_at).getTime() >= job.since - 10_000);
          if (run) {
            runSeen = true; setUrl(run.html_url);
            if (run.status !== "completed") setPhase(run.status === "queued" ? "queued" : "running");
            else if (run.conclusion !== "success") { setPhase("failed"); setNote("The pipeline stopped. Open the run log for the reason - for example a missing sheet or column in the workbook. The live dashboard has not changed."); return; }
            else {
              setPhase("publishing");
              for (let i = 0; i < 60 && !stop; i++) {
                const m = await loadMeta();
                if (m && m.versionId !== job.prevVersion) { setPhase("done"); if (!fired.current) { fired.current = true; onDone(); } return; }
                await wait(5000);
              }
              setNote("The pipeline finished but the site is still serving the old data. If this is hosted on Vercel, wait for its redeploy; on nginx check that the data folder sync ran.");
              return;
            }
          } else if (!runSeen && Date.now() - started > 90_000) { setPhase("norun"); setNote("No pipeline run was detected. If the file is identical to the live version GitHub creates no new commit; otherwise check that Actions is enabled for the repo."); return; }
        } catch (e) { setNote(String((e as Error).message)); }
        await wait(5000);
      }
    })();
    return () => { stop = true; };
  }, [token, job, onDone]);

  const order: Phase[] = ["queued", "running", "publishing", "done"];
  const idx = order.indexOf(phase);
  const S = ({ i, label }: { i: number; label: string }) => <span className={`step ${phase === "failed" || phase === "norun" ? (i === 0 ? "ok" : "") : i < idx ? "ok" : i === idx ? (phase === "done" ? "ok" : "on") : ""}`}>{i < idx || phase === "done" ? "✓" : i === idx ? "●" : "○"} {label}</span>;
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <b>{job.label}</b>
      <div className="steps"><S i={0} label="Committed to GitHub" /><S i={1} label="Pipeline running" /><S i={2} label="Publishing to the site" /><S i={3} label="Dashboard updated" />
        {phase === "failed" && <span className="step err">✕ Pipeline failed</span>}</div>
      {phase === "done" && <div className="callout good">Done. The dashboard now shows the new data.</div>}
      {note && <div className={`callout ${phase === "failed" ? "bad" : ""}`}>{note}</div>}
      {url && <div style={{ marginTop: 8, fontSize: 12 }}><a href={url} target="_blank" rel="noreferrer">View pipeline run ↗</a></div>}
    </div>
  );
}
