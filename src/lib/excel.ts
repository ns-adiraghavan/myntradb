// Browser-side check of uploaded workbooks, BEFORE anything is committed.
// Uses the same schema.json as the pipeline so the two never drift apart.
//   checkWorkbook   - the Seller Pool Master (tracker + calendar + optional sheets + Sort tab)
//   checkAtWorkbook - the AT status bifurcation file (optional second upload)
//   reconcile       - the two against each other (or the AT file against the live data)
import * as XLSX from "xlsx";
import schema from "./schema.json";

type Spec = Record<string, { field: string; required?: boolean; type?: string; aliases?: string[] }>;
const norm = (h: unknown) => String(h ?? "").replace(/ /g, " ").split("\n")[0].toLowerCase().replace(/\s+/g, " ").trim();
const blank = (v: unknown) => v == null || String(v).trim() === "" || String(v).trim().startsWith("#");
const slug = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const str = (v: unknown) => String(v ?? "").trim();
const ids = (h: string | string[]) => (Array.isArray(h) ? h : [h]);

export interface Check {
  errors: string[]; warnings: string[];
  summary?: {
    rows: number; sellers: number; mergedSellers: number; uniqueIds: number; sharedIds: number; callRange: [string, string] | null;
    calendarRows: number; masterRows: number; poolRows: number; sheets: string[];
    sort: { cutoff: string | null; classified: number; withReason: number } | null;
  };
  /** Seller IDs on the tracker (used by reconcile). */
  ids?: Set<string>;
}
export interface AtCheck {
  errors: string[]; warnings: string[];
  summary?: { sheet: string; sellers: number; attempted: number; notAttempted: number; withAts: number; groups: [string, number, number][] };
  /** Seller ID -> Status ("Attempted" / "Not Attempted" / as typed). */
  status?: Map<string, string>;
}

/** Header -> column index, keyed by the schema's canonical header (aliases resolved; a repeated header gets '#2'). */
function table(wb: XLSX.WorkBook, names: string[], spec: Spec, idHeader: string | string[], anySheet = false) {
  const want = ids(idHeader);
  const named = names.map((x) => wb.SheetNames.find((n) => x.toLowerCase() === n.trim().toLowerCase())).find(Boolean);
  const candidates = named ? [named] : anySheet ? wb.SheetNames : [];
  for (const sheetName of candidates) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: null });
    const hi = aoa.slice(0, 25).findIndex((r) => r.some((c) => want.includes(norm(c))));
    if (hi < 0) { if (named) return { sheetName, headerRow: -1, cols: new Map<string, number>(), rows: [] as unknown[][], idHeader: want[0] }; continue; }
    const alias = new Map<string, string>();
    for (const [k, v] of Object.entries(spec)) { alias.set(k, k); for (const a of v.aliases ?? []) alias.set(a, k); }
    const seen: Record<string, number> = {};
    const cols = new Map<string, number>();
    aoa[hi].forEach((c, j) => {
      if (blank(c)) return;
      const n = norm(c); seen[n] = (seen[n] ?? 0) + 1;
      const raw = seen[n] === 1 ? n : `${n}#${seen[n]}`;
      const key = alias.get(raw) ?? raw;
      if (!cols.has(key)) cols.set(key, j);
    });
    return { sheetName, headerRow: hi, cols, rows: aoa.slice(hi + 1), idHeader: want[0] };
  }
  return null;
}
type Table = NonNullable<ReturnType<typeof table>>;
/** Column of a field: when several spec keys feed it, the first listed in the schema wins (same rule as the pipeline). */
const fieldCol = (t: Table, spec: Spec, field: string) => Object.entries(spec).filter(([, v]) => v.field === field).map(([k]) => t.cols.get(k)).find((j) => j !== undefined);
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
const toIso = (v: unknown): string => {
  if (v instanceof Date && !isNaN(+v)) return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);
  if (typeof v === "number" && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const t = String(v ?? "").trim(); const m = t.match(/^(\d{4}-\d{2}-\d{2})/); if (m) return m[1];
  const q = Date.parse(t + " UTC"); return isNaN(q) ? "" : new Date(q).toISOString().slice(0, 10);
};
async function open(file: File): Promise<XLSX.WorkBook | string> {
  if (!/\.xlsx?$|\.xlsm$/i.test(file.name)) return "Please choose an Excel file (.xlsx).";
  try { return XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true }); } catch { return "This file could not be opened as an Excel workbook."; }
}

