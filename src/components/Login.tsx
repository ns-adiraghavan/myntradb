import { useState, type FormEvent } from "react";
import { authenticate, type SessionUser } from "../auth";
import type { User } from "../data/types";

export default function Login({ users, onSignIn }: { users: User[] | null; onSignIn: (u: SessionUser) => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!users) return setErr("The user directory could not be loaded. Please refresh the page.");
    setBusy(true); setErr("");
    const u = await authenticate(users, email, pw);
    setBusy(false);
    u ? onSignIn(u) : setErr("Incorrect email or password.");
  }
  return (
    <div className="login">
      <form className="box" onSubmit={submit}>
        <img src="/netscribes-logo.png" alt="Netscribes" style={{ height: 30 }} />
        <h1>Myntra Seller Pool Dashboard</h1>
        <p>Sign in to view seller outreach and onboarding progress.</p>
        <div style={{ display: "grid", gap: 12 }}>
          <label className="lbl">Email<div className="field" style={{ marginTop: 4 }}><input className="plain" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></div></label>
          <label className="lbl">Password<div className="field" style={{ marginTop: 4 }}><input className="plain" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></div></label>
          {err && <div className="callout bad" role="alert">{err}</div>}
          <button className="btn primary" style={{ justifyContent: "center", padding: 10 }} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </div>
        <p className="muted" style={{ fontSize: 11.5, marginTop: 16, marginBottom: 0 }}>Private &amp; confidential · Netscribes × Myntra</p>
      </form>
    </div>
  );
}
