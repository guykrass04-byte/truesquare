// Rewrites numbers for pasting into the reader's spreadsheet. Pure functions, no DOM.
//
// Excel and Google Sheets read pasted text with the reader's locale, not the page's. Pasting a
// German page's "652.230" (652,230) into an English Excel gives 652.23, and an English "1,420"
// into a German Excel gives 1,42. So for "Copy for Excel / Sheets" only, every number we can read
// with certainty is rewritten without thousands separators and with the reader's decimal mark.
// Ambiguous columns, codes, dates and everything else are left exactly as displayed.
import type { Matrix } from "./extract";
import { inferDecimal, parseNumber, type Decimal } from "./xlsx";

export interface LocaliseOptions {
  /** Decimal mark the page most likely uses when a column gives no evidence (from <html lang>). */
  pageDecimal?: Decimal;
  /** Decimal mark of the reader's spreadsheet (from the browser locale). */
  readerDecimal?: Decimal;
  headerRows?: number;
}

/** The decimal mark a locale writes, e.g. "de-DE" → ",", "en-IN" → ".". */
export function decimalOfLocale(locale?: string): Decimal {
  try {
    const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal");
    return part?.value === "," ? "," : ".";
  } catch {
    return ".";
  }
}

function render(raw: string, decimal: Decimal, reader: Decimal): string | null {
  const parsed = parseNumber(raw, decimal);
  if (!parsed) return null;
  const { value, format } = parsed;
  const frac = format.match(/\.(0+)/)?.[1].length ?? 0;
  const percent = format.endsWith("%");
  const prefix = format.match(/^"([^"]*)"/)?.[1] ?? "";
  const suffix = format.match(/"([^"]*)"$/)?.[1] ?? "";
  const shown = percent ? value * 100 : value;
  let digits = Math.abs(shown).toFixed(frac);
  if (reader === ",") digits = digits.replace(".", ",");
  return `${shown < 0 ? "-" : ""}${prefix}${digits}${percent ? "%" : ""}${suffix}`;
}

export function localiseNumbers(m: Matrix, opts: LocaliseOptions = {}): Matrix {
  const headerRows = Math.max(0, opts.headerRows ?? 1);
  const reader = opts.readerDecimal ?? ".";
  const width = m.reduce((w, r) => Math.max(w, r.length), 0);
  const decimals: (Decimal | null)[] = [];
  for (let c = 0; c < width; c++) {
    const col: string[] = [];
    for (let r = headerRows; r < m.length; r++) if (m[r][c]) col.push(m[r][c]);
    decimals.push(inferDecimal(col, opts.pageDecimal ?? "."));
  }
  return m.map((row, r) =>
    r < headerRows
      ? row
      : row.map((v, c) => {
          const dec = decimals[c];
          return (v && dec && render(v, dec, reader)) || v;
        }),
  );
}
