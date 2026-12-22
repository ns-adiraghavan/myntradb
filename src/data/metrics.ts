// ------------------------------------------------------------------
// ONE place for every number on the dashboard (doc requirement 10.10:
// "all reports use the same seller identification and calculation logic").
//
// Rules
//  * Row unit  : one seller record = Seller ID + brand. Repeated tracker rows of a seller are merged by the
//                pipeline (scripts/myntra_build.py); a Seller ID used by several brands stays several sellers.
//  * Meetings  : meetingScheduled() / meetingOn() - tracker meeting columns first, calendar date as fallback.
//  * Event date: every metric is dated by its OWN activity date -
//                calls by Date of calling, registrations by Registration Date, go-live by
//                Catalogue Go-Live Date, and so on. Interested uses the Interested Date,
//                falling back to the call date when the date is blank.
//  * Window    : an OPEN window (no from/to) counts every seller with the property, dated or not.
//                A closed window counts only events whose date falls inside it.
//  * Nothing here is stored in JSON: totals are recomputed from rows on every load/filter.
// ------------------------------------------------------------------
import type { Seller } from "./types";
import buAt from "../lib/bu_at.json";

export interface Win { from: string | null; to: string | null }
export const OPEN: Win = { from: null, to: null };
export const isOpen = (w: Win) => !w.from && !w.to;
export function inWin(d: string | undefined | null, w: Win): boolean {
  if (!d) return false;
  if (w.from && d < w.from) return false;
  if (w.to && d > w.to) return false;
  return true;
}

export const interestedOn = (s: Seller) => s.interestedDate ?? (s.interested ? s.callDate : undefined);
export const attemptsOf = (s: Seller) => s.attempts ?? (s.callDate ? 1 : 0);

