import type { SessionUser } from "../auth";
import type { Meta } from "../data/types";
import { ago, fmtDate, fmtDateTime } from "../lib/format";

export default function Header({ user, meta, adminView, onToggleAdmin, onRefresh, onSignOut, refreshing }: { user: SessionUser; meta: Meta | null; adminView: boolean; onToggleAdmin: () => void; onRefresh: () => void; onSignOut: () => void; refreshing: boolean }) {
  return (
    <header className="hdr">
      <div className="brand">
        <img src="/netscribes-logo-white.png" alt="Netscribes" />
        <h1>Myntra <span>×</span> Seller Pool Dashboard</h1>
      </div>
      <div className="right">
        {meta && (
          <span className="pill" title={`Data refreshed ${fmtDateTime(meta.generatedAt)}${meta.dataAsOf ? ` · activity up to ${fmtDate(meta.dataAsOf)}` : ""}${user.role === "admin" ? ` · ${meta.versionId}` : ""}`}>
            ● Last updated {fmtDateTime(meta.generatedAt)}<span style={{ opacity: .65 }}> ({ago(meta.generatedAt)})</span>
          </span>
        )}
        <button className="btn ghost-w sm" onClick={onRefresh} disabled={refreshing} title="Reload the latest data">{refreshing ? "Refreshing…" : "↻ Refresh"}</button>
        {user.role === "admin" && <button className="btn ghost-w sm" style={adminView ? { background: "#22c5d8", color: "#062b45" } : undefined} onClick={onToggleAdmin}>{adminView ? "← Dashboard" : "Admin panel"}</button>}
        <span className="pill" title={user.email}>{user.role === "admin" ? "ADMIN" : "CLIENT"} · {user.name}</span>
        <button className="btn ghost-w sm" onClick={onSignOut}>Sign out</button>
      </div>
    </header>
  );
}
