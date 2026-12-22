// Checks src/data/metrics.ts (the code the browser runs) against numbers recomputed from the raw workbook by pandas.
//   npx tsx scripts/test_metrics.ts [workbook.xlsx]
// Env: PYTHON (default python3); EXPECT_FUNNEL="interested,scheduled,notScheduled,scpSubmitted,notYetSubmitted"
// to also assert the Interested funnel against known numbers for that workbook.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { kpis, report, sumReport, count, OPEN, pendingOnboarding, stageCounts, tally, interestFunnel, interestedBlock, list, meetingScheduled, isAttempted, atBreakdown, buAtBreakdown, type FunnelNode } from "../src/data/metrics";
import { businessDays, deckData } from "../src/data/deck";
import { reconcileLive } from "../src/data/reconcile";
import type { Seller } from "../src/data/types";

const xlsx = process.argv[2] ?? "data/incoming/latest.xlsx";
// call-based metrics run on attempted sellers, as the Overview / Outreach tabs do; pool-only rows have no calls
const allRows: Seller[] = JSON.parse(readFileSync("public/data/sellers.json", "utf8")).rows;
const rows = allRows.filter(isAttempted);
const meta = JSON.parse(readFileSync("public/data/meta.json", "utf8"));
// Reference: own header detection + merge (one seller = Seller ID; latest call date wins, top-most row on the same
// date (Sort tab rule), blanks filled from earlier rows; interested if the LATEST call is (or a dated milestone); attempts = max).
// RNR counts the connectivity OR the disposition (the master's connectivity is only Connected / Not Connected).
const py = `
import pandas as pd, json, re, sys, warnings; warnings.filterwarnings("ignore")
sh=next(n for n in pd.ExcelFile(sys.argv[1]).sheet_names if n.strip().lower() in ("seller pool tracker","raw - seller pool tracker"))
raw=pd.read_excel(sys.argv[1],sheet_name=sh,header=None)
IDS=("myntra-netscribes seller id","netscribes seller id")
hi=next(i for i in range(25) if any(str(c).split("\\n")[0].strip().lower() in IDS for c in raw.iloc[i]))
cols,seen=[],{}
for c in raw.iloc[hi]:
    n=re.sub(r"\\s+"," ",str(c).split("\\n")[0].strip().lower()); n={"call disposition (phase 1)":"call disposition"}.get(n,n)
    seen[n]=seen.get(n,0)+1; cols.append(n if seen[n]==1 else n+"#"+str(seen[n]))
t=raw.iloc[hi+1:].copy(); t.columns=cols
idc=next(x for x in IDS if x in t.columns)
t=t[t[idc].notna()&(t[idc].astype(str).str.strip()!="")].copy()
t["seller"]=t[idc].astype(str).str.strip()
t["cd"]=pd.to_datetime(t["date of calling"],errors="coerce"); t["o"]=[-x for x in range(len(t))]
t["d"]=t["call disposition"].astype(str).str.strip().str.lower().where(t["call disposition"].notna())
INT={"interested for onboarding","onboarding process wip","seller registration submitted","iris done"}
t["att"]=pd.to_numeric(t["attempted"],errors="coerce")
PR={"interested for onboarding":1,"onboarding process wip":2,"seller registration submitted":3,"iris done":4}
t["rk"]=t["d"].map(PR).fillna(0); t["w"]=False
for _,q in t[t["cd"].eq(t.groupby("seller")["cd"].transform("max"))].groupby("seller"):
    top=q.loc[q["o"].idxmax()]; t.at[(q.sort_values(["rk","o"]).index[-1] if top["rk"]>0 else top.name),"w"]=True
g=t.sort_values(["w","cd","o"],na_position="first",kind="stable").groupby("seller",sort=False)
m=g.last(); i=m["d"].isin(INT)|g["interested date"].min().notna(); a=g["att"].max()
# interest the pipeline takes from Sheet8 (tracker Interested Date blank) - see test_pipeline.py
pl={r["key"]:r for r in json.load(open("public/data/sellers.json",encoding="utf-8"))["rows"]}
i=i|pd.Series([bool(pl.get(k,{}).get("interested")) and pd.isna(m.at[k,"interested date"]) and not i[k] for k in m.index],index=m.index)
# outcomes classified on the Sort tab, and IRIS (from any row or Phase 2), are derived by the build and checked
# independently in test_pipeline.py: take them from sellers.json here so this file checks the metrics on top
d=pd.Series([(pl[k].get("disposition") or "").lower() or None if pl.get(k,{}).get("dispositionSource")=="sort" else m.at[k,"d"] for k in m.index],index=m.index)
i=i|d.isin(INT)|pd.Series([bool(pl.get(k,{}).get("iris")) for k in m.index],index=m.index)
a=a.where(a.notna(),m["cd"].notna().astype(int))
c=m["connectivity status"].astype(str).str.strip().str.lower().where(m["connectivity status"].notna())
cd=m["cd"].dt.strftime("%Y-%m-%d")
wk=(m["cd"]-pd.to_timedelta(m["cd"].dt.dayofweek,unit="D")).dt.strftime("%Y-%m-%d")
day=cd.value_counts().index[0]; week=wk.value_counts().index[0]
out={"allocated":len(m),"connected":int(c.eq("connected").sum()),"interested":int(i.sum()),
"notInterested":int((d.eq("not interested")&~i).sum()),"callbacks":int((d.eq("call back requested")&~i).sum()),
"registration":int(m["registration date"].notna().sum()),"attempts":int(a.sum()),
"day":{"date":day,"contacted":int((cd==day).sum()),"connected":int(((cd==day)&c.eq("connected")).sum()),"rnr":int(((cd==day)&(c.str.startswith("rnr").fillna(False)|d.str.startswith("rnr").fillna(False))).sum())},
"week":{"date":week,"contacted":int((wk==week).sum()),"attempts":int(a[wk==week].sum())},
"days":sorted(set(cd.dropna()))}
print(json.dumps(out))`;
const ref = JSON.parse(execFileSync(process.env.PYTHON ?? "python3", ["-I", "-c", py, xlsx], { encoding: "utf8" }));

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => { const ok = got === want; if (!ok) fails++; console.log(ok ? "PASS" : "FAIL", name, got, ok ? "" : `(expected ${want})`); };

