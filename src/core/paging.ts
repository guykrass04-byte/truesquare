// Spots tables that are one page of a longer, paged table (DataTables, MUI, AG Grid, admin and
// finance portals). Only the rows on screen exist in the page, so the export would be partial;
// the panel says so instead of letting "No row limit" read as "you got everything".

const PAGER_SEL = [
  "[class*='paginat' i]",
  "[aria-label*='paginat' i]",
  "nav[aria-label*='page' i]",
  "[role='navigation'][aria-label*='page' i]",
  ".dataTables_paginate",
  ".ag-paging-panel",
  ".MuiTablePagination-root",
].join(",");

// "Page 2 of 9", "Showing 1 to 10 of 57 entries", "1–25 of 1,204"
const PAGE_TEXT = /\bpage\s+\d+\s+of\s+\d+|\bshowing\s+[\d,]+\s+to\s+[\d,]+\s+of\s+[\d,]+|^\s*[\d,]+\s*[-–]\s*[\d,]+\s+of\s+[\d,]+/i;

export interface PagingHint {
  paged: boolean;
  /** The page's own words when it states the range, e.g. "Showing 1 to 10 of 57 entries". */
  info?: string;
}

/** Looks around a table (its ancestors' other children, four levels up) for paging controls. */
export function detectPaging(table: Element): PagingHint {
  let path: Element = table;
  for (let level = 0; level < 4; level++) {
    const parent = path.parentElement;
    if (!parent || parent === table.ownerDocument.body || parent === table.ownerDocument.documentElement) break;
    for (const sib of Array.from(parent.children)) {
      if (sib === path) continue;
      if (sib.matches(PAGER_SEL) || sib.querySelector(PAGER_SEL)) {
        return { paged: true, info: rangeText(sib) };
      }
      const text = (sib.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text.length > 0 && text.length < 120 && PAGE_TEXT.test(text)) return { paged: true, info: text };
    }
    path = parent;
  }
  return { paged: false };
}

function rangeText(el: Element): string | undefined {
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const m = text.match(PAGE_TEXT);
  return m ? m[0].trim() : undefined;
}
