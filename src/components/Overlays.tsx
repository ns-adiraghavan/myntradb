import { useEffect, type ReactNode } from "react";
import DataTable from "./DataTable";
import { useUi } from "./UiContext";
import { Tag } from "./ui";
import { sellerColumns } from "../tabs/columns";
import { interestedOn, meetingOn, meetingScheduled, scpSubmitted } from "../data/metrics";
import type { Seller } from "../data/types";
import { fmtDate, val } from "../lib/format";

function useEsc(fn: () => void) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && fn(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [fn]);
}

export function Drawer({ title, sub, sellers, onClose }: { title: string; sub?: string; sellers: Seller[]; onClose: () => void }) {
  useEsc(onClose);
  const ui = useUi();
  const C = sellerColumns(ui);
  const cols = [C.id, C.brand, C.callDate, C.connectivity, C.disposition, C.stage, C.interestedDate, C.regDate, C.goLiveDate, C.liveOptions, C.agentRemark];
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-label={title}>
        <header>
          <div><h2>{title}</h2><div className="muted" style={{ fontSize: 12 }}>{sellers.length.toLocaleString("en-IN")} seller{sellers.length === 1 ? "" : "s"}{sub ? ` · ${sub}` : ""}</div></div>
          <button className="btn" onClick={onClose}>Close ✕</button>
        </header>
        <div className="body">
          <DataTable cols={cols} rows={sellers} rowKey={(s) => s.key} pageSize={30} search exportName={title.replace(/[^\w]+/g, "-").toLowerCase()} onRowClick={ui.openSeller} empty="No sellers behind this number." />
        </div>
      </aside>
    </div>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) { return <div><div className="k">{k}</div><div className="v">{v ?? "–"}</div></div>; }

