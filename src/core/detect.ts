// Finds every table-like structure on a page: real <table>s, ARIA grids, and repeated div/list layouts.
import { ariaGridToMatrix, htmlTableToMatrix, repeatedToMatrix, type ExtractOptions, type Matrix } from "./extract";

export type Kind = "table" | "aria" | "repeated";

export interface Candidate {
  el: Element;
  kind: Kind;
  rows: number;
  cols: number;
  label: string;
  extract: (opts?: ExtractOptions) => Matrix;
}

const ARIA_SEL = '[role="table"],[role="grid"],[role="treegrid"]';
const MIN_ROWS = 2;
const MIN_COLS = 2;
const MIN_REPEATED_ROWS = 3;
const SKIP_CONTAINERS = "nav,header,footer,menu,select,svg,[role=navigation],[role=menu],[role=menubar],[role=tablist]";

function labelFor(el: Element, kind: Kind, index: number): string {
  const caption = el.tagName === "TABLE" ? (el as HTMLTableElement).caption?.textContent?.trim() : "";
  const aria = el.getAttribute("aria-label")?.trim();
  const byId = el.getAttribute("aria-labelledby");
  const labelled = byId ? el.ownerDocument.getElementById(byId)?.textContent?.trim() : "";
  const name = caption || aria || labelled;
  const kindName = kind === "table" ? "Table" : kind === "aria" ? "Grid" : "List table";
  return name ? `${kindName} ${index}: ${name.slice(0, 60)}` : `${kindName} ${index}`;
}

/** A <table> whose cells hold other tables is page layout, not data. */
function isLayoutTable(t: HTMLTableElement): boolean {
  return t.querySelector("table") !== null && t.querySelector("th") === null;
}

/**
 * Repeated structure: an element with ≥3 children that share a tag and have the same number (≥2)
 * of element children. Catches ul > li > div and div > div > div "tables".
 */
function isRepeated(el: Element): boolean {
  const kids = Array.from(el.children);
  if (kids.length < MIN_REPEATED_ROWS) return false;
  const tag = kids[0].tagName;
  const width = kids[0].children.length;
  if (width < MIN_COLS) return false;
  let matching = 0;
  for (const k of kids) {
    if (k.tagName === tag && k.children.length === width) matching++;
  }
  // Allow a stray child or two (e.g. a "load more" button) but require a strong majority.
  if (matching < MIN_REPEATED_ROWS || matching / kids.length < 0.8) return false;
  // Cells must carry text, otherwise this is a card/image grid.
  const firstRowText = Array.from(kids[0].children).filter((c) => (c.textContent ?? "").trim() !== "").length;
  return firstRowText >= MIN_COLS;
}

export function findTables(doc: Document = document): Candidate[] {
  const found: Omit<Candidate, "label">[] = [];
  const claimed = new Set<Element>();
  const inside = (el: Element) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (claimed.has(p)) return true;
    return false;
  };

  for (const t of Array.from(doc.querySelectorAll("table"))) {
    if (isLayoutTable(t)) continue;
    const extract = (opts?: ExtractOptions) => htmlTableToMatrix(t, opts);
    const m = extract();
    if (m.length < MIN_ROWS || (m[0]?.length ?? 0) < MIN_COLS) continue;
    found.push({ el: t, kind: "table", rows: m.length, cols: m[0].length, extract });
    claimed.add(t);
  }

  for (const g of Array.from(doc.querySelectorAll(ARIA_SEL))) {
    if (g.tagName === "TABLE" || inside(g)) continue;
    const extract = (opts?: ExtractOptions) => ariaGridToMatrix(g, opts);
    const m = extract();
    if (m.length < MIN_ROWS || (m[0]?.length ?? 0) < MIN_COLS) continue;
    found.push({ el: g, kind: "aria", rows: m.length, cols: m[0].length, extract });
    claimed.add(g);
  }

  for (const el of Array.from(doc.body?.querySelectorAll("ul,ol,div,section,tbody") ?? [])) {
    if (claimed.has(el) || inside(el) || el.closest("table," + ARIA_SEL) || el.closest(SKIP_CONTAINERS)) continue;
    if (!isRepeated(el)) continue;
    const extract = (opts?: ExtractOptions) => repeatedToMatrix(el, opts);
    const m = extract();
    found.push({ el, kind: "repeated", rows: m.length, cols: m[0]?.length ?? 0, extract });
    claimed.add(el);
  }

  // Document order, so the list matches what the user sees top to bottom.
  found.sort((a, b) => (a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1));
  const counters: Record<Kind, number> = { table: 0, aria: 0, repeated: 0 };
  return found.map((c) => ({ ...c, label: labelFor(c.el, c.kind, ++counters[c.kind]) }));
}
