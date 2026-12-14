// Serialises a matrix to CSV, TSV, Markdown and HTML. Pure functions, no DOM.
import { widthOf, type Matrix } from "./extract";
import { cellHtml } from "./links";

export interface CsvOptions {
  delimiter?: string;
  /** Prepend a UTF-8 BOM so Excel opens non-ASCII text correctly. */
  bom?: boolean;
  /** Neutralise cells Excel would run as formulas (=, @, or +/- that are not numbers). */
  escapeFormulas?: boolean;
}

const NUMBER_LIKE = /^[+-]?[\d.,\s]*\d[\d.,\s%]*$/;

export function guardFormula(v: string): string {
  // Spreadsheets may trim leading whitespace on paste or import, so judge the trimmed value.
  const t = v.trimStart();
  if (/^[\t\r]/.test(v) || /^[=@]/.test(t)) return `'${v}`;
  if (/^[+-]/.test(t) && !NUMBER_LIKE.test(t)) return `'${v}`;
  return v;
}

export function toCSV(m: Matrix, opts: CsvOptions = {}): string {
  const d = opts.delimiter ?? ",";
  const needsQuote = (v: string) => v.includes(d) || /["\r\n]/.test(v) || /^\s|\s$/.test(v);
  const body = m
    .map((row) =>
      row
        .map((raw) => {
          const v = opts.escapeFormulas ? guardFormula(raw) : raw;
          return needsQuote(v) ? `"${v.replace(/"/g, '""')}"` : v;
        })
        .join(d),
    )
    .join("\r\n");
  return (opts.bom ? "﻿" : "") + body;
}

/** Tab-separated, for pasting straight into Excel or Google Sheets. */
export function toTSV(m: Matrix, opts: Pick<CsvOptions, "escapeFormulas"> = {}): string {
  const cell = (raw: string) => {
    const v = raw.replace(/[\t\r\n]+/g, " ");
    return opts.escapeFormulas ? guardFormula(v) : v;
  };
  return m.map((row) => row.map(cell).join("\t")).join("\n");
}

export function toMarkdown(m: Matrix): string {
  if (m.length === 0) return "";
  const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  const width = Math.max(1, widthOf(m));
  const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => esc(row[i] ?? "")).join(" | ")} |`;
  const [head, ...rest] = m;
  return [line(head), `| ${Array(width).fill("---").join(" | ")} |`, ...rest.map(line)].join("\n");
}

/** HTML table. With `links`, Markdown-style [text](url) cells become real anchors (http/https/mailto). */
export function toHTML(m: Matrix, opts: { links?: boolean } = {}): string {
  if (m.length === 0) return "<table></table>";
  const [head, ...rest] = m;
  const tr = (row: string[], tag: string) =>
    `<tr>${row.map((v) => `<${tag}>${cellHtml(v, opts.links ?? false)}</${tag}>`).join("")}</tr>`;
  return `<table><thead>${tr(head, "th")}</thead><tbody>${rest.map((r) => tr(r, "td")).join("")}</tbody></table>`;
}

export type Format = "csv" | "tsv" | "markdown" | "html";

export function serialise(m: Matrix, format: Format): string {
  switch (format) {
    case "csv":
      return toCSV(m, { escapeFormulas: true });
    case "tsv":
      return toTSV(m, { escapeFormulas: true });
    case "markdown":
      return toMarkdown(m);
    case "html":
      return toHTML(m);
  }
}
