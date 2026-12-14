import { useState } from "react";
import { Card, Switch } from "../components/ui";
import { GITHUB, TABS } from "../config";
import { updateJson } from "../lib/github";
import type { Visibility } from "../data/types";

export default function Access({ token, visibility, onChanged }: { token: string; visibility: Visibility; onChanged: () => void }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function set(key: string, v: boolean) {
    setBusy(true); setErr("");
    try { await updateJson<Visibility>(GITHUB.visibilityPath, token, (cur) => ({ tabs: { ...visibility.tabs, ...(cur?.tabs ?? {}), [key]: v } }), `visibility: ${key} ${v ? "on" : "off"}`); onChanged(); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <Card title="Client access" sub="Choose which tabs client logins can see. Admins always see everything. Changes go live in about a minute.">
      <div style={{ display: "grid", gap: 10, maxWidth: 420 }}>
        {TABS.map((t) => <div key={t.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span>{t.label}</span><Switch on={visibility.tabs[t.key] !== false} disabled={busy || !token} label={t.label} onChange={(v) => set(t.key, v)} /></div>)}
      </div>
      {!token && <div className="callout" style={{ marginTop: 12 }}>Paste a GitHub token above to make changes.</div>}
      {err && <div className="callout bad" style={{ marginTop: 12 }}>{err}</div>}
    </Card>
  );
}