/** The master's Sort tab: cut-off date (latest Date of calling in its source block) and the classification block size. */
function sortSummary(wb: XLSX.WorkBook) {
  const sp = schema.sort;
  const name = wb.SheetNames.find((n) => sp.names.some((x) => x.toLowerCase() === n.trim().toLowerCase()));
  if (!name) return null;
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null });
  const hi = aoa.slice(0, 5).findIndex((r) => r.some((c) => norm(c) === sp.latestHeader));
  if (hi < 0) return null;
  const hdr = aoa[hi].map(norm);
  const lat = hdr.indexOf(sp.latestHeader);
  let idc = -1; for (let k = lat - 1; k >= 0; k--) if (hdr[k] === sp.idHeader) { idc = k; break; }
  const rsn = hdr.findIndex((h, k) => k > lat && h === sp.reasonHeader);
  const dt = hdr.findIndex((h, k) => k < lat && h === sp.sourceDateHeader);
  const body = aoa.slice(hi + 1);
  const seen = new Set<string>(); let withReason = 0;
  for (const r of body) { const i = idc >= 0 ? str(r[idc]) : ""; if (!i || blank(i) || seen.has(i)) continue; seen.add(i); if (rsn >= 0 && !blank(r[rsn])) withReason++; }
  const dates = dt >= 0 ? body.map((r) => toIso(r[dt])).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort() : [];
  return { cutoff: dates.length ? dates[dates.length - 1] : null, classified: seen.size, withReason };
}

export async function checkWorkbook(file: File, currentRows?: number): Promise<Check> {
  const out: Check = { errors: [], warnings: [] };
  const wb = await open(file);
  if (typeof wb === "string") { out.errors.push(wb); return out; }

  const found: Record<string, ReturnType<typeof table>> = {};
  for (const [key, sh] of Object.entries(schema.sheets)) {
    const spec = (schema as unknown as Record<string, Spec>)[key];
    const t = table(wb, sh.names, spec, (sh as { idHeader?: string | string[] }).idHeader ?? schema.idHeader);
    found[key] = t;
    // Sheet8 and the pool sheet are optional: their absence is not worth a warning.
    if (!t) { if (sh.required) out.errors.push(`Missing sheet: "${sh.names.join('" or "')}".`); continue; }
    if (t.headerRow < 0) { (sh.required ? out.errors : out.warnings).push(`Sheet "${t.sheetName}": could not find the header row (a column called "${titleCase(t.idHeader)}").`); if (!sh.required) found[key] = null; continue; }
    const fields = new Set(Object.entries(spec).filter(([k]) => t.cols.has(k)).map(([, v]) => v.field));
    const missing = Object.entries(spec).filter(([, v]) => v.required && !fields.has(v.field)).map(([k]) => k);
    if (missing.length) {
      const msg = `Sheet "${t.sheetName}" is missing column(s): ${missing.map((m) => `"${m}"`).join(", ")}.`;
      (sh.required ? out.errors : out.warnings).push(msg);
    }
    const softMissing = Object.entries(spec).filter(([k, v]) => !v.required && !fields.has(v.field) && !k.endsWith("#2")).map(([k]) => k);
    if (sh.required && softMissing.length && key === "tracker") out.warnings.push(`Tracker has no "${softMissing.slice(0, 6).join('", "')}"${softMissing.length > 6 ? ` and ${softMissing.length - 6} more` : ""} column - those fields will be blank.`);
  }
  if (out.errors.length) return out;

  const tspec = (schema as unknown as Record<string, Spec>).tracker;
  const tr = found.tracker!;
  const idc = fieldCol(tr, tspec, "id")!, dc = fieldCol(tr, tspec, "callDate")!, bc = fieldCol(tr, tspec, "brand")!;
  const rows = tr.rows.filter((r) => !blank(r[idc]));
  // One seller = one Seller ID (same rule as the pipeline and the workbook's Sort tab); each row is a call, merged there.
  const sellerRows = new Map<string, number>();
  const brandsById = new Map<string, Set<string>>();
  for (const r of rows) {
    const id = str(r[idc]), b = slug(r[bc]);
    sellerRows.set(id, (sellerRows.get(id) ?? 0) + 1);
    if (!brandsById.has(id)) brandsById.set(id, new Set());
    if (b) brandsById.get(id)!.add(b);
  }
  const sharedIds = [...brandsById.values()].filter((s) => s.size > 1).length;
  const mergedSellers = [...sellerRows.values()].filter((n) => n > 1).length;
  const dates = rows.map((r) => toIso(r[dc])).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const cnt = (t: ReturnType<typeof table>, key: string) => {
    if (!t) return 0;
    const spec = (schema as unknown as Record<string, Spec>)[key];
    const c = fieldCol(t, spec, "id");
    return c === undefined ? 0 : t.rows.filter((r) => !blank(r[c])).length;
  };
  const sort = sortSummary(wb);
  out.summary = {
    rows: rows.length, sellers: sellerRows.size, mergedSellers, uniqueIds: brandsById.size, sharedIds,
    callRange: dates.length ? [dates[0], dates[dates.length - 1]] : null,
    calendarRows: cnt(found.calendar, "calendar"), masterRows: cnt(found.master, "master"), poolRows: cnt(found.pool, "pool"),
    sheets: [...Object.values(found).filter(Boolean).map((t) => t!.sheetName), ...(sort ? ["Sort"] : [])], sort,
  };
  out.ids = new Set(sellerRows.keys());
  if (!rows.length) out.errors.push("The Seller Pool Tracker has no seller rows.");
  const n = sellerRows.size;
  if (currentRows && n < currentRows * 0.9) out.warnings.push(`This file has ${n.toLocaleString("en-IN")} called sellers, ${Math.round((1 - n / currentRows) * 100)}% fewer than the live data (${currentRows.toLocaleString("en-IN")}). Make sure it is the full, cumulative workbook.`);
  if (mergedSellers) out.warnings.push(`${mergedSellers} seller(s) were called more than once. Each Seller ID becomes one seller record showing its latest call (see Data quality).`);
  if (sharedIds) out.warnings.push(`${sharedIds} Seller ID(s) are logged with more than one brand name. Each is still counted once, with the latest call's brand (see Data quality).`);
  if (!dates.length) out.warnings.push('No readable "Date of calling" values were found; date-wise views will be empty.');
  if (!sort) out.warnings.push('No Sort tab with a "Latest Call Disposition" column: dispositions and Not Interested reasons come from the tracker rows only.');
  else if (sort.cutoff && dates.length && sort.cutoff < dates[dates.length - 1]) out.warnings.push(`The Sort tab runs to ${sort.cutoff}; the tracker has calls up to ${dates[dates.length - 1]}. Sellers called after ${sort.cutoff} use the tracker's latest call until the Sort tab is refreshed.`);
  return out;
}