export function SellerModal({ s, onClose }: { s: Seller; onClose: () => void }) {
  useEsc(onClose);
  const ui = useUi();
  const c = ui.contacts?.[s.key];
  const ni = s.disposition === "Not Interested";
  type Step = { t: string; d?: string; state: "done" | "pending" | "fail"; note?: ReactNode };
  const steps: Step[] = s.attempted === false ? [
    { t: "Not attempted yet", state: "pending", note: "In the seller pool; no call on the tracker yet." },
  ] : [
    { t: "Called", d: s.callDate, state: s.callDate ? "done" : "pending", note: [s.mode && `Mode: ${s.mode}`, s.attempts != null && `Attempts: ${s.attempts}`, s.connectivity].filter(Boolean).join(" · ") },
    { t: `Outcome: ${s.disposition ?? "–"}`, d: s.callDate, state: ni ? "fail" : s.disposition ? "done" : "pending", note: [s.dispositionSource === "sort" ? "Classified on the Sort tab" : "", s.dispositionLogged && s.dispositionLogged !== s.disposition ? `Logged on call: ${s.dispositionLogged}` : "", s.niReason && `Reason: ${s.niReason}`, s.agentRemark].filter(Boolean).join(" · ") },
  ];
  if (s.interested) {
    steps.push(
      { t: "Interested", d: interestedOn(s), state: "done" },
      { t: "Meeting", d: meetingOn(s), state: meetingScheduled(s) ? "done" : "pending", note: [s.meetingTime && `Time: ${s.meetingTime}`, s.meetLink && `Google Meet: ${s.meetLink}`, s.calStatus && `Calendar status: ${s.calStatus}`, s.calRemark].filter(Boolean).join(" · ") || (meetingScheduled(s) ? "" : "Not scheduled yet") },
      { t: "Registration", d: s.regDate, state: s.regDate ? "done" : "pending" },
      { t: s.phase2 ? `After meeting: ${s.phase2}` : `SCP submission: ${s.scp ?? "Pending"}`, state: scpSubmitted(s) ? "done" : s.phase2 ? "fail" : "pending", note: s.phase2 && s.scp ? `Calendar SCP: ${s.scp}` : "" },
      ...(s.finalStatus ? [{ t: `Final status: ${s.finalStatus}`, state: (s.finalStatus === "Options LIVE on Myntra" ? "done" : /Rejected/i.test(s.finalStatus) ? "fail" : "pending") as Step["state"] }] : []),
      { t: "Account activated", d: s.activationDate, state: s.activationDate ? "done" : "pending" },
      { t: "Catalogue uploaded", d: s.uploadDate, state: s.uploadDate ? "done" : "pending" },
      { t: "Catalogue live", d: s.goLiveDate, state: s.goLiveDate ? "done" : "pending", note: s.liveOptions != null ? `${s.liveOptions} live options` : "" },
    );
  }
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={`${s.brand} journey`}>
        <header>
          <div>
            <div className="lbl">Seller journey</div>
            <h2 style={{ margin: "2px 0", fontSize: 19 }}>{s.brand ?? s.id}</h2>
            <div className="mono muted" style={{ fontSize: 12 }}>{s.id}</div>
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              {s.stage && <Tag tone="blue">{s.stage}</Tag>}{s.disposition && <Tag tone={s.interested ? "good" : ni ? "crit" : undefined}>{s.disposition}</Tag>}{s.priority && <Tag>Priority: {s.priority}</Tag>}
              {s.flags?.includes("dupId") && <Tag tone="warn">Seller ID shared with another brand</Tag>}
              {(s.mergedRows ?? 0) > 1 && <Tag>Merged from {s.mergedRows} tracker rows</Tag>}
              {s.group && <Tag>{s.group}</Tag>}{s.attempted === false && <Tag tone="warn">Not attempted</Tag>}
            </div>
          </div>
          <button className="btn" onClick={onClose}>Close ✕</button>
        </header>
        <div className="mb">
          <ul className="tl">
            {steps.map((st, i) => (
              <li key={i} className={st.state}>
                <span className="dot">{st.state === "done" ? "✓" : st.state === "fail" ? "✕" : ""}</span>
                <div><div style={{ fontWeight: 600 }}>{st.t}{st.d && <span className="muted" style={{ fontWeight: 400 }}> · {fmtDate(st.d)}</span>}</div>{st.note ? <div className="muted" style={{ fontSize: 12.5 }}>{st.note}</div> : null}</div>
              </li>
            ))}
          </ul>
          <div className="lbl" style={{ margin: "14px 0 8px" }}>Seller details</div>
          <div className="kv">
            <Row k="Seller name" v={s.sellerName} /><Row k="Category" v={s.category} /><Row k="Existing on Myntra" v={s.existing} /><Row k="Lead type" v={s.leadType} />
            <Row k="Competitor platform" v={s.competitor} /><Row k="Brand on competitor" v={s.compBrand} /><Row k="Competitor catalogue size" v={val(s.compCatalog)} /><Row k="Competitor inventory / option" v={val(s.compInventory)} />
            <Row k="Myntra inventory" v={s.myntraInventory != null ? val(s.myntraInventory) : "Not captured"} /><Row k="Margin" v={s.margin} /><Row k="Listing price bracket" v={s.priceBracket ?? "Not captured"} />
            {s.asp && <Row k="ASP (price range)" v={s.asp} />}{s.atBucket && <Row k="AT bucket" v={s.atBucket} />}
            {s.clientName && <Row k="Seller name in client data" v={s.clientName} />}{s.meeshoWidth != null && <Row k="Meesho catalogue width" v={val(s.meeshoWidth)} />}
            {s.ats && <Row k="Targeted ATs" v={Object.entries(s.ats).sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a}: ${n.toLocaleString("en-IN")}`).join(" | ")} />}
            {ui.canViewContacts && <><Row k="Email" v={c?.email} /><Row k="Contact number" v={c?.phone} /><Row k="Alternate number" v={c?.altPhone} /></>}
          </div>
          {s.remarks && <div style={{ marginTop: 12 }}><div className="k lbl">Remarks / BU lead comments</div><div>{s.remarks}</div></div>}
          {!ui.canViewContacts && <div className="callout info" style={{ marginTop: 14 }}>Contact details are visible only to authorised users.</div>}
        </div>
      </div>
    </div>
  );
}
