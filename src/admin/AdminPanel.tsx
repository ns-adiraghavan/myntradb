import { useMemo, useState } from "react";
import { Card, Tag } from "../components/ui";
import Upload from "./Upload";
import Versions from "./Versions";
import Users from "./Users";
import Access from "./Access";
import Quality from "./Quality";
import ClientDeck from "./ClientDeck";
import { verifyToken } from "../lib/github";
import type { SessionUser } from "../auth";
import type { Loaded } from "../data/store";
import type { User } from "../data/types";

const TKEY = "myntra_pat";
type Sub = "refresh" | "versions" | "users" | "access" | "quality" | "deck";

export default function AdminPanel({ me, data, users, onReload, onUsersChanged }: { me: SessionUser; data: Loaded; users: User[] | null; onReload: () => void; onUsersChanged: () => void }) {
  const [sub, setSub] = useState<Sub>("refresh");
  const [token, setToken] = useState(() => { try { return localStorage.getItem(TKEY) ?? ""; } catch { return ""; } });
  const [input, setInput] = useState("");
  const [login, setLogin] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true); setErr("");
    try { const l = await verifyToken(input.trim()); setLogin(l); setToken(input.trim()); try { localStorage.setItem(TKEY, input.trim()); } catch { /* ignore */ } setInput(""); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  // Seller IDs called on the live tracker (older versions have no `attempted` flag: every row was called)
  const liveIds = useMemo(() => new Set(data.rows.filter((s) => s.attempted !== false).map((s) => s.id)), [data.rows]);
  const forget = () => { setToken(""); setLogin(null); try { localStorage.removeItem(TKEY); } catch { /* ignore */ } };
  const subs: [Sub, string][] = [["refresh", "Refresh data"], ["versions", "Version history"], ["users", "Users"], ["access", "Client access"], ["quality", "Data quality"], ["deck", "Client deck"]];
  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <Card title="GitHub connection" sub="Needed to publish. Use a fine-grained token limited to this one repository (Contents: read & write, Actions: read). It is kept in this browser only.">
        {token ? (
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><Tag tone="good">Token saved{login ? ` · ${login}` : ""}</Tag><button className="btn sm" onClick={forget}>Remove token from this browser</button></div>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div className="field" style={{ flex: "1 1 320px" }}><input className="plain" type="password" autoComplete="off" placeholder="github_pat_…" value={input} onChange={(e) => setInput(e.target.value)} /></div>
            <button className="btn primary" disabled={!input.trim() || busy} onClick={connect}>{busy ? "Checking…" : "Connect"}</button>
          </div>)}
        {err && <div className="callout bad" style={{ marginTop: 10 }}>{err}</div>}
      </Card>
      <div className="seg" style={{ width: "fit-content" }}>{subs.map(([k, l]) => <button key={k} className={sub === k ? "on" : ""} onClick={() => setSub(k)}>{l}</button>)}</div>
      {sub === "refresh" && <Upload token={token} meta={data.meta} who={me.email} liveIds={liveIds} onDone={onReload} />}
      {sub === "versions" && <Versions token={token} manifest={data.manifest} meta={data.meta} who={me.email} onDone={onReload} />}
      {sub === "users" && <Users token={token} users={users} me={me.email} onChanged={onUsersChanged} />}
      {sub === "access" && <Access token={token} visibility={data.visibility} onChanged={onReload} />}
      {sub === "deck" && data.meta && <ClientDeck rows={data.rows} meta={data.meta} />}
      {sub === "quality" && <Quality issues={data.dq} rows={data.rows} meta={data.meta} />}
    </div>
  );
}
