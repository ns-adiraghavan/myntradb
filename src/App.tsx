import { useCallback, useEffect, useMemo, useState } from "react";
import { TABS, type TabKey } from "./config";
import { getSession, loadUsers, setSession, toSession, type SessionUser } from "./auth";
import { DEFAULT_VISIBILITY, loadAll, type Loaded } from "./data/store";
import { NO_FILTERS, OPEN, applyFilters, dateBounds, type Filters, type Grain, type Win } from "./data/metrics";
import type { Seller, User } from "./data/types";
import { UiCtx, type Ui } from "./components/UiContext";
import Login from "./components/Login";
import Header from "./components/Header";
import FilterBar from "./components/FilterBar";
import { Drawer, SellerModal } from "./components/Overlays";
import { Center } from "./components/ui";
import AdminPanel from "./admin/AdminPanel";
import Overview from "./tabs/Overview";
import Reports from "./tabs/Reports";
import Outreach from "./tabs/Outreach";
import Interested from "./tabs/Interested";
import Onboarding from "./tabs/Onboarding";
import Competitor from "./tabs/Competitor";
import Master from "./tabs/Master";
import type { TabProps } from "./tabs/columns";

const VIEWS: Record<TabKey, (p: TabProps) => JSX.Element> = { overview: Overview, reports: Reports, outreach: Outreach, interested: Interested, onboarding: Onboarding, competitor: Competitor, master: Master };

export default function App() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<TabKey>("overview");
  const [adminView, setAdminView] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [win, setWin] = useState<Win>(OPEN);
  const [grain, setGrain] = useState<Grain>("week");
  const [drill, setDrill] = useState<{ title: string; sub?: string; sellers: Seller[] } | null>(null);
  const [seller, setSeller] = useState<Seller | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const reloadUsers = useCallback(async () => { const u = await loadUsers(); setUsers(u); return u; }, []);
  // restore session, re-validating against the current user list (so disabled users drop out)
  useEffect(() => {
    (async () => {
      const u = await reloadUsers();
      const s = getSession();
      if (s && u) { const fresh = u.find((x) => x.email === s.email && x.active); if (fresh) setUser(toSession(fresh)); else setSession(null); }
      setUsersLoaded(true);
    })();
  }, [reloadUsers]);

  const isAdmin = user?.role === "admin";
  const reload = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setData(await loadAll({ contacts: user.canViewContacts, admin: user.role === "admin" }));
    setLoading(false);
  }, [user]);
  useEffect(() => { reload(); }, [reload]);

  const toast = useCallback((m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(null), 2600); }, []);
  const visibleTabs = useMemo(() => TABS.filter((t) => isAdmin || (data?.visibility ?? DEFAULT_VISIBILITY).tabs[t.key] !== false), [data, isAdmin]);
  useEffect(() => { if (visibleTabs.length && !visibleTabs.some((t) => t.key === tab)) setTab(visibleTabs[0].key); }, [visibleTabs, tab]);

  const rows = data?.rows ?? [];
  const filtered = useMemo(() => applyFilters(rows, filters), [rows, filters]);
  const bounds = useMemo(() => dateBounds(rows), [rows]);

  const ui: Ui = useMemo(() => ({
    openDrill: (title, sellers, sub) => setDrill({ title, sellers, sub }),
    openSeller: setSeller,
    contacts: data?.pii ?? null,
    canViewContacts: !!user?.canViewContacts,
    asOf: data?.meta?.dataAsOf ?? null,
    toast,
  }), [data, user, toast]);

  if (!usersLoaded) return <Center title="Loading…" />;
  if (!user) return <Login users={users} onSignIn={(u) => { setSession(u); setUser(u); }} />;
  const signOut = () => { setSession(null); setUser(null); setData(null); setAdminView(false); setFilters(NO_FILTERS); setWin(OPEN); };
  const View = VIEWS[tab];
  const meta = data?.meta;

  return (
    <UiCtx.Provider value={ui}>
      <Header user={user} meta={meta ?? null} adminView={adminView} onToggleAdmin={() => setAdminView((v) => !v)} onRefresh={reload} onSignOut={signOut} refreshing={loading} />
      {adminView && isAdmin && data ? (
        <AdminPanel me={user} data={data} users={users} onReload={reload} onUsersChanged={reloadUsers} />
      ) : !data ? <Center title="Loading data…" />
      : !meta || !rows.length ? (
        <Center title="No data published yet" sub={isAdmin ? "Open the Admin panel and upload the seller workbook to publish the first version." : "The dashboard will appear here once the first data refresh is published."} />
      ) : !visibleTabs.length ? <Center title="No tabs are available for this login" sub="Please contact the Netscribes team." />
      : (
        <>
          <nav className="tabs" role="tablist">{visibleTabs.map((t) => <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab ${tab === t.key ? "on" : ""}`} onClick={() => setTab(t.key)}>{t.label}</button>)}</nav>
          <FilterBar filters={filters} setFilters={setFilters} win={win} setWin={setWin} grain={grain} setGrain={setGrain} rows={rows} shown={filtered.length} asOf={meta.dataAsOf} bounds={bounds} />
          <main style={{ padding: 24 }}><View rows={filtered} allRows={rows} win={win} grain={grain} meta={meta} filters={filters} /></main>
        </>
      )}
      {drill && <Drawer title={drill.title} sub={drill.sub} sellers={drill.sellers} onClose={() => setDrill(null)} />}
      {seller && <SellerModal s={seller} onClose={() => setSeller(null)} />}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </UiCtx.Provider>
  );
}