const k = kpis(rows, OPEN);
eq("contacted = sellers (unique Seller IDs)", k.contacted, ref.allocated);
eq("meta.counts.sellers = all rows (pool)", meta.counts.sellers, allRows.length);
eq("meta.counts.attempted = attempted rows", meta.counts.attempted ?? rows.length, rows.length);
eq("pool-only rows are never counted as contacted", kpis(allRows, OPEN).contacted, k.contacted);
eq("Interested = Interested for Onboarding + IRIS Done", k.iob + k.iris, k.interested);
const deck = deckData(allRows, { asOf: "2026-12-16", start: "2026-12-10", businessDays: businessDays("2026-12-10", "2026-12-16"), team: [] });
const barSum = (l: { value: number }[]) => l.reduce((a, x) => a + x.value, 0);
eq("client deck: base / attempted / connected / interested / IRIS = dashboard", [deck.base, deck.attempted, deck.connected, deck.interested, deck.iris].join("/"), [allRows.length, rows.length, k.connected, k.iob, k.iris].join("/"));
eq("client deck: dispositions add up to attempted sellers", barSum(deck.dispositions), k.contacted);
eq("client deck: reasons add up to Not Interested", barSum(deck.niReasons), deck.notInterested);
eq("client deck: seller lists match the counts", `${deck.irisSellers.length}/${deck.interestedSellers.length}`, `${k.iris}/${k.iob}`);
eq("client deck: 10-16 Dec 2026 wording", `${deck.startText} | ${deck.daysLabel} | ${deck.daysText}`, "10th December, 2026 | BUSINESS DAYS TILL 16TH DECEMBER | 6 days");
if (meta.poolSource === "at") {
  const dq = JSON.parse(readFileSync("public/data/dq.json", "utf8")).issues, count0 = (c: string) => dq.find((i: { code: string }) => i.code === c)?.count ?? 0;
  eq("data quality: every list is complete", dq.every((i: { count: number; rows: unknown[] }) => i.rows.length === i.count), true);
  const rec = reconcileLive(allRows, meta, dq)!;
  eq("reconciliation: attempted + not attempted = pool", rec.attempted + rec.notAttempted, rec.pool);
  eq("reconciliation: status differences = data-quality report", rec.checks[0].differ + rec.checks[1].differ, count0("at_status_mismatch"));
  // flip two statuses and drop one seller from the AT file: each must be reported by its own check
  const y = allRows.find((s) => s.atStatus === "Attempted" && s.attempted !== false)!, n = allRows.find((s) => s.atStatus === "Not Attempted" && s.attempted === false)!;
  const x = allRows.find((s) => s !== y && s.atStatus === "Attempted" && s.attempted !== false)!;
  const changed = allRows.map((s): Seller => (s === y ? { ...s, atStatus: "Not Attempted" } : s === n ? { ...s, atStatus: "Attempted" } : s === x ? { ...s, atStatus: undefined } : s));
  const dq2 = [...dq.filter((i: { code: string }) => i.code !== "not_in_pool"), { code: "not_in_pool", severity: "warn", title: "", detail: "", count: count0("not_in_pool") + 1, rows: [] }];
  const bad = reconcileLive(changed, meta, dq2)!;
  eq("reconciliation: finds each kind of difference", bad.checks.slice(0, 3).map((c, i) => c.differ - rec.checks[i].differ).join("/") + ` ${bad.ok}`, "1/1/1 false");
  eq("reconciliation: a seller missing from the AT file is reported once", bad.differ - rec.differ, 3);
}
const cats = buAtBreakdown(allRows).flatMap((b) => b.cats), ats = atBreakdown(allRows);
const add = (l: number[]) => l.reduce((a, b) => a + b, 0);
eq("BU-AT table: seller entries add up to the AT table", add(cats.map((c) => c.attemptedEntries)), add(ats.map((r) => r.attemptedSellers)));
eq("BU-AT table: not attempted entries add up to the AT table", add(cats.map((c) => c.notAttemptedEntries)), add(ats.map((r) => r.notAttemptedSellers)));
eq("BU-AT table: AT counts add up to the AT table", add(cats.map((c) => c.attemptedCount + c.notAttemptedCount)), add(ats.map((r) => r.attemptedCount + r.notAttemptedCount)));
eq("BU-AT table: a seller appears once per category", cats.every((c) => new Set(c.attempted.map((s) => s.key)).size === c.attempted.length), true);
eq("connected", k.connected, ref.connected);
eq("interested", k.interested, ref.interested);
eq("notInterested", k.notInterested, ref.notInterested);
eq("callbacks", k.callbacks, ref.callbacks);
eq("registration >= tracker", k.registration >= ref.registration, true);
eq("attempts", k.attempts, ref.attempts);

