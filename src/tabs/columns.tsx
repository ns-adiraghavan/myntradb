import type { Col } from "../components/DataTable";
import type { Ui } from "../components/UiContext";
import { Tag } from "../components/ui";
import { fmtDate } from "../lib/format";
import type { Seller } from "../data/types";
import { interestedOn, isAttempted, meetingOn, poolStatus, type Win, type Grain, type Filters } from "../data/metrics";
import type { Meta } from "../data/types";

export interface TabProps { rows: Seller[]; allRows: Seller[]; win: Win; grain: Grain; meta: Meta; filters: Filters }

const d = (get: (s: Seller) => string | undefined, key: string, label: string): Col<Seller> => ({ key, label, value: get, render: (s) => (get(s) ? fmtDate(get(s)) : <span className="muted">–</span>) });
const t = (key: string, label: string, get: (s: Seller) => string | number | undefined, extra?: Partial<Col<Seller>>): Col<Seller> => ({ key, label, value: (s) => get(s) ?? null, ...extra });

export function sellerColumns(ui: Ui) {
  const contact = (k: "email" | "phone" | "altPhone") => (s: Seller) => ui.contacts?.[s.key]?.[k];
  return {
    id: t("id", "Seller ID", (s) => s.id, { render: (s) => <span className="mono" style={{ fontSize: 11.5 }}>{s.id}</span> }),
    brand: t("brand", "Brand name", (s) => s.brand, { render: (s) => <button className="link" onClick={(e) => { e.stopPropagation(); ui.openSeller(s); }}>{s.brand ?? s.id}</button> }),
    sellerName: t("sellerName", "Seller name", (s) => s.sellerName),
    pool: t("pool", "Attempted status", poolStatus, { render: (s) => <Tag tone={isAttempted(s) ? "blue" : "warn"}>{poolStatus(s)}</Tag> }),
    group: t("group", "Lead group", (s) => s.group),
    clientName: t("clientName", "Seller name in client data", (s) => s.clientName),
    email: t("email", "Seller email", contact("email")),
    phone: t("phone", "Contact number", contact("phone")),
    category: t("category", "Category", (s) => s.category),
    callDate: d((s) => s.callDate, "callDate", "Date of calling"),
    attempts: t("attempts", "Attempts", (s) => s.attempts, { align: "r" }),
    connectivity: t("connectivity", "Connectivity", (s) => s.connectivity),
    disposition: t("disposition", "Call disposition", (s) => s.disposition),
    niReason: t("niReason", "Not-interested reason", (s) => s.niReason),
    existing: t("existing", "Existing on Myntra", (s) => s.existing),
    agentRemark: t("agentRemark", "Call remark", (s) => s.agentRemark, { render: (s) => <span className="clamp" title={s.agentRemark}>{s.agentRemark ?? "–"}</span> }),
    competitor: t("competitor", "Competitor platform", (s) => s.competitor),
    compBrand: t("compBrand", "Brand on competitor", (s) => s.compBrand),
    compCatalog: t("compCatalog", "Competitor catalogue size", (s) => s.compCatalog, { align: "r" }),
    compInventory: t("compInventory", "Competitor inventory / option", (s) => s.compInventory, { align: "r" }),
    myntraInventory: t("myntraInventory", "Myntra inventory", (s) => s.myntraInventory, { align: "r", render: (s) => (s.myntraInventory != null ? s.myntraInventory.toLocaleString("en-IN") : <span className="muted">Not captured</span>) }),
    margin: t("margin", "Margin", (s) => s.margin),
    priceBracket: t("priceBracket", "Listing price bracket", (s) => s.priceBracket, { render: (s) => s.priceBracket ?? <span className="muted">Not captured</span> }),
    stage: t("stage", "Current stage", (s) => s.stage, { render: (s) => (s.stage ? <Tag tone="blue">{s.stage}</Tag> : <span className="muted">–</span>), title: "Stage is shown as logged; where it is blank it is derived from the call outcome." }),
    priority: t("priority", "Priority", (s) => s.priority),
    interestedDate: d(interestedOn, "interestedDate", "Interested date"),
    regDate: d((s) => s.regDate, "regDate", "Registration date"),
    activationDate: d((s) => s.activationDate, "activationDate", "Account activation date"),
    uploadDate: d((s) => s.uploadDate, "uploadDate", "Catalogue upload date"),
    goLiveDate: d((s) => s.goLiveDate, "goLiveDate", "Catalogue go-live date"),
    liveOptions: t("liveOptions", "Live options", (s) => s.liveOptions, { align: "r" }),
    meetingDate: d(meetingOn, "meetingDate", "Meeting date"),
    meetingTime: t("meetingTime", "Meeting time", (s) => s.meetingTime),
    meetLink: t("meetLink", "Google Meet", (s) => s.meetLink, { render: (s) => (s.meetLink && /^https?:/i.test(s.meetLink) ? <a href={s.meetLink} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Join</a> : <>{s.meetLink ?? <span className="muted">–</span>}</>) }),
    calConnectivity: t("calConnectivity", "Meeting-call connectivity", (s) => s.calConnectivity),
    scp: t("scp", "SCP submission", (s) => s.scp, { render: (s) => <Tag tone={s.scp === "Done" ? "good" : "warn"}>{s.scp ?? "Pending"}</Tag> }),
    remarks: t("remarks", "Remarks / BU lead comments", (s) => s.remarks, { render: (s) => <span className="clamp" title={s.remarks}>{s.remarks ?? "–"}</span> }),
    calRemark: t("calRemark", "Calendar remark", (s) => s.calRemark),
    calStatus: t("calStatus", "Calendar status", (s) => s.calStatus),
    phase2: t("phase2", "After meeting (Phase 2)", (s) => s.phase2, { render: (s) => (s.phase2 ? <Tag tone={s.phase2 === "SCP Submitted" ? "good" : "warn"}>{s.phase2}</Tag> : <span className="muted">–</span>) }),
    finalStatus: t("finalStatus", "Final phase status", (s) => s.finalStatus, { render: (s) => (s.finalStatus ? <Tag tone={s.finalStatus === "Options LIVE on Myntra" ? "good" : "blue"}>{s.finalStatus}</Tag> : <span className="muted">–</span>) }),
    compLink: t("compLink", "Competitor link", (s) => s.compLink, { render: (s) => (s.compLink ? <a href={s.compLink} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Open ↗</a> : <span className="muted">–</span>) }),
  };
}
