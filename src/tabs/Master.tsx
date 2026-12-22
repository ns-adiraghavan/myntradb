import { useMemo } from "react";
import { Card } from "../components/ui";
import DataTable from "../components/DataTable";
import { useUi } from "../components/UiContext";
import { pendingOnboarding, touched } from "../data/metrics";
import { sellerColumns, type TabProps } from "./columns";

export default function Master({ rows, win, meta }: TabProps) {
  const ui = useUi();
  const C = sellerColumns(ui);
  const list = useMemo(() => touched(rows, win), [rows, win]);
  const days = useMemo(() => new Map(pendingOnboarding(list, meta.dataAsOf).map((p) => [p.seller.key, p.days ?? 0])), [list, meta]);
  const cols = [C.id, C.brand, C.sellerName, C.pool, C.group, ...(ui.canViewContacts ? [C.email, C.phone] : []), C.category, C.callDate, C.disposition, C.niReason, C.existing, C.competitor, C.compCatalog, C.compInventory, C.myntraInventory,
    C.stage, C.priority, C.interestedDate, C.regDate, C.activationDate, C.uploadDate, C.goLiveDate, C.liveOptions, C.remarks];
  return (
    <Card title="Master seller database" sub={`One consolidated view of the seller pool (attempted and not attempted), calling tracker, interested calendar and onboarding sheet.${ui.canViewContacts ? "" : "Contact details are visible only to authorised users. "}Rows with a coloured edge have a pending onboarding step (amber 3+ days, red 7+ days).`}>
      <DataTable cols={cols} rows={list} rowKey={(s) => s.key} onRowClick={ui.openSeller} pageSize={50} search exportName="myntra-master-seller-database" maxHeight={640}
        rowClass={(s) => { const d = days.get(s.key); return d == null ? undefined : d >= 7 ? "red" : d >= 3 ? "amber" : undefined; }} />
    </Card>
  );
}