const day = report(rows, "day", OPEN);
const dd = day.find((r) => r.period === ref.day.date)!;
eq(`day ${ref.day.date} contacted`, dd.contacted, ref.day.contacted);
eq(`day ${ref.day.date} connected`, dd.connected, ref.day.connected);
eq(`day ${ref.day.date} rnr`, dd.rnr, ref.day.rnr);
const activity = (r: ReturnType<typeof report>[number]) => r.contacted + r.interested + r.meetings + r.registrations + r.activations + r.uploads + r.goLive + r.attempts + r.liveOptions;
eq("empty days are left out", day.filter((r) => activity(r) === 0).length, 0);
const callDays = new Set<string>(ref.days);
const quiet = day.filter((r) => !callDays.has(r.period)).every((r) => r.contacted === 0);
eq("days without calls show no contacts", quiet, true);
const wk = report(rows, "week", OPEN);
const ww = wk.find((r) => r.period === ref.week.date)!;
eq(`week ${ref.week.date} contacted`, ww.contacted, ref.week.contacted);
eq(`week ${ref.week.date} attempts`, ww.attempts, ref.week.attempts);
const w23 = wk.find((r) => r.period === "2026-11-23");
if (w23) eq("week label", w23.label, "23–29 Nov");
eq("day/week/month totals agree (contacted)", [sumReport(day).contacted, sumReport(wk).contacted, sumReport(report(rows, "month", OPEN)).contacted].join("/"), `${k.contacted}/${k.contacted}/${k.contacted}`);
eq("day/week totals agree (interested)", sumReport(day).interested, sumReport(wk).interested);
eq("day total interested == KPI", sumReport(day).interested, k.interested);
const win = { from: ref.day.date, to: ref.day.date };
eq("window: contacted", count(rows, "contacted", win), report(rows, "day", win).reduce((x, r) => x + r.contacted, 0));
const pend = pendingOnboarding(rows, meta.dataAsOf);
eq("pending = interested not live", pend.length, k.interested - k.golive);
eq("stage counts cover outreach+onboarding sellers", stageCounts(rows).reduce((x, s) => x + s.value, 0), rows.filter((s) => s.stage).length);

