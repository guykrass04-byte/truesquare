// Writes a matrix to a real .xlsx file (Office Open XML), zipped with fflate. Pure functions, no DOM.
//
// Only the .xlsx export turns text into numbers. Each column's decimal separator is worked out
// from its own values, so "1,420" becomes 1420 on an English page and "1.420,5" becomes 1420.5
// on a German one. Anything ambiguous, ID-like or too long to be exact stays text.
// Strings are always written as strings, never formulas, so a page cannot plant "=CMD()" here.
import { strToU8, zipSync } from "fflate";
import { ExportError } from "./errors";
import { widthOf, type Matrix } from "./extract";

export type Decimal = "." | ",";

export interface ParsedNumber {
  value: number;
  /** Excel number format code; "General" when the plain number already looks right. */
  format: string;
}

export interface XlsxOptions {
  sheetName?: string;
  /** Rows at the top kept as text, bolded and frozen. Default 1. */
  headerRows?: number;
  /** Turn number-looking text into real numbers. Default true. */
  numbers?: boolean;
  /** Decimal separator to assume when a column gives no evidence either way (e.g. only "1,420"). */
  decimalHint?: Decimal;
}

export const MAX_ROWS = 1_048_576;
export const MAX_COLS = 16_384;
const MAX_CELL_CHARS = 32_767;
const MAX_SIGNIFICANT_DIGITS = 15; // beyond this Excel silently rounds, so card numbers and IDs stay text

const CURRENCY = "$€£¥₹₩₽₺₫₱₦¢";
const CURRENCY_PREFIX = new RegExp(`^([${CURRENCY}])\\s?`);
const CURRENCY_SUFFIX = new RegExp(`(\\s?)([${CURRENCY}])$`);

// ---------- numbers ----------

function normaliseSpaces(raw: string): string {
  return raw.replace(/[    ]/g, " ").replace(/−/g, "-").trim();
}

/** The separator a single value votes for as its decimal mark, or null when it can't tell. */
function decimalVote(raw: string): Decimal | null {
  const run = normaliseSpaces(raw).match(/\d[\d.,]*\d|\d/)?.[0];
  if (!run) return null;
  const lastDot = run.lastIndexOf(".");
  const lastComma = run.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) return lastDot > lastComma ? "." : ",";
  const sep: Decimal | null = lastDot >= 0 ? "." : lastComma >= 0 ? "," : null;
  if (!sep) return null;
  const count = run.split(sep).length - 1;
  if (count > 1) return sep === "." ? "," : "."; // repeated: it's the thousands separator
  const after = run.length - run.lastIndexOf(sep) - 1;
  return after === 3 ? null : sep; // "1,420" could be either
}

/** Works out a column's decimal separator from all of its values. null means conflicting evidence. */
export function inferDecimal(values: string[], hint: Decimal = "."): Decimal | null {
  let dot = 0;
  let comma = 0;
  for (const v of values) {
    const vote = decimalVote(v);
    if (vote === ".") dot++;
    else if (vote === ",") comma++;
  }
  if (dot && comma) return null;
  if (dot) return ".";
  if (comma) return ",";
  return hint;
}

/** One decimal separator per column, decided from that column's body values (below the header rows). */
export function columnDecimals(m: Matrix, headerRows: number, hint: Decimal): (Decimal | null)[] {
  const decimals: (Decimal | null)[] = [];
  const width = widthOf(m);
  for (let c = 0; c < width; c++) {
    const col: string[] = [];
    for (let r = headerRows; r < m.length; r++) if (m[r][c]) col.push(m[r][c]);
    decimals.push(inferDecimal(col, hint));
  }
  return decimals;
}

