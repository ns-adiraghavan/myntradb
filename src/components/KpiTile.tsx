import type { ReactNode } from "react";
import { Info } from "./ui";

export function Kpi({ label, value, sub, onClick, help, slot }: { slot?: string; label: string; value: ReactNode; sub?: ReactNode; onClick?: () => void; help?: string }) {
  const inner = (
    <>
      <div className="l"><span>{label}</span>{help && <Info text={help} />}</div>
      <div className="v">{value}</div>
      <div className="s">{sub}</div>
    </>
  );
  return onClick ? <button className={`kpi ${slot ?? ""}`} onClick={onClick} title="Click to see the sellers behind this number">{inner}</button> : <div className={`kpi ${slot ?? ""}`}>{inner}</div>;
}
