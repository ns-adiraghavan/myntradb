// Password hashing for the in-browser login (PBKDF2-SHA256, same parameters as scripts/make_users.py).
const enc = new TextEncoder();
const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ""; a.forEach((x) => (s += String.fromCharCode(x))); return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const ITER = 100_000;
export const newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export async function hashPassword(pw: string, saltB64: string, iter = ITER): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: iter }, key, 256);
  return b64(bits);
}
export function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const a = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(a, (x) => chars[x % chars.length]).join("") + "@7";
}
