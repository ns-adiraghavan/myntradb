// Browser-side check of an uploaded workbook, BEFORE anything is committed.
// Uses the same schema.json as the pipeline so the two never drift apart.
import * as XLSX from "xlsx";
import schema from "./schema.json";

type Spec = Record<string, { field: string; required?: boolean; type?: string; aliases?: string[] }>;
const norm = (h: unknown) => String(h ?? "").replace(/ /g, " ").split("\n")[0].toLowerCase().replace(/\s+/g, " ").trim();
const blank = (v: unknown) => v == null || String(v).trim() === "";
const slug = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export interface Check {
  errors: string[]; warnings: string[];
  summary?: { rows: number; sellers: number; mergedSellers: number; uniqueIds: number; sharedIds: number; callRange: [string, string] | null; calendarRows: number; masterRows: number; poolRows: number; sheets: string[] };
}

/** Header -> column index, keyed by the schema's canonical header (aliases resolved; a repeated header gets '#2'). */
function table(wb: XLSX.WorkBook, names: string[], spec: Spec, idHeader: string) {
  const sheetName = names.map((x) => wb.SheetNames.find((n) => x.toLowerCase() === n.trim().toLowerCase())).find(Boolean);
  if (!sheetName) return null;
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: null });
  const hi = aoa.slice(0, 25).findIndex((r) => r.some((c) => norm(c) === idHeader));
  if (hi < 0) return { sheetName, headerRow: -1, cols: new Map<string, number>(), rows: [] as unknown[][], idHeader };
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
  return { sheetName, headerRow: hi, cols, rows: aoa.slice(hi + 1), idHeader };
}
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

export async function checkWorkbook(file: File, currentRows?: number): Promise<Check> {
  const out: Check = { errors: [], warnings: [] };
  if (!/\.xlsx?$/i.test(file.name)) { out.errors.push("Please choose an Excel file (.xlsx)."); return out; }
  let wb: XLSX.WorkBook;
  try { wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true }); } catch { out.errors.push("This file could not be opened as an Excel workbook."); return out; }

  const found: Record<string, ReturnType<typeof table>> = {};
  for (const [key, sh] of Object.entries(schema.sheets)) {
    const spec = (schema as unknown as Record<string, Spec>)[key];
    const t = table(wb, sh.names, spec, (sh as { idHeader?: string }).idHeader ?? schema.idHeader);
    found[key] = t;
    // Sheet8 and the pool sheet are optional: their absence is not worth a warning.
    if (!t) { if (sh.required) out.errors.push(`Missing sheet: "${sh.names[0]}".`); continue; }
    if (t.headerRow < 0) { (sh.required ? out.errors : out.warnings).push(`Sheet "${t.sheetName}": could not find the header row (a column called "${titleCase(t.idHeader)}").`); if (!sh.required) found[key] = null; continue; }
    const missing = Object.entries(spec).filter(([k, v]) => v.required && !t.cols.has(k)).map(([k]) => k);
    if (missing.length) {
      const msg = `Sheet "${t.sheetName}" is missing column(s): ${missing.map((m) => `"${m}"`).join(", ")}.`;
      (sh.required ? out.errors : out.warnings).push(msg);
    }
    const softMissing = Object.entries(spec).filter(([k, v]) => !v.required && !t.cols.has(k) && !k.endsWith("#2")).map(([k]) => k);
    if (sh.required && softMissing.length && key === "tracker") out.warnings.push(`Tracker has no "${softMissing.slice(0, 6).join('", "')}"${softMissing.length > 6 ? ` and ${softMissing.length - 6} more` : ""} column - those fields will be blank.`);
  }
  if (out.errors.length) return out;

  const tr = found.tracker!;
  const idc = tr.cols.get(schema.idHeader)!, dc = tr.cols.get("date of calling")!, bc = tr.cols.get("brand name")!;
  const rows = tr.rows.filter((r) => !blank(r[idc]));
  // One seller = one Seller ID (same rule as the pipeline and the workbook's Sort tab); each row is a call, merged there.
  const sellerRows = new Map<string, number>();
  const brandsById = new Map<string, Set<string>>();
  for (const r of rows) {
    const id = String(r[idc]).trim(), b = slug(r[bc]);
    sellerRows.set(id, (sellerRows.get(id) ?? 0) + 1);
    if (!brandsById.has(id)) brandsById.set(id, new Set());
    if (b) brandsById.get(id)!.add(b);
  }
  const counts = brandsById;
  const sharedIds = [...brandsById.values()].filter((s) => s.size > 1).length;
  const mergedSellers = [...sellerRows.values()].filter((n) => n > 1).length;
  const toIso = (v: unknown): string => { if (v instanceof Date && !isNaN(+v)) return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10); if (typeof v === "number" && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); const t = String(v ?? "").trim(); const m = t.match(/^(\d{4}-\d{2}-\d{2})/); if (m) return m[1]; const q = Date.parse(t + " UTC"); return isNaN(q) ? "" : new Date(q).toISOString().slice(0, 10); };
  const dates = rows.map((r) => toIso(r[dc])).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const nCal = found.calendar!.rows.filter((r) => !blank(r[found.calendar!.cols.get(schema.idHeader)!])).length;
  const nMst = found.master ? found.master.rows.filter((r) => !blank(r[found.master!.cols.get(schema.idHeader)!])).length : 0;
  const nPool = found.pool ? found.pool.rows.filter((r) => !blank(r[found.pool!.cols.get(found.pool!.idHeader)!])).length : 0;
  out.summary = { rows: rows.length, sellers: sellerRows.size, mergedSellers, uniqueIds: counts.size, sharedIds, callRange: dates.length ? [dates[0], dates[dates.length - 1]] : null, calendarRows: nCal, masterRows: nMst, poolRows: nPool, sheets: Object.values(found).filter(Boolean).map((t) => t!.sheetName) };
  if (!rows.length) out.errors.push("The Seller Pool Tracker has no seller rows.");
  const n = sellerRows.size;
  if (currentRows && n < currentRows * 0.9) out.warnings.push(`This file has ${n.toLocaleString("en-IN")} sellers, ${Math.round((1 - n / currentRows) * 100)}% fewer than the live data (${currentRows.toLocaleString("en-IN")}). Make sure it is the full, cumulative workbook.`);
  if (mergedSellers) out.warnings.push(`${mergedSellers} seller(s) were called more than once. Each Seller ID becomes one seller record showing its latest call (see Data quality).`);
  if (sharedIds) out.warnings.push(`${sharedIds} Seller ID(s) are logged with more than one brand name. Each is still counted once, with the latest call's brand (see Data quality).`);
  if (!dates.length) out.warnings.push('No readable "Date of calling" values were found; date-wise views will be empty.');
  return out;
}
