import { useState } from "react";
import { Card, Switch, Tag } from "../components/ui";
import { GITHUB } from "../config";
import { ITER, hashPassword, newSalt, randomPassword } from "../lib/crypto";
import { updateJson } from "../lib/github";
import { fmtDate } from "../lib/format";
import type { Role, User } from "../data/types";

interface UsersFile { users: User[] }
const rid = () => "u" + Math.random().toString(36).slice(2, 9);

export default function Users({ token, users, me, onChanged }: { token: string; users: User[] | null; me: string; onChanged: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", role: "client" as Role, contacts: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState<{ email: string; pw: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const list = users ?? [];
  const activeAdmins = list.filter((u) => u.role === "admin" && u.active);

  async function save(mutate: (cur: User[]) => User[], msg: string) {
    setBusy(true); setErr("");
    try { await updateJson<UsersFile>(GITHUB.usersPath, token, (cur) => ({ users: mutate(cur?.users ?? []) }), msg); onChanged(); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function add() {
    const email = form.email.trim().toLowerCase();
    if (!form.name.trim() || !/^\S+@\S+\.\S+$/.test(email)) return setErr("Enter a name and a valid email.");
    if (list.some((u) => u.email.toLowerCase() === email)) return setErr("That email already has a login.");
    const pw = randomPassword(); const salt = newSalt(); const hash = await hashPassword(pw, salt, ITER);
    const u: User = { id: rid(), email, name: form.name.trim(), role: form.role, canViewContacts: form.role === "admin" || form.contacts, active: true, salt, hash, iter: ITER, createdAt: new Date().toISOString() };
    await save((c) => [...c, u], `users: add ${email}`);
    setShown({ email, pw }); setForm({ name: "", email: "", role: "client", contacts: false });
  }
  async function reset(u: User) {
    const pw = randomPassword(); const salt = newSalt(); const hash = await hashPassword(pw, salt, ITER);
    await save((c) => c.map((x) => (x.id === u.id ? { ...x, salt, hash, iter: ITER } : x)), `users: reset password ${u.email}`);
    setShown({ email: u.email, pw });
  }
  const lastAdmin = (u: User) => u.role === "admin" && u.active && activeAdmins.length <= 1;

  return (
    <div className="grid">
      <Card title="Add a login" sub="A one-time password is generated and shown once. Share it securely; the person can't change it themselves, so reset it here if needed.">
        <div className="form-grid">
          <label>Name<div className="field"><input className="plain" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div></label>
          <label>Email<div className="field"><input className="plain" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div></label>
          <label>Role<div className="field"><select className="plain" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}><option value="client">Client (view only)</option><option value="admin">Admin (full access)</option></select></div></label>
          <label>Can see seller contact details<div style={{ paddingTop: 6 }}><Switch on={form.role === "admin" || form.contacts} disabled={form.role === "admin"} onChange={(v) => setForm({ ...form, contacts: v })} label="Can see contacts" /></div></label>
        </div>
        <div style={{ marginTop: 12 }}><button className="btn primary" disabled={busy || !token} onClick={add}>{busy ? "Saving…" : "Add login"}</button></div>
        {!token && <div className="callout" style={{ marginTop: 10 }}>Paste a GitHub token above to make changes.</div>}
        {err && <div className="callout bad" style={{ marginTop: 10 }}>{err}</div>}
        {shown && <div className="callout good" style={{ marginTop: 10 }}>Password for <b>{shown.email}</b>: <span className="mono" style={{ fontWeight: 700, userSelect: "all" }}>{shown.pw}</span> — shown once. It takes about a minute to go live.<button className="btn sm" style={{ marginLeft: 8 }} onClick={() => navigator.clipboard?.writeText(shown.pw)}>Copy</button></div>}
      </Card>
      <Card title={`Logins (${list.length})`}>
        <div className="tbl-wrap"><table className="t">
          <thead><tr>{["Name", "Email", "Role", "Contacts", "Status", "Created", ""].map((h) => <th key={h} style={{ cursor: "default" }}>{h}</th>)}</tr></thead>
          <tbody>{list.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name}</b>{u.email === me && <> <Tag tone="blue">you</Tag></>}</td><td>{u.email}</td>
              <td><Tag tone={u.role === "admin" ? "blue" : undefined}>{u.role}</Tag></td>
              <td><Switch on={u.role === "admin" || u.canViewContacts} disabled={u.role === "admin" || busy || !token} label={`Contacts for ${u.email}`} onChange={(v) => save((c) => c.map((x) => (x.id === u.id ? { ...x, canViewContacts: v } : x)), `users: contacts ${v ? "on" : "off"} ${u.email}`)} /></td>
              <td><Switch on={u.active} disabled={busy || !token || u.email === me || lastAdmin(u)} label={`Active ${u.email}`} onChange={(v) => save((c) => c.map((x) => (x.id === u.id ? { ...x, active: v } : x)), `users: ${v ? "enable" : "disable"} ${u.email}`)} /></td>
              <td>{fmtDate(u.createdAt?.slice(0, 10))}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                <button className="btn sm" disabled={busy || !token} onClick={() => reset(u)}>Reset password</button>{" "}
                {confirmDel === u.id ? <><button className="btn sm danger" onClick={() => { setConfirmDel(null); save((c) => c.filter((x) => x.id !== u.id), `users: delete ${u.email}`); }}>Confirm delete</button> <button className="btn sm" onClick={() => setConfirmDel(null)}>Cancel</button></>
                  : <button className="btn sm danger" disabled={busy || !token || u.email === me || lastAdmin(u)} title={u.email === me ? "You can't delete yourself" : lastAdmin(u) ? "At least one admin must remain" : ""} onClick={() => setConfirmDel(u.id)}>Delete</button>}
              </td>
            </tr>))}</tbody>
        </table></div>
        <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>Passwords are stored as salted hashes. Sign-in is checked in the browser, which is suitable for a demo; see SETUP.md for the server-side hardening path before sharing contact details widely.</p>
      </Card>
    </div>
  );
}
