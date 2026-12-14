import { useMemo } from "react";
import { Card, SectionTitle } from "../components/ui";
import { Kpi } from "../components/KpiTile";
import { HBars } from "../components/Charts";
import DataTable from "../components/DataTable";
import { useUi } from "../components/UiContext";
import { CATALOG_BUCKETS, INVENTORY_BUCKETS, bucketize, tally } from "../data/metrics";
import { num } from "../lib/format";
import { sellerColumns, type TabProps } from "./columns";

const median = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export default function Competitor({ rows }: TabProps) {
  const ui = useUi();
  const C = sellerColumns(ui);
  const comp = useMemo(() => rows.filter((s) => s.competitor || s.compCatalog != null || s.compInventory != null), [rows]);
  const cats = useMemo(() => tally(rows, (s) => s.category), [rows]);
  const medCat = median(comp.map((s) => s.compCatalog).filter((x): x is number => x != null));
  const medInv = median(comp.map((s) => s.compInventory).filter((x): x is number => x != null));
  const inBucket = (field: "compCatalog" | "compInventory", b: [string, number, number][]) => (name: string) => {
    const x = b.find((y) => y[0] === name)!;
    ui.openDrill(`${field === "compCatalog" ? "Catalogue size" : "Inventory per option"}: ${name}`, comp.filter((s) => { const v = s[field]; return v != null && v >= x[1] && v < x[2] + 1; }));
  };
  const hasMyntraInv = rows.some((s) => s.myntraInventory != null), hasPrice = rows.some((s) => s.priceBracket);
  return (
    <div>
      <div className="kpis">
        <Kpi label="Sellers with competitor data" value={num(comp.length)} onClick={() => ui.openDrill("Sellers with competitor data", comp)} />
        <Kpi label="Median competitor catalogue" value={medCat == null ? "–" : num(medCat)} sub="Options per seller" />
        <Kpi label="Median inventory per option" value={medInv == null ? "–" : num(medInv)} sub="Units, competitor platform" />
        <Kpi label="Categories covered" value={num(cats.length)} sub={`${num(cats.reduce((a, c) => a + c.value, 0))} sellers categorised`} />
      </div>
      <SectionTitle title="Presence and catalogue strength" sub="Sellers with a captured competitor profile" />
      <div className="grid g3">
        <Card title="Competitor platform"><HBars data={tally(comp, (s) => s.competitor, undefined, "Not captured")} total={comp.length} onPick={(n) => ui.openDrill(`Competitor: ${n}`, comp.filter((s) => (s.competitor ?? "Not captured") === n))} /></Card>
        <Card title="Competitor catalogue size" sub="Options on the competitor platform"><HBars data={bucketize(comp.map((s) => s.compCatalog), CATALOG_BUCKETS)} onPick={inBucket("compCatalog", CATALOG_BUCKETS)} /></Card>
        <Card title="Competitor inventory" sub="Units per option"><HBars data={bucketize(comp.map((s) => s.compInventory), INVENTORY_BUCKETS)} onPick={inBucket("compInventory", INVENTORY_BUCKETS)} /></Card>
        <Card title="Category-wise seller count" sub="Master category"><HBars data={cats} onPick={(n) => ui.openDrill(`Category: ${n}`, rows.filter((s) => s.category === n))} /></Card>
        <Card title="Margin"><HBars data={tally(comp, (s) => s.margin, undefined, "Not captured")} /></Card>
        <Card title="Listing price bracket & Myntra inventory">
          {hasPrice ? <HBars data={tally(comp, (s) => s.priceBracket, undefined, "Not captured")} /> : <div className="callout info">Listing price bracket is not captured in the current workbook.</div>}
          {!hasMyntraInv && <div className="callout info" style={{ marginTop: 10 }}>Myntra inventory is not captured yet; it will appear here once the team fills it in.</div>}
        </Card>
      </div>
      <SectionTitle title="Competitor benchmarking" sub="Myntra inventory is shown only where captured" />
      <Card>
        <DataTable cols={[C.id, C.brand, C.compBrand, C.category, C.competitor, C.compCatalog, C.compInventory, C.myntraInventory, C.margin, C.priceBracket, C.compLink]} rows={comp} rowKey={(s) => s.key} onRowClick={ui.openSeller} pageSize={25} search compact exportName="myntra-competitor-benchmarking" />
      </Card>
    </div>
  );
}
