// How the two uploaded files (AT status file and Seller Pool Master) agree, worked out from the live data.
import type { DqIssue, Meta, Seller } from "./types";

/** `code` = the data-quality issue that lists the sellers behind a difference */
export interface RecCheck { label: string; checked: number; differ: number; code: string }
export interface LiveReconciliation { ok: boolean; pool: number; attempted: number; notAttempted: number; differ: number; checks: RecCheck[] }

/** null when the live data has no AT file: there is nothing to reconcile */
export function reconcileLive(rows: Seller[], meta: Meta | null, issues: DqIssue[] | null): LiveReconciliation | null {
  if (meta?.poolSource !== "at" || !issues) return null;
  const n = (code: string) => issues.find((i) => i.code === code)?.count ?? 0;
  const called = rows.filter((s) => s.attempted !== false), notCalled = rows.length - called.length;
  const yes = rows.filter((s) => s.atStatus === "Attempted"), no = rows.filter((s) => s.atStatus === "Not Attempted");
  const missing = n("not_in_pool"), inFile = rows.length - missing, noStatus = inFile - yes.length - no.length;
  const checks: RecCheck[] = [
    { label: "Marked Attempted in the AT file: has calls in the Master", checked: yes.length, differ: yes.filter((s) => s.attempted === false).length, code: "at_status_mismatch" },
    { label: "Marked Not Attempted in the AT file: has no calls in the Master", checked: no.length, differ: no.filter((s) => s.attempted !== false).length, code: "at_status_mismatch" },
    { label: "Called in the Master: is listed in the AT file", checked: called.length, differ: missing, code: "not_in_pool" },
  ];
  if (noStatus > 0) checks.push({ label: "Listed in the AT file: has an Attempted / Not Attempted status", checked: inFile, differ: noStatus, code: "" });
  if (meta.sheets?.pool) checks.push({ label: "Lead group is the same in both files", checked: inFile, differ: n("at_vs_lead_group"), code: "at_vs_lead_group" });
  const differ = checks.reduce((a, c) => a + c.differ, 0);
  return { ok: differ === 0, pool: rows.length, attempted: called.length, notAttempted: notCalled, differ, checks };
}