// ---------------- Interested funnel
function sums(n: FunnelNode, path = n.label): number {
  let bad = 0;
  if (n.children.length) {
    const total = n.children.reduce((x, c) => x + c.sellers.length, 0);
    const keys = new Set(n.children.flatMap((c) => c.sellers.map((s) => s.key)));
    if (total !== n.sellers.length || keys.size !== n.sellers.length) { bad++; console.log("FAIL branches of", path, total, "!=", n.sellers.length); }
    for (const c of n.children) bad += sums(c, `${path} > ${c.label}`);
  }
  return bad;
}
const checkFunnel = (label: string, w: { from: string | null; to: string | null }) => {
  const F = interestFunnel(rows, w);
  eq(`funnel ${label}: every set of branches adds up to its parent`, sums(F), 0);
  eq(`funnel ${label}: base = Interested list`, F.sellers.length, list(rows, "interested", w).length);
  const B = interestedBlock(rows, w);
  eq(`funnel ${label}: scheduled = Meetings scheduled KPI`, F.children[0].sellers.length, B.meetings.length);
  return F;
};
const F = checkFunnel("open window", OPEN);
checkFunnel(`window ${ref.week.date}..`, { from: ref.week.date, to: null });
eq("meeting KPI uses the same rule", k.meetings, rows.filter(meetingScheduled).length);
const sched = F.children[0], ns = F.children[1];
const out = (l: string) => sched.children.find((c) => c.label === l)?.sellers.length ?? 0;
const finalShown = sched.children.find((c) => c.label === "SCP Submitted")!.children.length > 0;
eq("final-status level only when Final Phase Status is filled", finalShown, rows.some((s) => s.interested && s.finalStatus));
// Synthetic: fill Final Phase Status (incl. a blank and an unknown value) on SCP-submitted sellers; the level must appear and add up.
const FILL = ["Cataloge WIP", "L1 Rejected - Sent Back to Seller", "Options LIVE on Myntra", undefined, "all qcs passed - system processing", "Something new"];
let n = 0;
const filled = rows.map((s) => (s.interested && s.scp === "Done" ? { ...s, finalStatus: FILL[n++ % FILL.length] } : s));
const FF = interestFunnel(filled, OPEN);
eq("synthetic final status: branches add up", sums(FF), 0);
const sub = FF.children[0].children.find((c) => c.label === "SCP Submitted")!;
eq("synthetic final status: groups", sub.children.filter((c) => c.sellers.length).map((c) => c.label).join(","), n ? "Approval,Catalogue,QC,Live,Other,Final status not updated" : "");
eq("synthetic final status: case-insensitive match to the dropdown string", sub.children.find((c) => c.label === "QC")?.children.find((c) => c.sellers.length)?.label, n > 4 ? "All QCs Passed - System Processing" : undefined);
console.log("funnel", JSON.stringify({ interested: F.sellers.length, scheduled: sched.sellers.length, notScheduled: ns.sellers.length, scpSubmitted: out("SCP Submitted"), notYetSubmitted: out("Not yet submitted"),
  reasons: Object.fromEntries(ns.children.filter((c) => c.sellers.length).map((c) => [c.label, c.sellers.length])) }));
if (process.env.EXPECT_FUNNEL) {
  const [i, s, n, sub, notYet] = process.env.EXPECT_FUNNEL.split(",").map(Number);
  eq("funnel: Interested", F.sellers.length, i);
  eq("funnel: Scheduled", sched.sellers.length, s);
  eq("funnel: Not scheduled", ns.sellers.length, n);
  eq("funnel: SCP Submitted", out("SCP Submitted"), sub);
  eq("funnel: Not yet submitted", out("Not yet submitted"), notYet);
}
console.log("disposition tally", JSON.stringify(tally(rows, (s) => s.disposition)));
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