/** Parses displayed text as a number, or returns null to keep it as text. */
export function parseNumber(raw: string, decimal: Decimal): ParsedNumber | null {
  let s = normaliseSpaces(raw);
  if (!s || s.length > 40) return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true; // accounting style: (1,234) is -1234
    s = s.slice(1, -1).trim();
  }
  const takeSign = () => {
    if (/^[+-]/.test(s)) {
      if (s[0] === "-") negative = !negative;
      s = s.slice(1).trim();
      return true;
    }
    return false;
  };
  const signed = takeSign();

  let prefix = "";
  let suffix = "";
  const pre = s.match(CURRENCY_PREFIX);
  if (pre) {
    prefix = pre[1];
    s = s.slice(pre[0].length);
    if (!signed) takeSign(); // "$-5"
  } else {
    const suf = s.match(CURRENCY_SUFFIX);
    if (suf) {
      suffix = suf[1] + suf[2];
      s = s.slice(0, -suf[0].length);
    }
  }

  let percent = false;
  if (!prefix && !suffix && /\s?%$/.test(s)) {
    percent = true;
    s = s.replace(/\s?%$/, "");
  }

  const group = decimal === "." ? "," : ".";
  const d = decimal === "." ? "\\." : ",";
  const g = group === "." ? "\\." : ",";
  const grouped = new RegExp(`^(\\d{1,3}(?:${g}\\d{3})+|\\d{1,3}(?: \\d{3})+)(?:${d}(\\d+))?$`);
  const plain = new RegExp(`^(\\d*)(?:${d}(\\d+))?$`);

  let intPart: string;
  let frac: string;
  let usedGrouping: boolean;
  const gm = s.match(grouped);
  if (gm) {
    intPart = gm[1].replace(/[^\d]/g, "");
    frac = gm[2] ?? "";
    usedGrouping = true;
  } else {
    const pm = s.match(plain);
    if (!pm || (!pm[1] && !pm[2])) return null;
    intPart = pm[1];
    frac = pm[2] ?? "";
    usedGrouping = false;
    if (intPart.length > 1 && intPart.startsWith("0")) return null; // "007", "0123": codes, not numbers
  }
  if ((intPart + frac).replace(/^0+/, "").length > MAX_SIGNIFICANT_DIGITS) return null;

  let value = Number(`${intPart || "0"}.${frac || "0"}`);
  if (!Number.isFinite(value)) return null;
  if (percent) value /= 100;
  if (negative) value = -value;
  if (Object.is(value, -0)) value = 0;

  const digits = (usedGrouping || prefix || suffix ? "#,##0" : "0") + (frac ? "." + "0".repeat(frac.length) : "");
  let format: string;
  if (percent) format = digits.replace("#,##", "") + "%";
  else if (prefix) format = `"${prefix}"${digits}`;
  else if (suffix) format = `${digits}"${suffix}"`;
  else format = digits === "0" ? "General" : digits;
  return { value, format };
}

// Languages that write 1.234,5 when a page gives no other clue.
const COMMA_DECIMAL_LANGS = new Set(
  "de fr es it pt nl ru pl tr sv da nb nn no fi cs sk hu ro id vi uk el bg hr sl sr lt lv et ca eu gl az kk be is".split(" "),
);
const DOT_DECIMAL_EXCEPTIONS = new Set(["es-mx", "es-us", "es-419", "de-ch", "it-ch", "fr-ch"]);

/** The decimal separator a page's lang attribute suggests (e.g. "de-DE" → ","). */
export function decimalForLang(lang: string | null | undefined): Decimal {
  const l = (lang ?? "").trim().toLowerCase();
  if (!l || DOT_DECIMAL_EXCEPTIONS.has(l)) return ".";
  return COMMA_DECIMAL_LANGS.has(l.split(/[-_]/)[0]) ? "," : ".";
}

// ---------- xml helpers ----------

const BUILTIN_FORMATS: Record<string, number> = { General: 0, "0": 1, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9, "0.00%": 10 };

