import { DATA_BASE } from "../config";
import type { Contact, DqIssue, Manifest, Meta, Seller, Visibility, Diff } from "./types";

async function getJson<T>(file: string): Promise<T | null> {
  try {
    const res = await fetch(`${DATA_BASE}/${file}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch { return null; }
}

export interface Loaded {
  meta: Meta | null;
  rows: Seller[];
  pii: Record<string, Contact> | null;
  visibility: Visibility;
  manifest: Manifest | null;
  dq: DqIssue[] | null;
  loadedAt: number;
}
export const DEFAULT_VISIBILITY: Visibility = { tabs: { overview: true, reports: true, outreach: true, interested: true, onboarding: true, competitor: true, master: true } };

export async function loadAll(opts: { contacts: boolean; admin: boolean }): Promise<Loaded> {
  const [meta, sellers, vis, pii, manifest, dq] = await Promise.all([
    getJson<Meta>("meta.json"),
    getJson<{ rows: Seller[] }>("sellers.json"),
    getJson<Visibility>("visibility.json"),
    opts.contacts ? getJson<Record<string, Contact>>("pii.json") : Promise.resolve(null),
    opts.admin ? getJson<Manifest>("versions.json") : Promise.resolve(null),
    opts.admin ? getJson<{ issues: DqIssue[] }>("dq.json") : Promise.resolve(null),
  ]);
  return {
    meta, rows: sellers?.rows ?? [], pii, manifest, dq: dq?.issues ?? null, loadedAt: Date.now(),
    visibility: { tabs: { ...DEFAULT_VISIBILITY.tabs, ...(vis?.tabs ?? {}) } },
  };
}
export const loadDiff = (id: string) => getJson<Diff>(`diffs/${id}.json`);
export const loadMeta = () => getJson<Meta>("meta.json");
