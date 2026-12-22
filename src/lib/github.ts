// ------------------------------------------------------------------
// Minimal GitHub REST client used by the Admin panel (browser).
// The PAT is entered by the admin and kept only in this browser's localStorage.
// ------------------------------------------------------------------
import { GITHUB } from "../config";

const API = "https://api.github.com";
const repo = () => `${API}/repos/${GITHUB.owner}/${GITHUB.repo}`;
const hdr = (t: string): HeadersInit => ({ Authorization: `Bearer ${t}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export class GhError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function fail(res: Response, what: string): Promise<never> {
  let detail = "";
  try { detail = (await res.json()).message ?? ""; } catch { /* ignore */ }
  const hint = res.status === 401 ? " (token invalid or expired)" : res.status === 403 || res.status === 404 ? " (check the token has Contents: Read and write + Actions: Read on this repo)" : "";
  throw new GhError(res.status, `${what} failed: ${res.status} ${detail}${hint}`);
}

export async function getFile(path: string, token: string): Promise<{ text: string; sha: string } | null> {
  const res = await fetch(`${repo()}/contents/${enc(path)}?ref=${GITHUB.branch}`, { headers: hdr(token), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) await fail(res, `Reading ${path}`);
  const j = await res.json();
  const bin = atob((j.content ?? "").replace(/\s/g, ""));
  const text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  return { text, sha: j.sha };
}

export async function putFile(path: string, contentB64: string, message: string, token: string, sha?: string | null): Promise<void> {
  if (sha === undefined) {
    const r = await fetch(`${repo()}/contents/${enc(path)}?ref=${GITHUB.branch}`, { headers: hdr(token), cache: "no-store" });
    sha = r.ok ? (await r.json()).sha : null;
    if (!r.ok && r.status !== 404) await fail(r, `Checking ${path}`);
  }
  const body: Record<string, unknown> = { message, content: contentB64, branch: GITHUB.branch };
  if (sha) body.sha = sha;
  const res = await fetch(`${repo()}/contents/${enc(path)}`, { method: "PUT", headers: { ...hdr(token), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) await fail(res, `Committing ${path}`);
}

/** Commit several files in ONE commit (Git Data API), so the refresh workflow runs once for all of them.
 *  Needs the same token permission as putFile (Contents: Read and write). */
export async function putFiles(files: { path: string; contentB64: string }[], message: string, token: string): Promise<void> {
  const json = { ...hdr(token), "Content-Type": "application/json" };
  const call = async (what: string, url: string, init?: RequestInit) => {
    const res = await fetch(url, { cache: "no-store", ...init, headers: init?.body ? json : hdr(token) });
    if (!res.ok) await fail(res, what);
    return res.json();
  };
  for (let attempt = 0; ; attempt++) {
    const ref = await call("Reading branch", `${repo()}/git/ref/heads/${GITHUB.branch}`);
    const parent = ref.object.sha as string;
    const base = (await call("Reading commit", `${repo()}/git/commits/${parent}`)).tree.sha as string;
    const tree = [];
    for (const f of files) {
      const blob = await call(`Uploading ${f.path}`, `${repo()}/git/blobs`, { method: "POST", body: JSON.stringify({ content: f.contentB64, encoding: "base64" }) });
      tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
    }
    const t = await call("Creating tree", `${repo()}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: base, tree }) });
    const c = await call("Creating commit", `${repo()}/git/commits`, { method: "POST", body: JSON.stringify({ message, tree: t.sha, parents: [parent] }) });
    try {
      await call("Updating branch", `${repo()}/git/refs/heads/${GITHUB.branch}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha, force: false }) });
      return;
    } catch (e) {
      // someone pushed in between (not a fast-forward): rebuild on the new head once
      if (attempt === 0 && e instanceof GhError && e.status === 422) continue;
      throw e;
    }
  }
}

/** Read-modify-write a JSON file; retries once if someone else changed it in between. */
export async function updateJson<T>(path: string, token: string, mutate: (cur: T | null) => T, message: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const cur = await getFile(path, token);
    const next = mutate(cur ? (JSON.parse(cur.text) as T) : null);
    try {
      await putFile(path, b64FromString(JSON.stringify(next, null, 2) + "\n"), message, token, cur?.sha ?? null);
      return next;
    } catch (e) {
      if (attempt === 0 && e instanceof GhError && (e.status === 409 || e.status === 422)) continue;
      throw e;
    }
  }
}

export const b64FromString = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
};
export function b64FromFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { const s = r.result as string; resolve(s.slice(s.indexOf(",") + 1)); };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export interface Run { id: number; status: string; conclusion: string | null; created_at: string; html_url: string; event: string; display_title: string }
export async function listRuns(token: string): Promise<Run[]> {
  const res = await fetch(`${repo()}/actions/workflows/${GITHUB.workflowFile}/runs?branch=${GITHUB.branch}&per_page=6`, { headers: hdr(token), cache: "no-store" });
  if (!res.ok) await fail(res, "Reading pipeline runs");
  return (await res.json()).workflow_runs as Run[];
}

export async function verifyToken(token: string): Promise<string> {
  const res = await fetch(repo(), { headers: hdr(token), cache: "no-store" });
  if (!res.ok) await fail(res, "Token check");
  const j = await res.json();
  if (j.permissions && j.permissions.push === false) throw new GhError(403, "This token can read but not write to the repo (needs Contents: Read and write).");
  return j.full_name as string;
}

/** Download a stored workbook (can be several MB, so ask for the raw media type). */
export async function getRaw(path: string, token: string): Promise<Blob> {
  const res = await fetch(`${repo()}/contents/${enc(path)}?ref=${GITHUB.branch}`, { headers: { ...hdr(token), Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
  if (!res.ok) await fail(res, `Downloading ${path}`);
  return res.blob();
}