export async function checkAtWorkbook(file: File): Promise<AtCheck> {
  const out: AtCheck = { errors: [], warnings: [] };
  const wb = await open(file);
  if (typeof wb === "string") { out.errors.push(wb); return out; }
  const spec = schema.atFile.columns as Spec;
  const t = table(wb, schema.atFile.names, spec, schema.atFile.idHeader, true);
  if (!t || t.headerRow < 0) { out.errors.push('No sheet with an "Internal Seller ID" column was found.'); return out; }
  const missing = Object.entries(spec).filter(([k, v]) => v.required && !t.cols.has(k)).map(([k]) => `"${titleCase(k)}"`);
  if (missing.length) { out.errors.push(`Sheet "${t.sheetName}" is missing column(s): ${missing.join(", ")}.`); return out; }
  const ic = t.cols.get("internal seller id")!, sc = t.cols.get("status")!, gc = t.cols.get("group"), ac = t.cols.get("targeted at details");
  const status = new Map<string, string>();
  const groups = new Map<string, [number, number]>();
  let withAts = 0, dup = 0;
  for (const r of t.rows) {
    if (blank(r[ic])) continue;
    const id = str(r[ic]);
    if (status.has(id)) { dup++; continue; }
    const st = slug(r[sc]).startsWith("not") ? "Not Attempted" : slug(r[sc]) === "attempted" ? "Attempted" : str(r[sc]);
    status.set(id, st);
    const g = gc !== undefined && !blank(r[gc]) ? str(r[gc]) : "No group";
    const cur = groups.get(g) ?? [0, 0];
    cur[st === "Attempted" ? 0 : 1]++;
    groups.set(g, cur);
    if (ac !== undefined && /:\s*\d/.test(str(r[ac]))) withAts++;
  }
  if (!status.size) out.errors.push(`Sheet "${t.sheetName}" has no seller rows.`);
  if (dup) out.warnings.push(`${dup} Seller ID(s) appear more than once; the first row is used.`);
  const odd = [...status.values()].filter((s) => s !== "Attempted" && s !== "Not Attempted").length;
  if (odd) out.warnings.push(`${odd} row(s) have a Status other than Attempted / Not Attempted.`);
  if (ac === undefined) out.warnings.push('No "Targeted AT Details" column: AT-level views will be empty.');
  const att = [...status.values()].filter((s) => s === "Attempted").length;
  out.summary = { sheet: t.sheetName, sellers: status.size, attempted: att, notAttempted: status.size - att, withAts, groups: [...groups].map(([g, [a, n]]) => [g, a, n]) };
  out.status = status;
  return out;
}

/** The AT file's Attempted status vs the tracker's Seller IDs (from the master being uploaded, or the live data). */
export function reconcile(at: AtCheck, trackerIds: Set<string>) {
  const st = at.status ?? new Map<string, string>();
  const attemptedNoCalls = [...st].filter(([i, s]) => s === "Attempted" && !trackerIds.has(i)).map(([i]) => i);
  const calledNotAttempted = [...st].filter(([i, s]) => s !== "Attempted" && trackerIds.has(i)).map(([i]) => i);
  const notInPool = [...trackerIds].filter((i) => !st.has(i));
  return { attemptedNoCalls, calledNotAttempted, notInPool, ok: !attemptedNoCalls.length && !calledNotAttempted.length && !notInPool.length };
}
