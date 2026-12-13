// Turns a table-like element into a rectangular matrix of strings.
// Values are kept exactly as displayed: no number parsing, no reformatting.

export type LinkMode = "text" | "markdown";
export type Matrix = string[][];

export interface ExtractOptions {
  links?: LinkMode;
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "SVG", "BUTTON", "SELECT", "INPUT", "TEXTAREA"]);
const BLOCK_TAGS = new Set(["P", "DIV", "LI", "BR", "TR", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION", "ARTICLE"]);

function isHidden(el: Element): boolean {
  if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return true;
  const style = (el as HTMLElement).style;
  if (style && (style.display === "none" || style.visibility === "hidden")) return true;
  const view = el.ownerDocument?.defaultView;
  if (view && typeof view.getComputedStyle === "function") {
    try {
      const cs = view.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return true;
    } catch {
      /* detached or exotic element: treat as visible */
    }
  }
  return false;
}

/** Visible text of a cell, with lists flattened to "a; b" and links optionally as Markdown. */
export function cellText(el: Element, opts: ExtractOptions = {}): string {
  const parts: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      parts.push(node.nodeValue ?? "");
      return;
    }
    if (node.nodeType !== 1) return;
    const e = node as Element;
    const tag = e.tagName.toUpperCase();
    if (SKIP_TAGS.has(tag) || isHidden(e)) return;

    if (tag === "BR") {
      parts.push(" ");
      return;
    }
    if (tag === "IMG") {
      const alt = e.getAttribute("alt");
      if (alt) parts.push(alt);
      return;
    }
    if (tag === "UL" || tag === "OL") {
      const items = Array.from(e.children)
        .filter((c) => c.tagName.toUpperCase() === "LI" && !isHidden(c))
        .map((li) => cellText(li, opts))
        .filter(Boolean);
      parts.push(` ${items.join("; ")} `);
      return;
    }
    if (tag === "A" && opts.links === "markdown") {
      const href = (e as HTMLAnchorElement).href || e.getAttribute("href") || "";
      const text = cellText(e, { ...opts, links: "text" });
      if (href && !href.startsWith("javascript:") && text) {
        parts.push(`[${text.replace(/([\[\]])/g, "\\$1")}](${href.replace(/\)/g, "%29").replace(/ /g, "%20")})`);
        return;
      }
    }
    const block = BLOCK_TAGS.has(tag);
    if (block) parts.push(" ");
    e.childNodes.forEach(walk);
    if (block) parts.push(" ");
  };

  el.childNodes.forEach(walk);
  return parts.join("").replace(/[\s ]+/g, " ").trim();
}

function span(el: Element, attr: string): number {
  const n = parseInt(el.getAttribute(attr) ?? "1", 10);
  // Browsers clamp spans; 0 or garbage means 1. Cap to avoid pathological pages.
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : 1;
}

/** Real <table>: expands rowspan/colspan by repeating the value into every covered cell. */
export function htmlTableToMatrix(table: HTMLTableElement, opts: ExtractOptions = {}): Matrix {
  const grid: (string | undefined)[][] = [];
  const rows = Array.from(table.rows).filter((r) => r.closest("table") === table && !isHidden(r));

  rows.forEach((row, r) => {
    grid[r] ??= [];
    let c = 0;
    for (const cell of Array.from(row.cells)) {
      while (grid[r][c] !== undefined) c++;
      const text = cellText(cell, opts);
      const rs = span(cell, "rowspan");
      const cs = span(cell, "colspan");
      for (let dr = 0; dr < rs && r + dr < rows.length; dr++) {
        grid[r + dr] ??= [];
        for (let dc = 0; dc < cs; dc++) grid[r + dr][c + dc] = text;
      }
      c += cs;
    }
  });

  return rectangular(grid.map((row) => Array.from(row, (v) => v ?? "")));
}

const ROW_SEL = '[role="row"]';
const CELL_SEL = '[role="cell"],[role="gridcell"],[role="columnheader"],[role="rowheader"]';

/** ARIA table/grid built from divs: role=row containing role=cell/gridcell/…header. */
export function ariaGridToMatrix(root: Element, opts: ExtractOptions = {}): Matrix {
  const owner = (el: Element) => el.parentElement?.closest('[role="table"],[role="grid"],[role="treegrid"]');
  const rows = Array.from(root.querySelectorAll(ROW_SEL)).filter((r) => owner(r) === root && !isHidden(r));
  return rectangular(
    rows.map((row) =>
      Array.from(row.querySelectorAll(CELL_SEL))
        .filter((cell) => cell.closest(ROW_SEL) === row && !isHidden(cell))
        .map((cell) => cellText(cell, opts)),
    ),
  );
}

/** Repeated-structure "table" (e.g. ul > li > div): each child is a row, its children are cells. */
export function repeatedToMatrix(root: Element, opts: ExtractOptions = {}): Matrix {
  return rectangular(
    Array.from(root.children)
      .filter((row) => !isHidden(row))
      .map((row) => Array.from(row.children).filter((c) => !isHidden(c)).map((c) => cellText(c, opts))),
  );
}

/** Length of the longest row. A loop, never Math.max(...rows): spreading one argument per row
 *  throws a RangeError in Chrome past roughly 125k rows. */
export const widthOf = (m: Matrix): number => m.reduce((w, row) => Math.max(w, row.length), 0);

/** Pads ragged rows so every row has the same width. */
export function rectangular(m: Matrix): Matrix {
  const width = widthOf(m);
  return m.map((row) => (row.length === width ? row : [...row, ...Array(width - row.length).fill("")]));
}

/** Drops rows and columns that are entirely empty. */
export function dropEmpty(m: Matrix): Matrix {
  const rows = m.filter((row) => row.some((v) => v !== ""));
  if (rows.length === 0) return [];
  const keep = rows[0].map((_, c) => rows.some((row) => row[c] !== ""));
  return rows.map((row) => row.filter((_, c) => keep[c]));
}
