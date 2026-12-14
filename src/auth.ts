import { DATA_BASE } from "./config";
import { hashPassword } from "./lib/crypto";
import type { Role, User } from "./data/types";

export interface SessionUser { email: string; name: string; role: Role; canViewContacts: boolean }
const KEY = "myntra_session";

export async function loadUsers(): Promise<User[] | null> {
  try {
    const res = await fetch(`${DATA_BASE}/users.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const j = await res.json();
    return (j.users ?? []) as User[];
  } catch { return null; }
}

const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function authenticate(users: User[], email: string, password: string): Promise<SessionUser | null> {
  const u = users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
  if (!u || !u.active) { await hashPassword(password, "AAAAAAAAAAAAAAAAAAAAAA==", 1000); return null; }
  const h = await hashPassword(password, u.salt, u.iter);
  return same(h, u.hash) ? toSession(u) : null;
}
export const toSession = (u: User): SessionUser => ({ email: u.email, name: u.name, role: u.role, canViewContacts: u.role === "admin" || u.canViewContacts });
export const getSession = (): SessionUser | null => { try { const s = sessionStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch { return null; } };
export const setSession = (u: SessionUser | null) => { try { u ? sessionStorage.setItem(KEY, JSON.stringify(u)) : sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