function xmlText(v: string): string {
  return v
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "") // lone surrogates
    .replace(/_x([0-9a-fA-F]{4})_/g, "_x005F_x$1_") // otherwise Excel decodes "_x0041_" as "A"
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
const xmlAttr = (v: string) => xmlText(v).replace(/"/g, "&quot;");

export function columnName(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    name = String.fromCharCode(65 + r) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

export function safeSheetName(name: string | undefined): string {
  const s = (name ?? "")
    .replace(/[\\/?*[\]:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^'+|'+$/g, "")
    .slice(0, 31)
    .trim();
  return s || "Sheet1";
}

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// ---------- writer ----------

export function toXLSX(m: Matrix, opts: XlsxOptions = {}): Uint8Array {
  const headerRows = Math.max(0, opts.headerRows ?? 1);
  const width = Math.max(1, widthOf(m));
  if (m.length > MAX_ROWS) throw new ExportError(`Excel holds at most ${MAX_ROWS.toLocaleString("en")} rows. Use CSV for this table.`);
  if (width > MAX_COLS) throw new ExportError(`Excel holds at most ${MAX_COLS.toLocaleString("en")} columns. Use CSV for this table.`);

  const decimals = opts.numbers === false ? [] : columnDecimals(m, headerRows, opts.decimalHint ?? ".");

  // Styles: 0 = default, 1 = bold header, then one per number format actually used.
  const styleOf = new Map<string, number>();
  const customFormats: [number, string][] = [];
  const xfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  ];
  const styleFor = (format: string): number => {
    if (format === "General") return 0;
    let s = styleOf.get(format);
    if (s !== undefined) return s;
    let id = BUILTIN_FORMATS[format];
    if (id === undefined) {
      id = 164 + customFormats.length;
      customFormats.push([id, format]);
    }
    s = xfs.length;
    xfs.push(`<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`);
    styleOf.set(format, s);
    return s;
  };

  const strings: string[] = [];
  const stringIndex = new Map<string, number>();
  let stringRefs = 0;
  const widths = new Array<number>(width).fill(0);

  const rows: string[] = [];
  for (let r = 0; r < m.length; r++) {
    const cells: string[] = [];
    const isHeader = r < headerRows;
    for (let c = 0; c < width; c++) {
      let v = m[r][c] ?? "";
      if (!v) continue;
      if (v.length > MAX_CELL_CHARS) v = v.slice(0, MAX_CELL_CHARS);
      if (r < 1000) widths[c] = Math.max(widths[c], Math.min(v.length, 60));
      const ref = `${columnName(c)}${r + 1}`;
      const dec = decimals[c];
      const num = !isHeader && dec ? parseNumber(v, dec) : null;
      if (num) {
        const s = styleFor(num.format);
        cells.push(`<c r="${ref}"${s ? ` s="${s}"` : ""}><v>${num.value}</v></c>`);
        continue;
      }
      let idx = stringIndex.get(v);
      if (idx === undefined) {
        idx = strings.length;
        strings.push(v);
        stringIndex.set(v, idx);
      }
      stringRefs++;
      cells.push(`<c r="${ref}"${isHeader ? ' s="1"' : ""} t="s"><v>${idx}</v></c>`);
    }
    rows.push(`<row r="${r + 1}">${cells.join("")}</row>`);
  }

  const lastRef = `${columnName(width - 1)}${Math.max(1, m.length)}`;
  const freeze =
    headerRows > 0 && m.length > headerRows
      ? `<pane ySplit="${headerRows}" topLeftCell="A${headerRows + 1}" activePane="bottomLeft" state="frozen"/>` +
        `<selection pane="bottomLeft" activeCell="A${headerRows + 1}" sqref="A${headerRows + 1}"/>`
      : "";
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(8, w + 2)}" customWidth="1"/>`)
    .join("");

  const sheet =
    `${HEAD}<worksheet xmlns="${NS}" xmlns:r="${NS_R}">` +
    `<dimension ref="A1:${lastRef}"/>` +
    `<sheetViews><sheetView workbookViewId="0">${freeze}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${cols}</cols>` +
    `<sheetData>${rows.join("")}</sheetData>` +
    `</worksheet>`;

  const sst =
    `${HEAD}<sst xmlns="${NS}" count="${stringRefs}" uniqueCount="${strings.length}">` +
    strings.map((s) => `<si><t xml:space="preserve">${xmlText(s)}</t></si>`).join("") +
    `</sst>`;

  const numFmts = customFormats.length
    ? `<numFmts count="${customFormats.length}">${customFormats
        .map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${xmlAttr(code)}"/>`)
        .join("")}</numFmts>`
    : "";
  const styles =
    `${HEAD}<styleSheet xmlns="${NS}">${numFmts}` +
    `<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
    `<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>` +
    `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    `</styleSheet>`;

  const workbook =
    `${HEAD}<workbook xmlns="${NS}" xmlns:r="${NS_R}">` +
    `<sheets><sheet name="${xmlAttr(safeSheetName(opts.sheetName))}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const rel = (id: string, type: string, target: string) =>
    `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const RELS_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
  const rootRels = `${HEAD}<Relationships xmlns="${RELS_NS}">${rel("rId1", "officeDocument", "xl/workbook.xml")}</Relationships>`;
  const workbookRels =
    `${HEAD}<Relationships xmlns="${RELS_NS}">` +
    rel("rId1", "worksheet", "worksheets/sheet1.xml") +
    rel("rId2", "styles", "styles.xml") +
    rel("rId3", "sharedStrings", "sharedStrings.xml") +
    `</Relationships>`;

  const CT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const contentTypes =
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>` +
    `<Override PartName="/xl/sharedStrings.xml" ContentType="${CT}.sharedStrings+xml"/>` +
    `</Types>`;

  return zipSync(
    {
      "[Content_Types].xml": strToU8(contentTypes),
      "_rels/.rels": strToU8(rootRels),
      "xl/workbook.xml": strToU8(workbook),
      "xl/_rels/workbook.xml.rels": strToU8(workbookRels),
      "xl/worksheets/sheet1.xml": strToU8(sheet),
      "xl/styles.xml": strToU8(styles),
      "xl/sharedStrings.xml": strToU8(sst),
    },
    { level: 6 },
  );
}
