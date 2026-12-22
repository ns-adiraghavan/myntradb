import { useMemo, useState } from "react";
import { Card } from "../components/ui";
import { businessDays, deckData, type TeamCard } from "../data/deck";
import { fmtDate, num } from "../lib/format";
import type { Meta, Seller } from "../data/types";

const KEY = "myntra_deck"; // project start + team cards are remembered in this browser
const DEFAULTS: { start: string; team: TeamCard[] } = { start: "2026-12-10", team: [{ hc: "2", days: "3" }, { hc: "4", days: "1" }, { hc: "9", days: "2" }] };
const saved = (): typeof DEFAULTS => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULTS; } };

export default function ClientDeck({ rows, meta }: { rows: Seller[]; meta: Meta }) {
  const dataTo = meta.callDateRange?.[1] ?? meta.dataAsOf ?? "";
  const [start, setStart] = useState(() => saved().start);
  const [team, setTeam] = useState<TeamCard[]>(() => saved().team);
  const [asOf, setAsOf] = useState(dataTo);
  const [days, setDays] = useState<string | null>(null); // null = counted from the two dates
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const datesOk = !!start && !!asOf && start <= asOf;
  const auto = datesOk ? businessDays(start, asOf) : 0;
  const nDays = days == null ? auto : Number(days);
  const ok = datesOk && Number.isInteger(nDays) && nDays >= 0 && days !== "";
  const data = useMemo(() => (ok ? deckData(rows, { asOf, start, businessDays: nDays, team }) : null), [rows, asOf, start, nDays, team, ok]);
  const card = (i: number, k: keyof TeamCard, v: string) => setTeam(team.map((t, j) => (j === i ? { ...t, [k]: v.replace(/[^\d.]/g, "") } : t)));

  async function download() {
    if (!data) return;
    setBusy(true); setMsg(null);
    try {
      const [{ fillDeck }, res] = await Promise.all([import("../lib/pptx"), fetch("/deck/client-deck-template.pptx")]);
      if (!res.ok) throw new Error(`Could not load the deck template (${res.status}).`);
      const out = fillDeck(new Uint8Array(await res.arrayBuffer()), data);
      const [y, m, d] = asOf.split("-");
      const name = `Netscribes_Seller Outreach_MYNTRA - ${d} ${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][+m - 1]} ${y}.pptx`;
      const url = URL.createObjectURL(new Blob([out as BlobPart], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
      const a = document.createElement("a"); a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      try { localStorage.setItem(KEY, JSON.stringify({ start, team })); } catch { /* ignore */ }
      setMsg({ ok: true, text: `Downloaded ${name}` });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }

  const inp = (label: string, el: React.ReactNode) => <label className="lbl">{label}<div className="field" style={{ marginTop: 4 }}>{el}</div></label>;
  return (
    <Card title="Client deck" sub="PowerPoint in the client's layout, filled with the live figures. Covers the whole project to date; dashboard filters are not applied.">
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
        {inp("As of", <input className="plain" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />)}
        {inp("Project start", <input className="plain" type="date" value={start} onChange={(e) => setStart(e.target.value)} />)}
        {inp("Business days (Mon–Sat)", <input className="plain" type="number" min={0} style={{ width: 90 }} value={days ?? String(auto)} onChange={(e) => setDays(e.target.value)} />)}
        {days != null && <button className="btn sm" onClick={() => setDays(null)}>Count from dates</button>}
      </div>
      <div className="lbl" style={{ margin: "16px 0 6px" }}>Team member additions (leave HC blank to hide a box)</div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        {team.map((t, i) => (
          <div key={i} className="field" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input className="plain" aria-label={`Team ${i + 1} headcount`} inputMode="numeric" style={{ width: 40 }} value={t.hc} onChange={(e) => card(i, "hc", e.target.value)} /><span className="muted">HC for</span>
            <input className="plain" aria-label={`Team ${i + 1} days`} inputMode="numeric" style={{ width: 40 }} value={t.days} onChange={(e) => card(i, "days", e.target.value)} /><span className="muted">days</span>
          </div>))}
      </div>
      {!datesOk && <div className="callout bad" style={{ marginTop: 14 }}>The as-of date must be on or after the project start.</div>}
      {datesOk && asOf !== dataTo && <div className="callout" style={{ marginTop: 14 }}>The live data has calls up to {fmtDate(dataTo)}. The as-of date only changes the wording on slide 2; the figures stay the same.</div>}
      {data && <p style={{ margin: "14px 0 0", fontSize: 13 }}>{num(data.base)} sellers · {num(data.attempted)} attempted · {num(data.connected)} connected · {num(data.interested)} interested · {num(data.iris)} IRIS done · {num(data.notInterested)} not interested</p>}
      {data && data.warnings.length > 0 && <div className="callout" style={{ marginTop: 14 }}><b>Check before sending</b><ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
        <button className="btn primary" disabled={!data || busy} onClick={download}>{busy ? "Preparing…" : "⬇ Download client deck"}</button>
        {msg && <span className={msg.ok ? "muted" : ""} style={msg.ok ? undefined : { color: "#b42318" }}>{msg.text}</span>}
      </div>
    </Card>
  );
}
