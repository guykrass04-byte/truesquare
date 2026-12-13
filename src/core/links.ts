// "Include link URLs": extraction writes links as Markdown, [text](url). Each format then gets
// them in the shape it understands. Pure functions, no DOM.
//   Markdown            keeps [text](url)
//   HTML                real <a href> (http, https and mailto only)
//   CSV, TSV, .xlsx     the text stays in its column and the URLs go in a new "<header> URL" column
//                       right after it, so spreadsheet cells never hold Markdown syntax.
import type { Matrix } from "./extract";

// A fresh regex per call: a shared /g regex carries lastIndex from one call into the next
// (matchAll even copies it), which silently skips matches.
const link = () => /\[((?:\\.|[^\]\\])*)\]\(([^()\s]+)\)/g;
const unescape = (t: string) => t.replace(/\\([[\]\\])/g, "$1");

export const hasLink = (v: string): boolean => link().test(v);

/** Link text only: "[India](https://…) and [China](…)" → "India and China". */
export const linkText = (v: string): string => v.replace(link(), (_, t: string) => unescape(t));

/** Every URL in a cell, in order. */
export const linkUrls = (v: string): string[] => Array.from(v.matchAll(link()), (m) => m[2]);

/** Splits each column that holds links into a text column and a URL column. */
export function splitLinks(m: Matrix, headerRows = 1): Matrix {
  if (m.length === 0) return m;
  const width = m.reduce((w, r) => Math.max(w, r.length), 0);
  const linked: boolean[] = [];
  for (let c = 0; c < width; c++) linked[c] = m.some((row, r) => r >= headerRows && hasLink(row[c] ?? ""));
  if (!linked.some(Boolean)) return m.map((row) => row.map(linkText));
  return m.map((row, r) => {
    const out: string[] = [];
    for (let c = 0; c < width; c++) {
      const v = row[c] ?? "";
      out.push(linkText(v));
      if (!linked[c]) continue;
      if (r < headerRows) out.push(`${linkText(v) || `Column ${c + 1}`} URL`);
      else out.push(linkUrls(v).join(" "));
    }
    return out;
  });
}

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** HTML for one cell: escaped text, with safe Markdown links turned into anchors. */
export function cellHtml(v: string, links: boolean): string {
  if (!links || !hasLink(v)) return escapeHtml(links ? linkText(v) : v);
  let out = "";
  let last = 0;
  for (const m of v.matchAll(link())) {
    out += escapeHtml(v.slice(last, m.index));
    const text = escapeHtml(unescape(m[1]));
    const url = m[2];
    out += /^(https?:|mailto:)/i.test(url) ? `<a href="${escapeHtml(url)}">${text}</a>` : text;
    last = (m.index ?? 0) + m[0].length;
  }
  return out + escapeHtml(v.slice(last));
}
