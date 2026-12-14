import * as XLSX from "xlsx";

export interface XCol<T> { label: string; value: (r: T) => string | number | boolean | null | undefined }
export function downloadXlsx<T>(filename: string, sheets: { name: string; columns: XCol<T>[]; rows: T[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const aoa = [sh.columns.map((c) => c.label), ...sh.rows.map((r) => sh.columns.map((c) => c.value(r) ?? ""))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = sh.columns.map((c, i) => ({ wch: Math.min(48, Math.max(c.label.length + 2, ...aoa.slice(1, 60).map((r) => String(r[i] ?? "").length + 1))) }));
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31).replace(/[\\/?*[\]:]/g, " "));
  }
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filename}-${stamp}.xlsx`);
}
