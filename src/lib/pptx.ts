// Fills the client deck template (public/deck/client-deck-template.pptx, made by scripts/make_deck_template.py) in the
// browser. The template's design is untouched: only text, bar lengths, table rows and extra table slides change.
import { CFB } from "xlsx";
import type { Bar, DeckData } from "../data/deck";

const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const MIN_BAR = 101600; // the deck draws small values as a dot

const all = (n: Document | Element, ns: string, tag: string) => Array.from(n.getElementsByTagNameNS(ns, tag));

class Pkg {
  private zip: any;
  private docs = new Map<string, Document>();
  constructor(bytes: Uint8Array) { this.zip = CFB.read(bytes, { type: "array" }); }
  xml(path: string): Document {
    let d = this.docs.get(path);
    if (!d) {
      const f = CFB.find(this.zip, `/${path}`);
      if (!f) throw new Error(`Deck template is missing ${path}`);
      d = new DOMParser().parseFromString(new TextDecoder().decode(new Uint8Array(f.content)), "application/xml");
      this.docs.set(path, d);
    }
    return d;
  }
  add(path: string, d: Document) { this.docs.set(path, d); }
  save(): Uint8Array {
    for (const [path, d] of this.docs) {
      const s = new XMLSerializer().serializeToString(d).replace(/^<\?xml[^>]*\?>\s*/, "");
      const bytes = new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`);
      const f = CFB.find(this.zip, `/${path}`);
      if (f) { f.content = bytes; f.size = bytes.length; } else CFB.utils.cfb_add(this.zip, `/${path}`, bytes);
    }
    return new Uint8Array(CFB.write(this.zip, { type: "array", fileType: "zip", compression: true }));
  }
}

function shape(d: Document, name: string): Element {
  const c = all(d, P, "cNvPr").find((e) => e.getAttribute("name") === name);
  if (!c) throw new Error(`Deck template has no shape "${name}"`);
  return c.parentElement!.parentElement!;
}
/** Set the text of the shape's runs in order; formatting stays with each run. */
function setText(el: Element, ...texts: string[]) {
  const runs = all(el, A, "t");
  texts.forEach((t, i) => { if (!runs[i]) throw new Error("Deck template: missing text run"); runs[i].textContent = t; });
}
function place(el: Element, v: { x?: number; y?: number; cx?: number; cy?: number }) {
  const off = all(el, A, "off")[0] ?? all(el, P, "off")[0], ext = all(el, A, "ext").find((e) => e.hasAttribute("cx"))!;
  if (v.x != null) off.setAttribute("x", String(Math.round(v.x)));
  if (v.y != null) off.setAttribute("y", String(Math.round(v.y)));
  if (v.cx != null) ext.setAttribute("cx", String(Math.round(v.cx)));
  if (v.cy != null) ext.setAttribute("cy", String(Math.round(v.cy)));
}
const geo = (el: Element) => {
  const off = all(el, A, "off")[0], ext = all(el, A, "ext").find((e) => e.hasAttribute("cx"))!;
  return { x: +off.getAttribute("x")!, y: +off.getAttribute("y")!, cx: +ext.getAttribute("cx")!, cy: +ext.getAttribute("cy")! };
};

/** One label + track + fill + value row per bar, squeezed together when there are more rows than the deck's eight. */
function bars(d: Document, prefix: string, data: Bar[]) {
  const parts = ["label", "track", "fill", "value"].map((p) => shape(d, `${prefix}_${p}`));
  const g = parts.map(geo), rowH = g[0].cy, step = Math.min(rowH, (rowH * 8) / Math.max(data.length, 1));
  const max = Math.max(...data.map((b) => b.value), 1);
  let id = Math.max(...all(d, P, "cNvPr").map((e) => +e.getAttribute("id")!));
  data.forEach((b, i) => parts.forEach((src, j) => {
    const el = src.cloneNode(true) as Element;
    const c = all(el, P, "cNvPr")[0];
    c.setAttribute("id", String(++id)); c.setAttribute("name", `${prefix}_${i + 1}_${["label", "track", "fill", "value"][j]}`);
    if (j === 0) setText(el, b.label);
    if (j === 3) setText(el, String(b.value));
    // keep each part centred on its row
    place(el, { y: g[j].y + i * step - (rowH - step) / 2, ...(j === 2 ? { cx: Math.max(MIN_BAR, (g[1].cx * b.value) / max) } : {}) });
    src.parentNode!.insertBefore(el, parts[0]);
  }));
  parts.forEach((p) => p.remove());
}

function table(d: Document, name: string, rows: string[][], rowH?: number) {
  const el = shape(d, name), tbl = all(el, A, "tbl")[0];
  const trs = all(tbl, A, "tr"), samples = trs.slice(1), h = rowH ?? +samples[0].getAttribute("h")!;
  rows.forEach((cells, i) => {
    const tr = samples[i % samples.length].cloneNode(true) as Element;
    tr.setAttribute("h", String(Math.round(h)));
    all(tr, A, "extLst").forEach((x) => x.remove());
    all(tr, A, "tc").forEach((tc, j) => setText(tc, cells[j] ?? ""));
    tbl.appendChild(tr);
  });
  samples.forEach((s) => s.remove());
  const height = +trs[0].getAttribute("h")! + h * rows.length;
  all(el, A, "ext").filter((e) => e.hasAttribute("cx")).slice(0, 1).forEach((e) => e.setAttribute("cy", String(Math.round(height))));
}

const slidePath = (n: number) => `ppt/slides/slide${n}.xml`;
/** Copy slide n (same layout and pictures) and show the copy right after slide `after`. Returns the new slide number. */
function copySlide(p: Pkg, n: number, after: number): number {
  const ct = p.xml("[Content_Types].xml"), pres = p.xml("ppt/presentation.xml"), rels = p.xml("ppt/_rels/presentation.xml.rels");
  const nos = all(ct, CT, "Override").map((o) => /\/ppt\/slides\/slide(\d+)\.xml/.exec(o.getAttribute("PartName") ?? "")?.[1]).filter(Boolean).map(Number);
  const no = Math.max(...nos) + 1;
  p.add(slidePath(no), p.xml(slidePath(n)).cloneNode(true) as Document);
  p.add(`ppt/slides/_rels/slide${no}.xml.rels`, p.xml(`ppt/slides/_rels/slide${n}.xml.rels`).cloneNode(true) as Document);
  const o = ct.createElementNS(CT, "Override");
  o.setAttribute("PartName", `/${slidePath(no)}`); o.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.presentationml.slide+xml");
  ct.documentElement.appendChild(o);
  const list = all(rels, REL, "Relationship"), rid = `rId${Math.max(...list.map((r) => +(r.getAttribute("Id")!.replace(/\D/g, "") || 0))) + 1}`;
  const r = rels.createElementNS(REL, "Relationship");
  r.setAttribute("Id", rid); r.setAttribute("Type", `${R}/slide`); r.setAttribute("Target", `slides/slide${no}.xml`);
  rels.documentElement.appendChild(r);
  const ridOf = (k: number) => list.concat(r).find((x) => x.getAttribute("Target")!.endsWith(`slides/slide${k}.xml`))!.getAttribute("Id");
  const ids = all(pres, P, "sldId"), at = ids.find((s) => s.getAttributeNS(R, "id") === ridOf(after))!;
  const s = at.cloneNode(true) as Element;
  s.setAttribute("id", String(Math.max(...ids.map((x) => +x.getAttribute("id")!)) + 1)); s.setAttributeNS(R, "r:id", rid);
  at.parentNode!.insertBefore(s, at.nextSibling);
  return no;
}

/** Seller list slide: as many pages as needed, rows split evenly. */
function sellerPages(p: Pkg, n: number, rows: string[][], perPage: number): number[] {
  const pages = Math.max(1, Math.ceil(rows.length / perPage)), size = Math.ceil(rows.length / pages);
  const nos = [n];
  for (let i = 1; i < pages; i++) nos.push(copySlide(p, n, nos[i - 1]));
  nos.forEach((no, i) => table(p.xml(slidePath(no)), "t_main", rows.length ? rows.slice(i * size, (i + 1) * size) : [["None yet", "-", "-"]]));
  return nos;
}

export function fillDeck(template: Uint8Array, v: DeckData): Uint8Array {
  const p = new Pkg(template);
  const s = (n: number) => p.xml(slidePath(n));

  setText(shape(s(2), "f_base"), String(v.base)); setText(shape(s(2), "f_attempted"), String(v.attempted));
  setText(shape(s(2), "f_start"), "PROJECT START DATE", v.startText); setText(shape(s(2), "f_days"), v.daysLabel, v.daysText);
  [1, 2, 3].forEach((i) => {
    const card = shape(s(2), `team${i}_card`), text = shape(s(2), `team${i}_text`), t = v.team[i - 1];
    if (t) setText(text, `${t.hc.trim()} HC`, t.days.trim() ? `${t.days.trim()} day${t.days.trim() === "1" ? "" : "s"}` : ""); else { card.remove(); text.remove(); }
  });

  const half = Math.ceil(v.topPriority.length / 2), rowH = half > 12 ? (241300 * 12) / half : undefined;
  table(s(3), "t_left", v.topPriority.slice(0, half), rowH); table(s(3), "t_right", v.topPriority.slice(half), rowH);
  setText(shape(s(3), "f_note"), `Total Seller Base: ${v.base} Sellers out of which we have attempted ${v.attempted} Sellers.`);
  table(s(4), "t_main", v.secondPriority);

  setText(shape(s(5), "f_title"), `${v.connected} of ${v.attempted} sellers were connected`);
  setText(shape(s(5), "f_interested"), String(v.interested)); setText(shape(s(5), "f_iris"), String(v.iris)); setText(shape(s(5), "f_ni"), String(v.notInterested));
  bars(s(5), "disp", v.dispositions); bars(s(5), "ni", v.niReasons);

  const order = [2, 3, 4, 5, 6, ...sellerPages(p, 7, v.irisSellers, 7), ...sellerPages(p, 8, v.interestedSellers, 8)];
  order.forEach((no, i) => { // page number = the last two-digit text box on each slide
    const t = all(s(no), A, "t").filter((x) => /^\d{2}$/.test(x.textContent ?? "") && !x.parentElement!.closest?.("tbl")).pop();
    if (t) t.textContent = String(i + 2).padStart(2, "0");
  });
  return p.save();
}