// ---------------------------------------------------------------- meeting / SCP (one rule for every tab)
const sl = (v?: string | null) => (v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** The tracker's own meeting columns are filled in: they decide, and the calendar is not consulted. */
const trackerDecidesMeeting = (s: Seller) => !!s.meetingStatus || !!s.trackerMeetingDate;
/** Meeting scheduled: tracker status Yes or a tracker meeting date; if both are blank, a calendar meeting date. */
export const meetingScheduled = (s: Seller) =>
  trackerDecidesMeeting(s) ? sl(s.meetingStatus) === "yes" || !!s.trackerMeetingDate : !!s.meetingDate;
/** Date of the scheduled meeting (tracker date first, then the calendar's). */
export const meetingOn = (s: Seller) => (meetingScheduled(s) ? s.trackerMeetingDate ?? s.meetingDate : undefined);
/** SCP submitted: tracker Phase 2 = SCP Submitted; if Phase 2 is blank, calendar SCP = Done. */
export const scpSubmitted = (s: Seller) => (s.phase2 ? sl(s.phase2) === "scpsubmitted" : s.scp === "Done");

export type EventKey =
  | "contacted" | "connected" | "rnr" | "notReachable" | "callback" | "notInterested"
  | "interested" | "iob" | "iris" | "meeting" | "registration" | "activation" | "upload" | "golive";

interface EventDef { label: string; date: (s: Seller) => string | undefined; when: (s: Seller) => boolean }

// Older trackers logged RNR / Not reachable as the Connectivity Status; newer ones log Connected / Not Connected and
// carry RNR / Not reachable in the call disposition. Either counts.
const RNR = "RNR (No Response)", NOT_REACHABLE = "Not Reachable / Switched Off";
export const EVENTS: Record<EventKey, EventDef> = {
  contacted: { label: "Sellers contacted", date: (s) => s.callDate, when: (s) => !!s.callDate || (s.attempts ?? 0) >= 1 },
  connected: { label: "Connected sellers", date: (s) => s.callDate, when: (s) => s.connectivity === "Connected" },
  rnr: { label: "RNR (no response)", date: (s) => s.callDate, when: (s) => s.connectivity === RNR || s.disposition === RNR },
  notReachable: { label: "Not reachable / switched off", date: (s) => s.callDate, when: (s) => s.connectivity === NOT_REACHABLE || s.disposition === NOT_REACHABLE },
  callback: { label: "Callbacks required", date: (s) => s.callDate, when: (s) => s.disposition === "Call Back Requested" },
  notInterested: { label: "Not interested sellers", date: (s) => s.callDate, when: (s) => s.disposition === "Not Interested" },
  interested: { label: "Interested sellers", date: interestedOn, when: (s) => !!s.interested },
  /** Interested, IRIS not done yet (Interested for Onboarding / Onboarding WIP / Registration Submitted). Interested = this + IRIS Done. */
  iob: { label: "Interested for Onboarding", date: interestedOn, when: (s) => !!s.interested && !s.iris },
  iris: { label: "IRIS Done", date: interestedOn, when: (s) => !!s.iris },
  meeting: { label: "Meetings scheduled", date: meetingOn, when: meetingScheduled },
  registration: { label: "Registrations completed", date: (s) => s.regDate, when: (s) => !!s.regDate },
  activation: { label: "Accounts activated", date: (s) => s.activationDate, when: (s) => !!s.activationDate },
  upload: { label: "Catalogues uploaded", date: (s) => s.uploadDate, when: (s) => !!s.uploadDate },
  golive: { label: "Catalogues live", date: (s) => s.goLiveDate, when: (s) => !!s.goLiveDate },
};

export function has(s: Seller, ev: EventKey, win: Win): boolean {
  const e = EVENTS[ev];
  if (!e.when(s)) return false;
  return isOpen(win) ? true : inWin(e.date(s), win);
}
export const list = (rows: Seller[], ev: EventKey, win: Win) => rows.filter((s) => has(s, ev, win));
export const count = (rows: Seller[], ev: EventKey, win: Win) => list(rows, ev, win).length;

export function liveOptionsTotal(rows: Seller[], win: Win): number {
  return rows.reduce((a, s) => a + (isOpen(win) || inWin(s.goLiveDate, win) ? s.liveOptions ?? 0 : 0), 0);
}
export function attemptsTotal(rows: Seller[], win: Win): number {
  return rows.reduce((a, s) => a + (isOpen(win) || inWin(s.callDate, win) ? attemptsOf(s) : 0), 0);
}

// ---------------------------------------------------------------- KPIs
export interface Kpis {
  contacted: number; connected: number; interested: number; iob: number; iris: number; notInterested: number;
  callbacks: number; registration: number; activation: number; upload: number; golive: number; liveOptions: number;
  rnr: number; notReachable: number; meetings: number; attempts: number;
}
export function kpis(rows: Seller[], win: Win): Kpis {
  return {
    contacted: count(rows, "contacted", win), connected: count(rows, "connected", win),
    interested: count(rows, "interested", win), iob: count(rows, "iob", win), iris: count(rows, "iris", win),
    notInterested: count(rows, "notInterested", win), callbacks: count(rows, "callback", win),
    registration: count(rows, "registration", win), activation: count(rows, "activation", win), upload: count(rows, "upload", win),
    golive: count(rows, "golive", win), liveOptions: liveOptionsTotal(rows, win), rnr: count(rows, "rnr", win),
    notReachable: count(rows, "notReachable", win), meetings: count(rows, "meeting", win), attempts: attemptsTotal(rows, win),
  };
}

// ---------------------------------------------------------------- tallies
export interface Tally { name: string; value: number }
export function tally(rows: Seller[], pick: (s: Seller) => string | undefined | null, order?: string[], missing?: string, zeroFill = false): Tally[] {
  const m = new Map<string, number>();
  for (const s of rows) {
    const k = pick(s) ?? missing;
    if (k == null) continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  if (zeroFill && order) for (const n of order) if (!m.has(n)) m.set(n, 0);
  const out = [...m].map(([name, value]) => ({ name, value }));
  if (order) {
    const idx = (n: string) => (order.includes(n) ? order.indexOf(n) : 999);
    return out.sort((a, b) => idx(a.name) - idx(b.name) || b.value - a.value);
  }
  return out.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- day / week / month
export type Grain = "day" | "week" | "month";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (d: string) => new Date(d + "T00:00:00Z");
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86400000);

/** Weeks run Monday to Sunday (ISO). */
export function bucket(d: string, g: Grain): string {
  if (g === "day") return d;
  if (g === "month") return d.slice(0, 7);
  const dow = (utc(d).getUTCDay() + 6) % 7;
  return addDays(d, -dow);
}
export function periodEnd(key: string, g: Grain): string {
  if (g === "day") return key;
  if (g === "week") return addDays(key, 6);
  const [y, m] = key.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m, 0)));
}
export function periodStart(key: string, g: Grain): string { return g === "month" ? key + "-01" : key; }
export function periodLabel(key: string, g: Grain): string {
  if (g === "month") { const [y, m] = key.split("-").map(Number); return `${MONTHS[m - 1]} ${y}`; }
  const a = utc(periodStart(key, g));
  if (g === "day") return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]}`;
  const b = utc(periodEnd(key, g));
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`
    : `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
}

export interface ReportRow {
  period: string; label: string; start: string; end: string;
  contacted: number; attempts: number; connected: number; rnr: number; notReachable: number;
  callbacks: number; interested: number; notInterested: number; meetings: number; registrations: number;
  activations: number; uploads: number; goLive: number; liveOptions: number;
}
type Num = Exclude<keyof ReportRow, "period" | "label" | "start" | "end">;
const SPEC: [Num, EventKey | "attempts" | "liveOptions"][] = [
  ["contacted", "contacted"], ["connected", "connected"], ["rnr", "rnr"], ["notReachable", "notReachable"],
  ["callbacks", "callback"], ["interested", "interested"], ["notInterested", "notInterested"], ["meetings", "meeting"],
  ["registrations", "registration"], ["activations", "activation"], ["uploads", "upload"], ["goLive", "golive"],
  ["attempts", "attempts"], ["liveOptions", "liveOptions"],
];
const blankRow = (period: string, g: Grain): ReportRow => ({
  period, label: periodLabel(period, g), start: periodStart(period, g), end: periodEnd(period, g),
  contacted: 0, attempts: 0, connected: 0, rnr: 0, notReachable: 0, callbacks: 0, interested: 0,
  notInterested: 0, meetings: 0, registrations: 0, activations: 0, uploads: 0, goLive: 0, liveOptions: 0,
});

export function report(rows: Seller[], g: Grain, win: Win): ReportRow[] {
  const m = new Map<string, ReportRow>();
  const row = (d: string) => { const k = bucket(d, g); let r = m.get(k); if (!r) { r = blankRow(k, g); m.set(k, r); } return r; };
  for (const s of rows) {
    for (const [col, ev] of SPEC) {
      if (ev === "attempts") { if (s.callDate && inWin(s.callDate, win)) row(s.callDate).attempts += attemptsOf(s); continue; }
      if (ev === "liveOptions") { if (s.goLiveDate && s.liveOptions && inWin(s.goLiveDate, win)) row(s.goLiveDate).liveOptions += s.liveOptions; continue; }
      const def = EVENTS[ev];
      const d = def.date(s);
      if (def.when(s) && d && inWin(d, win)) row(d)[col] += 1;
    }
  }
  // Only periods with actual activity are returned; empty days / weeks / months between them are left out.
  return [...m.keys()].sort().map((k) => m.get(k)!).filter((r) => SPEC.some(([col]) => r[col] > 0));
}

export function sumReport(rows: ReportRow[]): Record<Num, number> {
  const t = {} as Record<Num, number>;
  for (const [col] of SPEC) t[col] = rows.reduce((a, r) => a + r[col], 0);
  return t;
}

// ---------------------------------------------------------------- funnel / stage / agents
export function funnel(rows: Seller[], win: Win) {
  return [
    { key: "contacted" as EventKey, name: "Contacted", value: count(rows, "contacted", win) },
    { key: "connected" as EventKey, name: "Connected", value: count(rows, "connected", win) },
    { key: "interested" as EventKey, name: "Interested", value: count(rows, "interested", win) },
    { key: "iris" as EventKey, name: "IRIS Done", value: count(rows, "iris", win) },
    { key: "registration" as EventKey, name: "Registered", value: count(rows, "registration", win) },
    { key: "activation" as EventKey, name: "Account activated", value: count(rows, "activation", win) },
    { key: "upload" as EventKey, name: "Catalogue uploaded", value: count(rows, "upload", win) },
    { key: "golive" as EventKey, name: "Catalogue live", value: count(rows, "golive", win) },
  ];
}

export const STAGES = ["Outreach WIP", "Onboarding WIP", "Awaiting Myntra Approval", "Cataloguing", "Inventory Upload", "Catalogue Go-Live"];
export const STAGE_HELP: Record<string, string> = {
  "Outreach WIP": "Still being contacted or followed up (callback, no response, unreachable, call dropped).",
  "Onboarding WIP": "Interested; registration / onboarding in progress.",
  "Awaiting Myntra Approval": "Details or registration awaiting approval from Myntra.",
  "Cataloguing": "Catalogue being prepared or processed.",
  "Inventory Upload": "Inventory upload in progress.",
  "Catalogue Go-Live": "Catalogue is live on Myntra.",
};
export const stageCounts = (rows: Seller[]) =>
  STAGES.map((name) => ({ name, value: rows.filter((s) => s.stage === name).length }));

// ---------------------------------------------------------------- interested / meetings
export function interestedBlock(rows: Seller[], win: Win) {
  const P = list(rows, "interested", win);
  return {
    sellers: P,
    total: P.length,
    meetings: P.filter(meetingScheduled),
    pendingMeetings: P.filter((s) => !meetingScheduled(s)),
    registered: P.filter((s) => s.regDate),
    scpDone: P.filter(scpSubmitted),
    scpPending: P.filter((s) => !scpSubmitted(s)),
  };
}

// ---------------------------------------------------------------- interested funnel (branching)
// Base = interested sellers in the window (same list as the Interested KPI). Every later split classifies
// those same sellers, so each set of branches adds up to its parent exactly. Zero branches are kept here;
// the UI hides them.
export interface FunnelNode { key: string; label: string; sellers: Seller[]; children: FunnelNode[]; help?: string }

export const NOT_SCHEDULED_REASONS = ["RNR", "Not interested", "Documents missing", "Call dropped", "Other", "Status blank", "Not in calendar"] as const;
/** Why an interested seller has no meeting: the Interested Calendar "Status", with case / spelling variants grouped. */
export function notScheduledReason(s: Seller): (typeof NOT_SCHEDULED_REASONS)[number] {
  if (!s.calRows) return "Not in calendar";
  const k = sl(s.calStatus);
  if (!k) return "Status blank";
  if (k.startsWith("rnr") || k.includes("ringnoresponse") || k.includes("noresponse")) return "RNR";
  if (k.includes("notinterested")) return "Not interested";
  if (k.includes("document") || k.includes("docs")) return "Documents missing";
  if (k.includes("disconnect") || k.includes("calldrop") || k.includes("dropped")) return "Call dropped";
  return "Other";
}

export const PHASE2_OUTCOMES = ["SCP Submitted", "IRIS Done", "Seller Did Not Join", "Tech Issue while SCP", "Seller Docs Incorrect/Missing"];
export const NOT_YET_SUBMITTED = "Not yet submitted";
/** Outcome of a scheduled meeting: tracker Phase 2; if blank, calendar SCP Done = SCP Submitted, else Not yet submitted. */
export function scheduledOutcome(s: Seller): string {
  if (s.phase2) return PHASE2_OUTCOMES.find((p) => sl(p) === sl(s.phase2)) ?? s.phase2;
  return s.scp === "Done" ? "SCP Submitted" : NOT_YET_SUBMITTED;
}

/** Final Phase Status dropdown (full strings from the workbook's data validation), grouped. */
export const FINAL_GROUPS: { group: string; statuses: string[] }[] = [
  { group: "Approval", statuses: ["L1 & L2 Approval Pending", "L1 Approved - L2 Approval Pending", "L1 Rejected - Sent Back to Seller", "L2 Rejected - Sent Back to Seller", "Not Submitted", "Active"] },
  { group: "Catalogue", statuses: ["Catalogue Pending with Seller", "Cataloge WIP", "Catalogue Tech Issue"] },
  { group: "QC", statuses: ["Catalogue Uploaded (Auto-QC WIP)", "Auto-QC Rejected (Rework WIP)", "Catalogue Uploaded (Manual-QC WIP)", "All QCs Passed - System Processing"] },
  { group: "Live", statuses: ["Options LIVE on Myntra"] },
];
export const FINAL_BLANK = "Final status not updated";
const FINAL_LOOKUP = new Map(FINAL_GROUPS.flatMap((g) => g.statuses.map((st) => [sl(st), { group: g.group, status: st }] as const)));
/** Group + exact dropdown string for a seller's Final Phase Status (unknown values: group "Other", shown as typed). */
export function finalStatusOf(s: Seller): { group: string; status: string } {
  if (!s.finalStatus) return { group: FINAL_BLANK, status: FINAL_BLANK };
  return FINAL_LOOKUP.get(sl(s.finalStatus)) ?? { group: "Other", status: s.finalStatus };
}

function split(prefix: string, sellers: Seller[], pick: (s: Seller) => string, order: readonly string[]): FunnelNode[] {
  const m = new Map<string, Seller[]>(order.map((o) => [o, []]));
  for (const s of sellers) { const k = pick(s); if (!m.has(k)) m.set(k, []); m.get(k)!.push(s); }
  const known = order.map((o) => [o, m.get(o)!] as const);
  const extra = [...m].filter(([k]) => !order.includes(k)).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  return [...known, ...extra].map(([label, ss]) => ({ key: `${prefix}:${label}`, label, sellers: ss, children: [] }));
}

export function interestFunnel(rows: Seller[], win: Win): FunnelNode {
  const base = list(rows, "interested", win);
  const scheduled = base.filter(meetingScheduled);
  const notScheduled = base.filter((s) => !meetingScheduled(s));
  const outcomes = split("out", scheduled, scheduledOutcome, [...PHASE2_OUTCOMES, NOT_YET_SUBMITTED]);
  const submitted = outcomes.find((n) => n.label === "SCP Submitted")!;
  // The final-status level exists only once the tracker's Final Phase Status is being filled in.
  if (submitted.sellers.some((s) => s.finalStatus)) {
    const groups = split("grp", submitted.sellers, (s) => finalStatusOf(s).group, [...FINAL_GROUPS.map((g) => g.group), "Other", FINAL_BLANK]);
    for (const g of groups) {
      const def = FINAL_GROUPS.find((x) => x.group === g.label);
      if (def || g.label === "Other") g.children = split(`fin:${g.label}`, g.sellers, (s) => finalStatusOf(s).status, def?.statuses ?? []);
    }
    submitted.children = groups;
  }
  return {
    key: "interested", label: "Interested", sellers: base,
    children: [
      { key: "scheduled", label: "Meeting scheduled", sellers: scheduled, children: outcomes, help: "Tracker Meeting Schedule Status = Yes or a tracker meeting date; if the tracker is blank, a meeting date on the Interested Calendar." },
      { key: "notScheduled", label: "Not scheduled", sellers: notScheduled, children: split("ns", notScheduled, notScheduledReason, NOT_SCHEDULED_REASONS), help: "Reason from the Interested Calendar Status column." },
    ],
  };
}

// ---------------------------------------------------------------- pending onboarding
export interface Pending { seller: Seller; activity: string; since: string; days: number | null; remark?: string }
export const PENDING_ACTIVITIES = ["Registration pending", "Account activation pending", "Catalogue upload pending", "Go-live pending"] as const;
export function pendingOnboarding(rows: Seller[], asOf: string | null): Pending[] {
  const out: Pending[] = [];
  for (const s of rows) {
    if (!s.interested || s.goLiveDate) continue;
    let activity: string, since: string | undefined;
    if (s.uploadDate) { activity = "Go-live pending"; since = s.uploadDate; }
    else if (s.activationDate) { activity = "Catalogue upload pending"; since = s.activationDate; }
    else if (s.regDate) { activity = "Account activation pending"; since = s.regDate; }
    else { activity = "Registration pending"; since = interestedOn(s); }
    out.push({
      seller: s, activity, since: since ?? "", days: since && asOf ? Math.max(0, daysBetween(since, asOf)) : null,
      remark: s.calRemark || s.remarks || s.agentRemark,
    });
  }
  return out.sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
}

// ---------------------------------------------------------------- competitor buckets
export const CATALOG_BUCKETS: [string, number, number][] = [["Under 100", 0, 99], ["100–149", 100, 149], ["150–199", 150, 199], ["200 and above", 200, Infinity]];
export const INVENTORY_BUCKETS: [string, number, number][] = [["Under 300", 0, 299], ["300–499", 300, 499], ["500–699", 500, 699], ["700–1,000", 700, 1000], ["Above 1,000", 1001, Infinity]];
export function bucketize(vals: (number | undefined)[], buckets: [string, number, number][]): Tally[] {
  const v = vals.filter((x): x is number => typeof x === "number");
  return buckets.map(([name, lo, hi]) => ({ name, value: v.filter((x) => x >= lo && x < hi + 1).length }));
}

// ---------------------------------------------------------------- seller pool: attempted / not attempted
// Dispositions in a fixed order (call outcome, best first); used by every disposition chart.
export const DISPOSITIONS = ["Interested for Onboarding", "Onboarding Process WIP", "Seller Registration Submitted", "IRIS Done", "Call Back Requested", "Not Interested", "RNR (No Response)", "Not Reachable / Switched Off", "Picked & Disconnected", "Wrong Number"];
/** Not Interested reasons: the Sort tab's list. */
export const NI_REASONS = ["Non-Responsive Seller", "Already on Myntra", "No Current Requirement", "Wrong Number", "Business Closed", "Other Categories/Seller", "Language Barrier Issue", "No GST with Seller", "Focuses on Offline Business", "Margin Issue", "Inventory Issue", "ASP below 200", "Abusive Seller", "Trademark Certificate Not Available"];
export const NI_PENDING = "Reason pending";
/** The main outcomes always show (0 included); the rarer ones only when they occur. */
const CORE_DISPOSITIONS = new Set(["Interested for Onboarding", "IRIS Done", "Call Back Requested", "Not Interested", "RNR (No Response)", "Not Reachable / Switched Off", "Picked & Disconnected"]);
export const dispositionTally = (rows: Seller[]) =>
  tally(rows, (s) => s.disposition, DISPOSITIONS, "Not logged", true).filter((t) => t.value > 0 || CORE_DISPOSITIONS.has(t.name));
export const niReasonTally = (niRows: Seller[]) => tally(niRows, (s) => s.niReason, NI_REASONS, NI_PENDING);

/** Rows built before the pool join carry no `attempted` flag: every one of them was a called seller. */
export const isAttempted = (s: Seller) => s.attempted !== false;
export const poolStatus = (s: Seller) => (isAttempted(s) ? "Attempted" : "Not attempted");

export interface AtRow { at: string; attemptedSellers: number; notAttemptedSellers: number; attemptedCount: number; notAttemptedCount: number }
/** Targeted ATs from the AT file, split by attempted / not attempted (sellers with the AT, and summed AT counts).
 *  AT names overlap (e.g. "Kurtis" and "Women Kurtis" often carry the same listings), so totals across ATs double count. */
export function atBreakdown(rows: Seller[]): AtRow[] {
  const m = new Map<string, AtRow>();
  for (const s of rows) {
    if (!s.ats) continue;
    const a = isAttempted(s);
    for (const [at, n] of Object.entries(s.ats)) {
      if (!(n > 0)) continue;
      let r = m.get(at);
      if (!r) { r = { at, attemptedSellers: 0, notAttemptedSellers: 0, attemptedCount: 0, notAttemptedCount: 0 }; m.set(at, r); }
      if (a) { r.attemptedSellers++; r.attemptedCount += n; } else { r.notAttemptedSellers++; r.notAttemptedCount += n; }
    }
  }
  return [...m.values()].sort((x, y) => y.attemptedSellers + y.notAttemptedSellers - (x.attemptedSellers + x.notAttemptedSellers) || x.at.localeCompare(y.at));
}

export interface BuAtRow {
  bu: string; name: string; ats: string[]; attempted: Seller[]; notAttempted: Seller[];
  /** sellers summed over the category's ATs (a seller counts once per AT) - the "Sellers" figure used in the client deck */
  attemptedEntries: number; notAttemptedEntries: number; attemptedCount: number; notAttemptedCount: number;
}
/** BU -> category view of the targeted ATs (mapping: src/lib/bu_at.json). Seller lists are unique per row. */
export function buAtBreakdown(rows: Seller[]): { bu: string; attempted: Seller[]; notAttempted: Seller[]; cats: BuAtRow[] }[] {
  const mapped = new Set(buAt.categories.flatMap((c) => c.ats));
  const unmapped = [...new Set(rows.flatMap((s) => Object.keys(s.ats ?? {})))].filter((at) => !mapped.has(at)).sort();
  const defs = unmapped.length ? [...buAt.categories, { bu: "Not mapped", name: "Not mapped to a BU", ats: unmapped }] : buAt.categories;
  const out = new Map<string, BuAtRow[]>();
  for (const d of defs) {
    const r: BuAtRow = { ...d, attempted: [], notAttempted: [], attemptedEntries: 0, notAttemptedEntries: 0, attemptedCount: 0, notAttemptedCount: 0 };
    for (const s of rows) {
      const ns = d.ats.map((at) => s.ats?.[at] ?? 0).filter((n) => n > 0);
      if (!ns.length) continue;
      const sum = ns.reduce((a, b) => a + b, 0);
      if (isAttempted(s)) { r.attempted.push(s); r.attemptedEntries += ns.length; r.attemptedCount += sum; }
      else { r.notAttempted.push(s); r.notAttemptedEntries += ns.length; r.notAttemptedCount += sum; }
    }
    if (r.attempted.length || r.notAttempted.length) out.set(d.bu, [...(out.get(d.bu) ?? []), r]);
  }
  const uniq = (l: Seller[]) => [...new Set(l)];
  return [...out].map(([bu, cats]) => ({ bu, cats, attempted: uniq(cats.flatMap((c) => c.attempted)), notAttempted: uniq(cats.flatMap((c) => c.notAttempted)) }));
}

/** Pool coverage per lead group, computed from the rows (so filters apply). */
export function poolGroupsOf(rows: Seller[]): { group: string; pool: number; called: number }[] {
  const m = new Map<string, { pool: number; called: number }>();
  for (const s of rows) {
    const g = s.group ?? "Not in pool";
    const r = m.get(g) ?? { pool: 0, called: 0 };
    r.pool++; if (isAttempted(s)) r.called++;
    m.set(g, r);
  }
  const key = (g: string) => [/^(left|no |not )/i.test(g) ? 1 : 0, g.toLowerCase().replace(/\d+/g, (d) => d.padStart(6, "0"))] as const;
  return [...m].map(([group, v]) => ({ group, ...v })).sort((a, b) => { const x = key(a.group), y = key(b.group); return x[0] - y[0] || x[1].localeCompare(y[1]); });
}

// ---------------------------------------------------------------- filters
export interface Filters {
  q: string; pool: string[]; group: string[]; category: string[]; stage: string[]; disposition: string[];
  connectivity: string[]; priority: string[]; competitor: string[];
}
export const NO_FILTERS: Filters = { q: "", pool: [], group: [], category: [], stage: [], disposition: [], connectivity: [], priority: [], competitor: [] };
export const FILTER_FIELDS: { key: Exclude<keyof Filters, "q">; label: string; pick: (s: Seller) => string | undefined }[] = [
  { key: "pool", label: "Attempted status", pick: poolStatus },
  { key: "group", label: "Lead group", pick: (s) => s.group },
  { key: "category", label: "Category", pick: (s) => s.category },
  { key: "stage", label: "Current stage", pick: (s) => s.stage },
  { key: "disposition", label: "Call disposition", pick: (s) => s.disposition },
  { key: "connectivity", label: "Connectivity", pick: (s) => s.connectivity },
  { key: "priority", label: "Priority", pick: (s) => s.priority },
  { key: "competitor", label: "Competitor platform", pick: (s) => s.competitor },
];
export function applyFilters(rows: Seller[], f: Filters): Seller[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((s) => {
    if (q && ![s.id, s.brand, s.sellerName, s.compBrand, s.clientName].some((x) => x && x.toLowerCase().includes(q))) return false;
    for (const ff of FILTER_FIELDS) {
      const sel = f[ff.key];
      if (sel.length && !sel.includes(ff.pick(s) ?? "")) return false;
    }
    return true;
  });
}
export const activeFilterCount = (f: Filters) => (f.q.trim() ? 1 : 0) + FILTER_FIELDS.reduce((a, ff) => a + (f[ff.key].length ? 1 : 0), 0);

/** Sellers with ANY dated activity inside the window (used by seller tables). Open window = everyone. */
export function touched(rows: Seller[], win: Win): Seller[] {
  if (isOpen(win)) return rows;
  return rows.filter((s) => [s.callDate, interestedOn(s), meetingOn(s), s.regDate, s.activationDate, s.uploadDate, s.goLiveDate].some((d) => inWin(d, win)));
}

export function dateBounds(rows: Seller[]): [string, string] | null {
  const ds = rows.flatMap((s) => [s.callDate, interestedOn(s), s.regDate, s.activationDate, s.uploadDate, s.goLiveDate]).filter(Boolean) as string[];
  if (!ds.length) return null;
  return [ds.reduce((a, b) => (a < b ? a : b)), ds.reduce((a, b) => (a > b ? a : b))];
}

export function uniqueValues(rows: Seller[], pick: (s: Seller) => string | undefined): string[] {
  return [...new Set(rows.map(pick).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
}
