// Figures for the client deck (PowerPoint export). Everything comes from metrics.ts, so the deck always equals the
// dashboard. Whole project to date: on-screen filters and dates are not applied.
import { NI_PENDING, OPEN, buAtBreakdown, dispositionTally, isAttempted, kpis, list, niReasonTally, type BuAtRow } from "./metrics";
import type { Seller } from "./types";

export interface TeamCard { hc: string; days: string }
export interface DeckOptions { asOf: string; start: string; businessDays: number; team: TeamCard[] }
export interface Bar { label: string; value: number }
export interface DeckData {
  base: number; attempted: number; connected: number; interested: number; iris: number; notInterested: number;
  startText: string; daysLabel: string; daysText: string; team: TeamCard[];
  topPriority: string[][]; secondPriority: string[][];
  dispositions: Bar[]; niReasons: Bar[];
  irisSellers: string[][]; interestedSellers: string[][];
  warnings: string[];
}

const SECOND = new Set(["Jewellery", "Footwear", "Men's Ethnic"]); // slide 4; every other BU is on slide 3
const MAX_NI_ROWS = 9, MAX_BUCKETS = 7;
/** disposition -> the deck's wording, in the deck's order */
const DISP_LABEL: [string, string][] = [
  ["RNR (No Response)", "No response (RNR)"], ["Not Reachable / Switched Off", "Not reachable or Switched off"], ["Not Interested", "Not Interested"],
  ["Picked & Disconnected", "Picked up, then disconnected"], ["Call Back Requested", "Call Back Requested"], ["Interested for Onboarding", "Interested for onboarding"],
  ["Onboarding Process WIP", "Onboarding Process WIP"], ["IRIS Done", "IRIS Done"],
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function ordinalDate(iso: string, year = true): string {
  const [y, m, d] = iso.split("-").map(Number);
  const s = d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th";
  return `${d}${s} ${MONTHS[m - 1]}${year ? `, ${y}` : ""}`;
}
/** Mon-Sat, both ends included (the team calls on Saturdays: 10-16 Dec = 6 days in the first deck) */
export function businessDays(from: string, to: string): number {
  let n = 0;
  for (let t = Date.parse(`${from}T00:00:00Z`), e = Date.parse(`${to}T00:00:00Z`); t <= e; t += 864e5) if (new Date(t).getUTCDay() !== 0) n++;
  return n;
}

const catName = (r: BuAtRow) => (r.bu === r.name ? r.bu : r.bu === "Men's Ethnic" ? `Men's ${r.name}` : `${r.bu} - ${r.name}${r.name === "Others" ? "*" : ""}`);
const bucketName = (r: BuAtRow) => {
  const who = r.bu.startsWith("Women") ? "Women" : r.bu.startsWith("Men") ? "Men" : r.bu === "Kids" ? "Kids wear" : "";
  return who ? `${who} – ${r.name}` : r.name;
};

export function deckData(rows: Seller[], o: DeckOptions): DeckData {
  const attempted = rows.filter(isAttempted), k = kpis(attempted, OPEN), called = list(attempted, "contacted", OPEN);
  const cats = buAtBreakdown(rows).flatMap((b) => b.cats);
  const table = (l: BuAtRow[]) => l.filter((c) => c.attemptedEntries > 0).sort((a, b) => b.attemptedEntries - a.attemptedEntries).map((c) => [catName(c), String(c.attemptedEntries), String(c.attemptedCount)]);

  const tally = new Map(dispositionTally(called).map((t) => [t.name, t.value]));
  const dispositions: Bar[] = [];
  for (const [n, label] of DISP_LABEL) { if (tally.get(n)) dispositions.push({ label, value: tally.get(n)! }); tally.delete(n); }
  for (const [label, value] of tally) if (value) dispositions.push({ label, value });

  const ni = called.filter((s) => s.disposition === "Not Interested");
  let niReasons: Bar[] = niReasonTally(ni).filter((t) => t.value > 0).map((t) => ({ label: t.name, value: t.value })).sort((a, b) => b.value - a.value);
  if (niReasons.length > MAX_NI_ROWS) niReasons = [...niReasons.slice(0, MAX_NI_ROWS - 1), { label: "Other reasons", value: niReasons.slice(MAX_NI_ROWS - 1).reduce((a, b) => a + b.value, 0) }];

  /** the team's typed AT bucket, else the seller's largest BU-AT categories from the AT file */
  const bucket = (s: Seller) => {
    if (s.atBucket) return s.atBucket;
    const own = cats.filter((c) => c.attempted.includes(s)).map((c) => ({ c, n: c.ats.reduce((a, at) => a + (s.ats?.[at] ?? 0), 0) })).sort((a, b) => b.n - a.n).map((x) => bucketName(x.c));
    return own.length > MAX_BUCKETS ? `${own.slice(0, MAX_BUCKETS).join(" | ")} | +${own.length - MAX_BUCKETS} more` : own.join(" | ");
  };
  const name = (s: Seller) => s.brand ?? s.clientName ?? s.id;
  const iris = list(attempted, "iris", OPEN), iob = list(attempted, "iob", OPEN);
  const noAsp = iris.filter((s) => !s.asp), noAt = [...iris, ...iob].filter((s) => !bucket(s));
  const unmapped = cats.filter((c) => c.bu === "Not mapped").flatMap((c) => c.ats), pending = ni.filter((s) => (s.niReason ?? NI_PENDING) === NI_PENDING).length;
  const names = (l: Seller[]) => l.map(name).join(", ");
  return {
    base: rows.length, attempted: attempted.length, connected: k.connected, interested: k.iob, iris: k.iris, notInterested: ni.length,
    startText: ordinalDate(o.start), daysLabel: `BUSINESS DAYS TILL ${ordinalDate(o.asOf, false).toUpperCase()}`, daysText: `${o.businessDays} day${o.businessDays === 1 ? "" : "s"}`,
    team: o.team.filter((t) => t.hc.trim()),
    topPriority: table(cats.filter((c) => !SECOND.has(c.bu))), secondPriority: table(cats.filter((c) => SECOND.has(c.bu))),
    dispositions, niReasons,
    irisSellers: iris.map((s) => [name(s), s.asp ?? "-", bucket(s) || "-"]), interestedSellers: iob.map((s) => [name(s), bucket(s) || "-"]),
    warnings: [
      ...(cats.length ? [] : ["The live data has no AT status file, so the BU-AT slides will be empty."]),
      ...(noAsp.length ? [`No price range (ASP) for: ${names(noAsp)}.`] : []),
      ...(noAt.length ? [`No AT bucket for: ${names(noAt)}.`] : []),
      ...(unmapped.length ? [`ATs not mapped to a BU: ${unmapped.join(", ")}.`] : []),
      ...(pending ? [`${pending} Not Interested sellers have no reason yet and show as "${NI_PENDING}".`] : []),
    ],
  };
}
