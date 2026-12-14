import { useMemo, useState, type ReactNode } from "react";
import { downloadXlsx } from "../lib/download";

export interface Col<T> {
  key: string; label: string; title?: string; align?: "r";
  value: (r: T) => string | number | null | undefined;
  render?: (r: T) => ReactNode;
  noExport?: boolean;
}
interface Props<T> {
  cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void;
  pageSize?: number; exportName?: string; rowClass?: (r: T) => string | undefined;
  totals?: Record<string, ReactNode>; compact?: boolean; empty?: string; search?: boolean; maxHeight?: number; defaultSort?: { key: string; dir: 1 | -1 };
}
const cmp = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true }));

export default function DataTable<T>({ cols, rows, rowKey, onRowClick, pageSize = 25, exportName, rowClass, totals, compact, empty, search, maxHeight, defaultSort }: Props<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(defaultSort ?? null);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");

  const shown = useMemo(() => {
    let r = rows;
    const needle = q.trim().toLowerCase();
    if (needle) r = r.filter((x) => cols.some((c) => String(c.value(x) ?? "").toLowerCase().includes(needle)));
    if (sort) {
      const c = cols.find((c) => c.key === sort.key);
      if (c) r = [...r].sort((a, b) => {
        const va = c.value(a), vb = c.value(b);
        if (va == null || va === "") return 1;
        if (vb == null || vb === "") return -1;
        return cmp(va, vb) * sort.dir;
      });
    }
    return r;
  }, [rows, q, sort, cols]);

  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const p = Math.min(page, pages - 1);
  const slice = shown.slice(p * pageSize, p * pageSize + pageSize);

  return (
    <div>
      {(search || exportName) && (
        <div style={{ display: "flex", gap: 8, marginBottom: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
          {search ? <div className="field" style={{ minWidth: 220 }}><input className="plain" placeholder="Search this table…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Search table" /></div> : <span />}
          {exportName && (
            <button className="btn sm" disabled={!shown.length} onClick={() => downloadXlsx(exportName, [{ name: exportName.slice(0, 28), columns: cols.filter((c) => !c.noExport).map((c) => ({ label: c.label, value: c.value })), rows: shown }])}>
              ⬇ Download Excel
            </button>
          )}
        </div>
      )}
      <div className="tbl-wrap" style={maxHeight ? { maxHeight } : undefined}>
        <table className={compact ? "t compact" : "t"}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.key} className={c.align === "r" ? "r" : ""} title={c.title} onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}>
                  {c.label}{sort?.key === c.key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((r) => (
              <tr key={rowKey(r)} className={`${onRowClick ? "click" : ""} ${rowClass?.(r) ?? ""}`} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {cols.map((c) => <td key={c.key} className={c.align === "r" ? "r num" : ""} title={compact ? String(c.value(r) ?? "") : undefined}>{c.render ? c.render(r) : (c.value(r) ?? <span className="muted">–</span>)}</td>)}
              </tr>
            ))}
            {!slice.length && <tr><td colSpan={cols.length} style={{ textAlign: "center", padding: 24, color: "var(--ink-3)" }}>{empty ?? "No rows to show."}</td></tr>}
          </tbody>
          {totals && <tfoot><tr>{cols.map((c) => <td key={c.key} className={c.align === "r" ? "r num" : ""}>{totals[c.key] ?? ""}</td>)}</tr></tfoot>}
        </table>
      </div>
      <div className="tbl-foot">
        <span>{shown.length.toLocaleString("en-IN")} row{shown.length === 1 ? "" : "s"}{q && shown.length !== rows.length ? ` (of ${rows.length.toLocaleString("en-IN")})` : ""}</span>
        {pages > 1 && (
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button className="btn sm" disabled={p === 0} onClick={() => setPage(p - 1)}>‹ Prev</button>
            <span>Page {p + 1} of {pages}</span>
            <button className="btn sm" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next ›</button>
          </span>
        )}
      </div>
    </div>
  );
}
