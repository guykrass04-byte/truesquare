// The picker panel. Lives in a Shadow DOM so the page's CSS can't touch it, and vice versa.
//
// Layout: a fixed header (drag handle, help, collapse, close), a scrolling body (tables, options,
// preview, column picker) and a fixed footer (export actions, status, the trust line), so the
// actions never scroll out of reach. Colours are tokens on .panel, swapped once for dark mode.
import {
  applyPlan,
  columnLabels,
  defaultPlan,
  moveColumn,
  selectedColumns,
  toggleColumn,
  widthOf,
  type ColumnPlan,
} from "../core/columns";
import { findTables, type Candidate } from "../core/detect";
import { ClipboardBlocked, ExportError } from "../core/errors";
import { dropEmpty, type Matrix } from "../core/extract";
import { toCSV, toHTML, toMarkdown, toTSV, type Format } from "../core/format";
import { splitLinks } from "../core/links";
import { decimalOfLocale, localiseNumbers } from "../core/localise";
import { detectPaging, type PagingHint } from "../core/paging";
import { decimalForLang, inferDecimal, parseNumber, toXLSX } from "../core/xlsx";
import { ICONS, markSvg, type IconName } from "./mark";

export type Action = Format | "csv-download" | "xlsx-download";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Options and the last-used action, kept in chrome.storage.local (never synced, never sent). */
export interface Prefs {
  links: boolean;
  skipEmpty: boolean;
  last?: Action;
}
export interface PrefsStore {
  load(): Promise<Partial<Prefs>>;
  save(p: Prefs): void;
}

export interface OverlayDeps {
  copy?: (text: string) => Promise<void>;
  download?: (filename: string, data: string | Uint8Array, mime: string) => void;
  /** The reader's locale, for "Copy for Excel / Sheets" numbers. Defaults to the browser's. */
  readerLocale?: string;
  /** Where options are remembered. Defaults to chrome.storage.local when available. */
  prefs?: PrefsStore;
  /** Opens the help page. Defaults to asking the service worker to open help.html. */
  openHelp?: () => void;
}

export interface Overlay {
  host: HTMLElement;
  candidates: Candidate[];
  select(index: number): void;
  exportSelected(action: Action): Promise<string | Uint8Array>;
  destroy(): void;
}

const HOST_ID = "truesquare-host";
const REVIEWS_URL = "https://chromewebstore.google.com/detail/truesquare-table-to-csv-e/igommpdkjlafagbocihikhjmaoimijci/reviews";
const PREVIEW_ROWS = 6;
/** Above this many rows, reading or exporting yields a frame first so the "Reading…" status paints. */
export const BUSY_ROWS = 3000;
const FEEDBACK_MS = 1600;
/** Live regions added in the same task as their first message are often skipped by screen readers. */
const LIVE_READY_MS = 120;

const CSS = `
:host { all: initial; }
/* Tokens live on :host so the page outline (.box) shares them with the panel.
   --accent-fg is the accent used as a foreground on neutral surfaces: links, ticks, the last-used dot. */
:host {
  --bg: #ffffff; --fg: #1c1917; --muted: #57534e; --line: #e7e5e4; --border: #d6d3d1;
  --hover: #f5f5f4; --btn: #fafaf9; --sel-bg: #eff6ff; --sel-border: #93c5fd; --accent-fg: #1d4ed8;
  --accent: #1d4ed8; --accent-hover: #1e40af; --on-accent: #ffffff; --ring: #1d4ed8;
  --ok: #15803d; --ok-bg: #f0fdf4; --on-ok: #ffffff; --err: #b91c1c; --err-bg: #fef2f2; --warn: #92400e; --warn-bg: #fffbeb;
  --outline-fill: rgba(29,78,216,.08);
  --shadow: 0 12px 32px rgba(28,25,23,.18), 0 2px 6px rgba(28,25,23,.08);
}
@media (prefers-color-scheme: dark) {
  :host {
    --bg: #1c1917; --fg: #f5f5f4; --muted: #a8a29e; --line: #292524; --border: #44403c;
    --hover: #292524; --btn: #292524; --sel-bg: #172554; --sel-border: #1e40af; --accent-fg: #60a5fa;
    --accent: #1d4ed8; --accent-hover: #2563eb; --ring: #60a5fa;
    --ok: #4ade80; --ok-bg: #052e16; --on-ok: #052e16; --err: #fca5a5; --err-bg: #450a0a; --warn: #fcd34d; --warn-bg: #422006;
    --shadow: 0 12px 32px rgba(0,0,0,.5), 0 2px 6px rgba(0,0,0,.4);
  }
}
[hidden] { display: none !important; }
* { box-sizing: border-box; }
.panel {
  color-scheme: light dark; /* native checkboxes and scrollbars follow the same preference as the tokens */
  position: fixed; top: 16px; right: 16px; width: min(360px, calc(100vw - 32px)); max-height: calc(100vh - 32px);
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 12px;
  box-shadow: var(--shadow); z-index: 2147483647;
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.panel[data-side="left"] { right: auto; left: 16px; }
.panel ::selection { background: var(--sel-bg); color: var(--fg); }
.panel :focus { outline: none; }
.panel :focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.panel * { scrollbar-width: thin; scrollbar-color: var(--border) transparent; }
svg { display: block; flex: none; }
button { font: inherit; color: inherit; }
p, .status { text-wrap: pretty; }

.head { display: flex; align-items: center; gap: 6px; padding: 8px 8px 8px 6px; border-bottom: 1px solid var(--line);
  cursor: grab; user-select: none; touch-action: none; }
.head.dragging { cursor: grabbing; }
.dragicon { color: var(--muted); opacity: .7; }
.head:hover .dragicon { opacity: 1; }
.brand { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; font-weight: 650; font-size: 14px; letter-spacing: -0.01em; }
.iconbtn { width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 8px;
  background: none; color: var(--muted); cursor: pointer; }
.iconbtn:hover { background: var(--hover); color: var(--fg); }
.panel.collapsed .body, .panel.collapsed .foot { display: none; }
.panel.collapsed .head { border-bottom: 0; }

.body { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 10px 12px 4px; }
.hint { margin: 0 0 6px; color: var(--muted); font-size: 12px; }
ul.tables { list-style: none; margin: 0 0 10px; padding: 0; max-height: 196px; overflow: auto; overscroll-behavior: contain; }
.item { display: flex; align-items: flex-start; gap: 8px; width: 100%; text-align: left; padding: 7px 8px;
  border: 1px solid transparent; border-radius: 8px; background: none; cursor: pointer; font-size: 13px; }
li + li .item { margin-top: 2px; }
.item:hover { background: var(--hover); }
.item:focus-visible, .mv:focus-visible, .pvwrap:focus-visible { outline-offset: -2px; } /* inside scrolling lists, an outer ring is clipped */
.item[aria-current="true"] { background: var(--sel-bg); border-color: var(--sel-border); }
.item .tick { width: 16px; height: 16px; margin-top: 1px; color: var(--accent-fg); visibility: hidden; }
.item[aria-current="true"] .tick { visibility: visible; }
.item .name { flex: 1; min-width: 0; }
.item[aria-current="true"] .name { font-weight: 600; }
.meta { display: block; color: var(--muted); font-weight: 400; font-size: 12px; font-variant-numeric: tabular-nums; }
.empty { padding: 8px 2px 12px; color: var(--muted); }

.opts { display: flex; flex-direction: column; gap: 4px; margin: 0 0 10px; padding: 0; border: 0; font-size: 12px; }
.opts label { display: flex; align-items: center; gap: 6px; cursor: pointer; }
.opthelp { margin: -2px 0 2px 20px; color: var(--muted); font-size: 12px; }
input[type="checkbox"] { accent-color: var(--accent); width: 14px; height: 14px; margin: 0; }

.pvhead { background: var(--bg); }
.preview:has(details.cols[open]) .pvhead { position: sticky; top: -10px; z-index: 1; margin-top: -10px; padding-top: 10px; padding-bottom: 6px; }
.preview:has(details.cols[open]) .pvwrap { max-height: 112px; }
.pmeta { color: var(--muted); font-size: 12px; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
.pvwrap { overflow: auto; overscroll-behavior: contain; max-height: 176px; border: 1px solid var(--line); border-radius: 8px; }
.pvwrap.more { -webkit-mask-image: linear-gradient(to right, #000 82%, transparent);
  mask-image: linear-gradient(to right, #000 82%, transparent); }
table.pv { border-collapse: collapse; font-size: 12px; width: max-content; min-width: 100%; font-variant-numeric: tabular-nums; }
.pv th, .pv td { padding: 4px 8px; border-bottom: 1px solid var(--line); text-align: left; max-width: 168px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pv .num { text-align: right; }
.pv tr:last-child td { border-bottom: 0; }
.pv th { position: sticky; top: 0; background: var(--hover); font-weight: 600; }
.pnote { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
.paged { display: flex; align-items: flex-start; gap: 6px; margin: 0 0 8px; padding: 6px 8px; border-radius: 8px;
  background: var(--warn-bg); color: var(--warn); font-size: 12px; }
.paged svg { margin-top: 1px; }

details.cols { margin: 8px 0 6px; font-size: 12px; }
details.cols summary { cursor: pointer; padding: 4px 0; font-weight: 600; }
.coltools { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; margin: 2px 0 4px; }
.keyhint { margin-left: auto; color: var(--muted); }
.link { background: none; border: 0; padding: 2px 0; color: var(--accent-fg); cursor: pointer; font-size: 12px;
  text-decoration: underline; text-underline-offset: 2px; }
.link:disabled { color: var(--muted); text-decoration: none; cursor: default; }
ol.collist { list-style: none; margin: 0; padding: 0; max-height: 200px; overflow: auto; overscroll-behavior: contain; }
.col { display: flex; align-items: center; gap: 4px; padding: 2px 0; border-radius: 6px; }
.col.dragover { background: var(--sel-bg); }
.col .grip { width: 20px; height: 24px; display: grid; place-items: center; color: var(--muted); cursor: grab; }
.col label { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; overflow: hidden; white-space: nowrap; cursor: pointer; }
.col label span { overflow: hidden; text-overflow: ellipsis; }
.col.off label span { color: var(--muted); text-decoration: line-through; }
.mv { width: 28px; height: 28px; display: grid; place-items: center; padding: 0; border: 1px solid var(--border);
  border-radius: 6px; background: var(--btn); cursor: pointer; }
.mv:hover:not(:disabled) { background: var(--hover); }
.mv:disabled { opacity: .35; cursor: default; }

.foot { flex: none; border-top: 1px solid var(--line); padding: 10px 12px; background: var(--bg); }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 6px 10px;
  border: 1px solid var(--border); border-radius: 8px; background: var(--btn); cursor: pointer; font-size: 12px; }
.btn:hover:not(:disabled) { background: var(--hover); }
.btn.primary { width: 100%; min-height: 38px; font-size: 13px; font-weight: 600; background: var(--accent);
  border-color: var(--accent); color: var(--on-accent); }
.btn.primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
.btn.done { background: var(--ok-bg); border-color: var(--ok); color: var(--ok); }
.btn.primary.done { background: var(--ok); border-color: var(--ok); color: var(--on-ok); }
.btn.recent::after { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--accent-fg); }
.btn:disabled { opacity: .45; cursor: default; }
.sub { margin: 4px 0 6px; color: var(--muted); font-size: 12px; }
@media (max-height: 640px) { .foot { padding: 8px 12px; } .sub { display: none; } .fine { margin-top: 6px; } }
.group { display: grid; grid-template-columns: 64px 1fr; align-items: center; gap: 6px; margin-top: 6px; }
.group > span { color: var(--muted); font-size: 12px; }
.row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.span2 { grid-column: span 2; }
.status { display: flex; align-items: flex-start; gap: 6px; min-height: 18px; margin: 8px 0 0; color: var(--muted); font-size: 12px; }
.status:empty { display: none; }
.status[data-kind="ok"] { color: var(--ok); }
.status[data-kind="warn"] { color: var(--warn); }
.status[data-kind="error"] { color: var(--err); background: var(--err-bg); padding: 6px 8px; border-radius: 8px; }
.status[data-kind="error"] svg { margin-top: 1px; }
.fine { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 8px; margin: 8px 0 0; }
.trust { margin: 0; color: var(--muted); font-size: 12px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

.box { position: fixed; pointer-events: none; border: 2px solid var(--accent); background: var(--outline-fill);
  border-radius: 4px; z-index: 2147483646; display: none; }
`;

async function defaultCopy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Some pages block the async clipboard API; fall back to the legacy path.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (!ok) throw new ClipboardBlocked("Clipboard blocked on this page");
  }
}

function defaultDownload(filename: string, data: string | Uint8Array, mime: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// chrome.* is typed by @types/chrome but absent in tests and on plain pages.
const chromeApi = (): typeof chrome | undefined => (globalThis as { chrome?: typeof chrome }).chrome;

function chromePrefs(): PrefsStore | undefined {
  const local = chromeApi()?.storage?.local;
  if (!local) return undefined;
  return {
    load: async () => ((await local.get("truesquare")).truesquare as Partial<Prefs>) ?? {},
    save: (p) => void local.set({ truesquare: p }).catch(() => {}),
  };
}

function defaultOpenHelp(): void {
  const runtime = chromeApi()?.runtime;
  if (runtime?.sendMessage) void runtime.sendMessage({ type: "truesquare:open-help" }).catch(() => {});
}

export function fileNameFor(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return `${base || "table"}.${ext}`;
}

/** "10 rows + header": the first row is the header in every export, so it isn't counted as data. */
export function rowsText(total: number): string {
  if (total <= 0) return "no rows";
  if (total === 1) return "header only";
  const n = total - 1;
  return `${n.toLocaleString("en")} ${n === 1 ? "row" : "rows"} + header`;
}

const dataRows = (m: Matrix) => {
  const n = Math.max(0, m.length - 1);
  return `${n.toLocaleString("en")} ${n === 1 ? "row" : "rows"}`;
};

/** Columns where at least 80% of the (sampled) body cells read as numbers: right-aligned in the preview. */
export function numericColumns(m: Matrix, hint: "." | "," = "."): boolean[] {
  const body = m.slice(1, 201);
  return (m[0] ?? []).map((_, c) => {
    const vals = body.map((r) => r[c] ?? "").filter(Boolean);
    if (vals.length === 0) return false;
    const dec = inferDecimal(vals, hint);
    if (!dec) return false;
    return vals.filter((v) => parseNumber(v, dec)).length / vals.length >= 0.8;
  });
}

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e.textContent = text;
  return e;
}

function icon(name: IconName): HTMLSpanElement {
  const s = el("span", { class: `i i-${name}` });
  s.style.display = "contents";
  s.innerHTML = ICONS[name]; // static, authored SVG from mark.ts
  return s;
}

interface ActionSpec {
  id: Action;
  label: string;
  /** The accessible name: visible labels are short ("CSV"), names say what happens ("Copy as CSV"). */
  name: string;
  done: string;
  title: string;
  download: boolean;
}
const ACTIONS: ActionSpec[] = [
  { id: "tsv", label: "Copy for Excel / Sheets", name: "Copy for Excel / Sheets", done: "Copied", title: "Tab-separated, with numbers in your local format", download: false },
  { id: "csv", label: "CSV", name: "Copy as CSV", done: "Copied", title: "Copy as comma-separated values", download: false },
  { id: "markdown", label: "Markdown", name: "Copy as Markdown", done: "Copied", title: "Copy as a Markdown table, for docs, READMEs and chats", download: false },
  { id: "html", label: "HTML", name: "Copy as HTML", done: "Copied", title: "Copy as an HTML table", download: false },
  { id: "xlsx-download", label: "Excel (.xlsx)", name: "Download Excel (.xlsx) file", done: "Sent", title: "Download an Excel file with real numbers", download: true },
  { id: "csv-download", label: "CSV", name: "Download CSV file", done: "Sent", title: "Download a CSV file (UTF-8, opens cleanly in Excel)", download: true },
];
const spec = (id: Action) => ACTIONS.find((a) => a.id === id)!;

export function mountOverlay(deps: OverlayDeps = {}): Overlay {
  document.getElementById(HOST_ID)?.remove();
  const copy = deps.copy ?? defaultCopy;
  const download = deps.download ?? defaultDownload;
  const prefsStore = deps.prefs ?? chromePrefs();
  const openHelp = deps.openHelp ?? defaultOpenHelp;
  const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const pasteKey = /Mac|iPhone|iPad/.test(navigator.platform ?? "") ? "⌘V" : "Ctrl+V";
  const pageDecimal = decimalForLang(document.documentElement.lang);

  const host = el("div", { id: HOST_ID });
  const root = host.attachShadow({ mode: "open" });
  const style = el("style");
  style.textContent = CSS;
  const box = el("div", { class: "box" });
  const panel = el("div", { class: "panel", role: "dialog", "aria-label": "TrueSquare table exporter" });

  // Header: the whole bar is the drag handle (double-click puts the panel back); its buttons are not.
  const head = el("div", { class: "head", title: "Drag to move. Double-click to put it back." });
  const dragIcon = el("span", { class: "dragicon" });
  dragIcon.append(icon("grip"));
  const brand = el("div", { class: "brand" });
  const mark = el("span");
  mark.innerHTML = markSvg;
  brand.append(mark, el("span", {}, "TrueSquare"));
  const helpBtn = el("button", { class: "iconbtn", type: "button", "aria-label": "How TrueSquare works", title: "How TrueSquare works" });
  helpBtn.append(icon("help"));
  const collapseBtn = el("button", { class: "iconbtn", type: "button", "aria-label": "Collapse panel", "aria-expanded": "true", title: "Collapse" });
  collapseBtn.append(icon("collapse"));
  const closeBtn = el("button", { class: "iconbtn", type: "button", "aria-label": "Close", title: "Close (Esc)" });
  closeBtn.append(icon("close"));
  head.append(dragIcon, brand, helpBtn, collapseBtn, closeBtn);

  // Body: tables, options, preview, column picker.
  const body = el("div", { class: "body" });
  const hint = el("p", { class: "hint" }, "Pick a table to preview and export it.");
  const list = el("ul", { class: "tables", "aria-label": "Tables on this page" });

  const opts = el("fieldset", { class: "opts" });
  const legend = el("legend", { class: "sr" }, "Export options");
  const linksLabel = el("label");
  const linksBox = el("input", { type: "checkbox", name: "links", "aria-describedby": "ts-links-help" }) as HTMLInputElement;
  linksLabel.append(linksBox, "Include link URLs");
  const linksHelp = el("p", { class: "opthelp", id: "ts-links-help" }, "Spreadsheets get a URL column, HTML gets real links, Markdown keeps [text](url).");
  linksHelp.hidden = true;
  const emptyLabel = el("label");
  const emptyBox = el("input", { type: "checkbox", name: "skipEmpty" }) as HTMLInputElement;
  emptyBox.checked = true;
  emptyLabel.append(emptyBox, "Skip empty rows and columns");
  opts.append(legend, linksLabel, linksHelp, emptyLabel);

  const preview = el("section", { class: "preview", "aria-label": "Preview" });
  preview.hidden = true;
  const pvhead = el("div", { class: "pvhead" });
  const previewMeta = el("div", { class: "pmeta" });
  const previewWrap = el("div", { class: "pvwrap", role: "region", tabindex: "0", "aria-label": "Preview of the export" });
  const previewNote = el("p", { class: "pnote" });
  previewNote.hidden = true;
  const pagedNote = el("p", { class: "paged" });
  pagedNote.hidden = true;
  pvhead.append(previewMeta, previewWrap, previewNote);
  const colsDetails = el("details", { class: "cols" });
  const colsSummary = el("summary");
  const colTools = el("div", { class: "coltools" });
  const allBtn = el("button", { class: "link", type: "button" }, "Select all");
  const noneBtn = el("button", { class: "link", type: "button" }, "Select none");
  const resetBtn = el("button", { class: "link", type: "button" }, "Reset order");
  colTools.append(allBtn, noneBtn, resetBtn, el("span", { class: "keyhint" }, "Alt+Up/Down moves a column"));
  const colsList = el("ol", { class: "collist", "aria-label": "Columns to export. Alt+Up and Alt+Down move a column." });
  colsDetails.append(colsSummary, colTools, colsList);
  preview.append(pvhead, colsDetails);
  body.append(hint, list, opts, preview);

  // Footer: actions, status, trust line. Never scrolls.
  const foot = el("div", { class: "foot" });
  const buttons = new Map<Action, HTMLButtonElement>();
  const makeBtn = (id: Action, cls: string) => {
    const a = spec(id);
    const b = el("button", { class: cls, type: "button", "data-format": a.id, title: a.title, "aria-label": a.name }, a.label);
    b.disabled = true;
    buttons.set(a.id, b);
    return b;
  };
  const primary = makeBtn("tsv", "btn primary");
  const sub = el("p", { class: "sub" }, "Numbers paste in your local format.");
  const copyGroup = el("div", { class: "group", role: "group", "aria-label": "Copy as" });
  const copyRow = el("div", { class: "row" });
  copyRow.append(makeBtn("csv", "btn"), makeBtn("markdown", "btn"), makeBtn("html", "btn"));
  copyGroup.append(el("span", {}, "Copy as"), copyRow);
  const dlGroup = el("div", { class: "group", role: "group", "aria-label": "Download" });
  const dlRow = el("div", { class: "row" });
  dlRow.append(makeBtn("xlsx-download", "btn span2"), makeBtn("csv-download", "btn"));
  dlGroup.append(el("span", {}, "Download"), dlRow);
  const status = el("div", { class: "status" });
  const trust = el("p", { class: "trust" }, "Free · No row limit · Nothing leaves this page");
  // A plain link: nothing is counted or stored, and noreferrer keeps the page's address from the store.
  const rate = el("a", { class: "link", href: REVIEWS_URL, target: "_blank", rel: "noopener noreferrer",
    "aria-label": "Rate TrueSquare on the Chrome Web Store (opens in a new tab)" }, "Rate it");
  const fine = el("div", { class: "fine" });
  fine.append(trust, rate);
  // The paged warning lives in the footer, right above Copy: it stays on screen at any height or zoom.
  foot.append(pagedNote, primary, sub, copyGroup, dlGroup, status, fine);

  // Screen-reader announcements: two polite regions used alternately, so repeating the same
  // message ("Copied 10 rows…") is announced again; errors go through an assertive alert.
  const live = [el("div", { class: "sr", role: "status" }), el("div", { class: "sr", role: "status" })];
  const alertRegion = el("div", { class: "sr", role: "alert" });

  panel.append(head, body, foot, ...live, alertRegion);
  root.append(style, box, panel);
  document.documentElement.appendChild(host);

  const candidates = findTables(document);
  const paging: PagingHint[] = candidates.map((c) => detectPaging(c.el));
  let selected = -1;
  let highlighted: Element | null = null;
  let dragged = false;
  let touchedOptions = false;
  let movedHintShown = false;
  let liveTurn = 0;
  let liveReady = false;
  let pendingAnnounce: string | null = null;
  let noColumnsHint = false; // the status line is showing "Pick at least one column"
  const feedbackTimers = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>();

  // Column plans survive switching tables and reopening the panel on this page (not stored).
  const w = window as Window & { __trueSquarePlans?: Map<string, ColumnPlan> };
  const plans = (w.__trueSquarePlans ??= new Map<string, ColumnPlan>());

  const writeLive = (msg: string) => {
    const [now, prev] = liveTurn++ % 2 ? [live[1], live[0]] : [live[0], live[1]];
    prev.textContent = "";
    now.textContent = msg;
  };
  const announce = (msg: string) => {
    if (liveReady) writeLive(msg);
    else pendingAnnounce = msg; // the latest message wins once the regions are in the tree
  };
  setTimeout(() => {
    liveReady = true;
    if (pendingAnnounce && host.isConnected) writeLive(pendingAnnounce);
    pendingAnnounce = null;
  }, LIVE_READY_MS);

  const setStatus = (msg: string, kind: "info" | "ok" | "warn" | "error" = "info") => {
    noColumnsHint = false;
    status.dataset.kind = kind;
    status.replaceChildren();
    if (!msg) return;
    if (kind === "error") status.append(icon("alert"));
    status.append(el("span", {}, msg));
    if (kind === "error") {
      alertRegion.textContent = "";
      alertRegion.textContent = msg;
    } else announce(msg);
  };

  const placeBox = () => {
    if (!highlighted || !highlighted.isConnected) {
      box.style.display = "none";
      return;
    }
    // 4 px of air around the table, so the outline never sits on its caption or border.
    const r = highlighted.getBoundingClientRect();
    Object.assign(box.style, { display: "block", top: `${r.top - 4}px`, left: `${r.left - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
  };
  const highlight = (e: Element | null) => {
    highlighted = e;
    placeBox();
  };

  /** Keeps the panel off the table it is exporting: picks the side that covers less of it. */
  const placePanel = () => {
    if (dragged || selected < 0) return;
    const t = candidates[selected].el.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    if (!t.width || !p.width) return;
    const overlap = (left: number) => {
      const x = Math.max(0, Math.min(left + p.width, t.right) - Math.max(left, t.left));
      const y = Math.max(0, Math.min(p.bottom, t.bottom) - Math.max(p.top, t.top));
      return x * y;
    };
    const right = overlap(window.innerWidth - 16 - p.width);
    const left = overlap(16);
    panel.dataset.side = left < right ? "left" : "right";
    if (Math.min(left, right) > 0 && !movedHintShown && !status.textContent) {
      movedHintShown = true;
      setStatus("Drag the header to move this panel off the table.");
    }
  };

  // Roving tabindex: the list is one Tab stop; arrow keys move inside it.
  const items: HTMLButtonElement[] = [];
  const setRoving = (i: number) => items.forEach((b, j) => (b.tabIndex = j === i ? 0 : -1));

  if (candidates.length === 0) {
    hint.hidden = true;
    list.replaceWith(el("div", { class: "empty" }, "No tables found on this page. If one is still loading, close this panel and click the icon again."));
  }
  candidates.forEach((c, i) => {
    const li = el("li");
    const b = el("button", { class: "item", type: "button", "aria-current": "false", "data-index": String(i) });
    const tick = el("span", { class: "tick" });
    tick.append(icon("check"));
    const name = el("span", { class: "name" }, c.label);
    const meta = `${rowsText(c.rows)} · ${c.cols} ${c.cols === 1 ? "column" : "columns"}${paging[i].paged ? " · paged" : ""}`;
    name.append(el("span", { class: "meta" }, meta));
    b.append(tick, name);
    const back = () => highlight(selected >= 0 ? candidates[selected].el : null);
    b.addEventListener("mouseenter", () => highlight(c.el));
    b.addEventListener("mouseleave", back);
    b.addEventListener("focus", () => {
      highlight(c.el);
      setRoving(i);
    });
    b.addEventListener("blur", back);
    b.addEventListener("click", (e) => {
      api.select(i);
      // Picked from the keyboard (Enter/Space give detail 0): go straight to the main action.
      if (e.detail === 0 && !primary.disabled) primary.focus();
    });
    li.append(b);
    list.append(li);
    items.push(b);
  });
  setRoving(0);
  list.addEventListener("keydown", (e) => {
    const at = items.indexOf(root.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, to))]?.focus();
  });

  // The extracted table is cached per (table, options), so the preview and every export share one read.
  let base: Matrix = [];
  let baseKey = "";
  let plan: ColumnPlan = defaultPlan(0);
  const planKey = () => `${candidates[selected].label}|${widthOf(base)}`;

  const baseMatrix = (): Matrix => {
    const key = `${selected}|${linksBox.checked}|${emptyBox.checked}`;
    if (key !== baseKey) {
      const m = candidates[selected].extract({ links: linksBox.checked ? "markdown" : "text" });
      base = emptyBox.checked ? dropEmpty(m) : m;
      baseKey = key;
      const saved = plans.get(planKey());
      // A different column count (e.g. "skip empty" toggled) makes the old plan meaningless.
      if (saved && saved.order.length === widthOf(base)) plan = saved;
      else if (plan.order.length !== widthOf(base)) plan = defaultPlan(widthOf(base));
    }
    return base;
  };
  const matrix = (): Matrix => applyPlan(baseMatrix(), plan);
  const setPlan = (p: ColumnPlan) => {
    plan = p;
    if (selected >= 0) plans.set(planKey(), p);
  };

  /** `label` is the short name shown in the row; `full` is the whole header, in its tooltip. */
  const columnRow = (src: number, pos: number, label: string, full: string): HTMLLIElement => {
    const on = plan.include[src];
    const li = el("li", { class: on ? "col" : "col off", "data-col": String(src) });
    const grip = el("span", { class: "grip", title: "Drag to reorder", draggable: "true" });
    grip.append(icon("grip"));
    const lab = el("label", { title: full });
    const cb = el("input", { type: "checkbox", "data-col": String(src) }) as HTMLInputElement;
    cb.checked = on;
    cb.addEventListener("change", () => {
      setPlan(toggleColumn(plan, src, cb.checked));
      render();
      colsList.querySelector<HTMLInputElement>(`input[data-col="${src}"]`)?.focus();
    });
    lab.append(cb, el("span", {}, label));
    const mover = (dir: "up" | "down") => {
      const b = el("button", {
        class: "mv",
        type: "button",
        "data-col": String(src),
        "data-dir": dir,
        "aria-label": `Move ${label} ${dir}`,
        title: dir === "up" ? "Move up (Alt+Up)" : "Move down (Alt+Down)",
      });
      b.append(icon(dir));
      b.disabled = dir === "up" ? pos === 0 : pos === plan.order.length - 1;
      b.addEventListener("click", () => move(src, dir === "up" ? -1 : 1, `button[data-col="${src}"][data-dir="${dir}"]`));
      return b;
    };
    li.append(grip, lab, mover("up"), mover("down"));

    // Alt+Up/Down moves the focused column; with Shift it jumps to the top or bottom.
    li.addEventListener("keydown", (e) => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      const step = e.shiftKey ? plan.order.length : 1;
      move(src, e.key === "ArrowUp" ? -step : step, `input[data-col="${src}"]`);
    });
    // Drag and drop by the grip.
    grip.addEventListener("dragstart", (e) => {
      e.dataTransfer?.setData("text/plain", String(src));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
    });
    li.addEventListener("dragover", (e) => {
      e.preventDefault();
      li.classList.add("dragover");
    });
    li.addEventListener("dragleave", () => li.classList.remove("dragover"));
    li.addEventListener("drop", (e) => {
      e.preventDefault();
      li.classList.remove("dragover");
      const from = Number(e.dataTransfer?.getData("text/plain"));
      if (!Number.isInteger(from) || from === src) return;
      move(from, plan.order.indexOf(src) - plan.order.indexOf(from), `input[data-col="${from}"]`);
    });
    return li;
  };

  const move = (src: number, delta: number, refocus: string) => {
    setPlan(moveColumn(plan, src, delta));
    render();
    // Keep keyboard focus on the column that moved.
    const again = colsList.querySelector<HTMLElement>(refocus);
    (again && !(again as HTMLButtonElement).disabled ? again : colsList.querySelector<HTMLElement>(`input[data-col="${src}"]`))?.focus();
  };

  const setEnabled = (on: boolean) => buttons.forEach((b) => (b.disabled = !on));

  const updateFade = () => {
    const over = previewWrap.scrollWidth > previewWrap.clientWidth + 1;
    const atEnd = previewWrap.scrollLeft + previewWrap.clientWidth >= previewWrap.scrollWidth - 1;
    previewWrap.classList.toggle("more", over && !atEnd);
    return over;
  };
  previewWrap.addEventListener("scroll", updateFade, { passive: true });

  const render = () => {
    if (selected < 0) return;
    const b = baseMatrix();
    const out = applyPlan(b, plan);
    const cols = selectedColumns(plan).length;
    hint.hidden = true;
    preview.hidden = false;
    linksHelp.hidden = !linksBox.checked;
    previewMeta.textContent =
      `${rowsText(out.length)} · ${cols} ${cols === 1 ? "column" : "columns"}` +
      (out.length > PREVIEW_ROWS ? ` · first ${PREVIEW_ROWS - 1} shown` : "");

    if (cols === 0 || out.length === 0) {
      previewWrap.replaceChildren(el("div", { class: "empty" }, cols === 0 ? "No columns selected. Tick at least one below." : "This table is empty."));
    } else {
      const numeric = numericColumns(out, pageDecimal);
      const t = el("table", { class: "pv" });
      out.slice(0, PREVIEW_ROWS).forEach((row, r) => {
        const tr = el("tr");
        row.forEach((v, c) => {
          const attrs: Record<string, string> = numeric[c] ? { class: "num" } : {};
          // Cells clip at 168px (about 25 characters), so anything longer gets its full text on hover.
          if (v.length > 20) attrs.title = v.slice(0, 500);
          const cell = el(r === 0 ? "th" : "td", attrs);
          cell.textContent = v.length > 60 ? `${v.slice(0, 59)}…` : v;
          tr.append(cell);
        });
        t.append(tr);
      });
      previewWrap.replaceChildren(t);
    }

    const pg = paging[selected];
    pagedNote.hidden = !pg.paged;
    if (pg.paged) {
      pagedNote.replaceChildren(
        icon("alert"),
        el(
          "span",
          {},
          `Only this page is included${pg.info ? ` (${pg.info})` : ""}. Set the page size to All if the site offers it, then reopen TrueSquare.`,
        ),
      );
    }
    // "No row limit" is true of the tool, not of a one-page export: don't print it next to one.
    trust.textContent = pg.paged ? "Free · Nothing leaves this page" : "Free · No row limit · Nothing leaves this page";

    // Wide tables scroll sideways inside the preview; say so instead of silently clipping.
    requestAnimationFrame(() => {
      const over = cols > 0 && updateFade();
      previewNote.hidden = !over;
      previewNote.textContent = over ? `Scroll the preview sideways to see all ${cols} columns.` : "";
    });

    const labels = columnLabels(b);
    const fullLabels = columnLabels(b, Infinity);
    colsSummary.textContent = `Columns · ${cols} of ${plan.order.length}`;
    resetBtn.hidden = plan.order.every((src, i) => src === i);
    allBtn.disabled = plan.include.every(Boolean);
    noneBtn.disabled = !plan.include.some(Boolean);
    colsList.replaceChildren(...plan.order.map((src, pos) => columnRow(src, pos, labels[src], fullLabels[src])));
    setEnabled(cols > 0);
    if (cols === 0) {
      setStatus("Pick at least one column to export.");
      noColumnsHint = true;
    } else if (noColumnsHint) {
      setStatus("");
    }
  };

  let lastAction: Action | undefined;
  const savePrefs = (last?: Action) =>
    prefsStore?.save({ links: linksBox.checked, skipEmpty: emptyBox.checked, last: last ?? lastAction });
  const markRecent = (id: Action | undefined) =>
    buttons.forEach((b, k) => {
      b.classList.toggle("recent", k === id && k !== "tsv");
      b.title = spec(k).title + (k === id && k !== "tsv" ? " (last used)" : "");
    });

  const onOption = () => {
    touchedOptions = true;
    savePrefs();
    render();
  };
  linksBox.addEventListener("change", onOption);
  emptyBox.addEventListener("change", onOption);
  allBtn.addEventListener("click", () => {
    setPlan({ order: plan.order, include: plan.include.map(() => true) });
    render();
  });
  noneBtn.addEventListener("click", () => {
    setPlan({ order: plan.order, include: plan.include.map(() => false) });
    render();
  });
  resetBtn.addEventListener("click", () => {
    setPlan({ order: plan.order.slice().sort((a, b) => a - b), include: plan.include });
    render();
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    // Close on an Escape meant for the panel, or one pressed with nothing on the page focused;
    // never on an Escape that is closing the page's own dialog or leaving one of its fields.
    const pageIdle = document.activeElement === document.body || document.activeElement === null;
    const pageDialog = document.querySelector("dialog[open], [aria-modal='true']");
    if (e.composedPath().includes(host) || (pageIdle && !pageDialog)) api.destroy();
  };
  /** Puts a dragged panel at (left, top), kept 8px inside the window with its footer on screen. */
  const placeAt = (left: number, top: number, width = panel.getBoundingClientRect().width) => {
    const x = Math.max(8, Math.min(window.innerWidth - width - 8, left));
    const y = Math.max(8, Math.min(window.innerHeight - 120, top));
    Object.assign(panel.style, { left: `${x}px`, top: `${y}px`, right: "auto", maxHeight: `${window.innerHeight - y - 8}px` });
  };
  const clampPanel = () => {
    if (!dragged) return;
    const r = panel.getBoundingClientRect();
    placeAt(r.left, r.top, r.width);
  };
  const onViewport = () => placeBox();
  const onResize = () => {
    placeBox();
    clampPanel();
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("scroll", onViewport, true);
  window.addEventListener("resize", onResize);

  // Drag the panel by its header. Its height follows, so the footer actions always stay on screen.
  head.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("button") || e.button !== 0) return;
    const r = panel.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    head.setPointerCapture?.(e.pointerId);
    head.classList.add("dragging");
    const onMove = (ev: PointerEvent) => {
      dragged = true;
      placeAt(ev.clientX - dx, ev.clientY - dy, r.width);
    };
    // pointercancel too: alt-tab or a touch gesture mid-drag must not leave the panel stuck to the pointer.
    const onUp = () => {
      head.classList.remove("dragging");
      head.removeEventListener("pointermove", onMove);
      head.removeEventListener("pointerup", onUp);
      head.removeEventListener("pointercancel", onUp);
    };
    head.addEventListener("pointermove", onMove);
    head.addEventListener("pointerup", onUp);
    head.addEventListener("pointercancel", onUp);
  });
  head.addEventListener("dblclick", (e) => {
    if ((e.target as Element).closest("button")) return;
    dragged = false;
    panel.removeAttribute("style");
    placePanel();
  });

  const flash = (b: HTMLButtonElement, word: string) => {
    const label = spec(b.dataset.format as Action).label;
    clearTimeout(feedbackTimers.get(b));
    b.classList.add("done");
    b.replaceChildren(icon("check"), el("span", {}, word));
    feedbackTimers.set(
      b,
      setTimeout(() => {
        b.classList.remove("done");
        b.textContent = label;
      }, FEEDBACK_MS),
    );
  };

  const showError = (err: unknown, action: Action) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (err instanceof ExportError) {
      setStatus(msg, "error"); // written for the user: shown as is
    } else if (err instanceof ClipboardBlocked) {
      setStatus("This page blocks copying. Use Download Excel or Download CSV instead.", "error");
      buttons.get("xlsx-download")?.focus();
    } else if (spec(action).download) {
      setStatus("Couldn't create the file. Try Copy for Excel / Sheets instead.", "error");
      primary.focus();
    } else {
      setStatus("Couldn't copy this table. Try Download CSV instead.", "error");
      buttons.get("csv-download")?.focus();
    }
  };

  const api: Overlay = {
    host,
    candidates,
    select(index) {
      if (!candidates[index]) return;
      if (index !== selected) plan = defaultPlan(0); // restored from the session map if this table had one
      selected = index;
      items.forEach((b, i) => b.setAttribute("aria-current", String(i === index)));
      setRoving(index);
      const c = candidates[index];
      const target = c.el;
      // Only scroll if the table is off screen, never jump the page to the top, and don't glide
      // the page for people who asked their system for reduced motion.
      const r = target.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
      }
      highlight(target);
      setStatus("");
      announce(`${c.label} selected. ${rowsText(c.rows)}.${paging[index].paged ? " Looks like one page of a paged table." : ""}`);
      if (c.rows > BUSY_ROWS) {
        // Big table: paint a "Reading…" state before the synchronous read.
        setEnabled(false);
        setStatus(`Reading ${(c.rows - 1).toLocaleString("en")} rows…`);
        void nextFrame().then(() => {
          render();
          setStatus("");
          placePanel();
        });
        return;
      }
      render();
      placePanel();
    },
    async exportSelected(action) {
      if (selected < 0) throw new ExportError("Pick a table first.");
      if (candidates[selected].rows > BUSY_ROWS) {
        setEnabled(false);
        setStatus(`Preparing ${(candidates[selected].rows - 1).toLocaleString("en")} rows…`);
        await nextFrame();
      }
      try {
        const m = matrix();
        if (selectedColumns(plan).length === 0) throw new ExportError("Pick at least one column.");
        const rows = dataRows(m);
        const name = (ext: string) => fileNameFor(`${document.title} - ${candidates[selected].label}`, ext);
        let result: string | Uint8Array;
        let msg: string;
        switch (action) {
          case "xlsx-download": {
            result = toXLSX(splitLinks(m), { sheetName: candidates[selected].label, decimalHint: pageDecimal });
            const file = name("xlsx");
            download(file, result, XLSX_MIME);
            msg = `Sent ${rows} to your downloads: ${file}`;
            break;
          }
          case "csv-download": {
            result = toCSV(splitLinks(m), { bom: true, escapeFormulas: true });
            const file = name("csv");
            download(file, result, "text/csv;charset=utf-8");
            msg = `Sent ${rows} to your downloads: ${file}`;
            break;
          }
          case "tsv":
            result = toTSV(
              localiseNumbers(splitLinks(m), {
                pageDecimal,
                readerDecimal: decimalOfLocale(deps.readerLocale ?? navigator.language),
              }),
              { escapeFormulas: true },
            );
            await copy(result);
            msg = `Copied ${rows} for Excel / Sheets. Paste with ${pasteKey}.`;
            break;
          case "csv":
            result = toCSV(splitLinks(m), { escapeFormulas: true });
            await copy(result);
            msg = `Copied ${rows} as CSV.`;
            break;
          case "markdown":
            result = toMarkdown(m);
            await copy(result);
            msg = `Copied ${rows} as Markdown.`;
            break;
          case "html":
            result = toHTML(m, { links: linksBox.checked });
            await copy(result);
            msg = `Copied ${rows} as HTML.`;
            break;
        }
        const partial = paging[selected].paged;
        if (partial) msg += " Only this page's rows were included.";
        setStatus(msg, partial ? "warn" : "ok");
        const b = buttons.get(action);
        if (b) flash(b, spec(action).done);
        lastAction = action;
        markRecent(action);
        savePrefs(action);
        return result;
      } finally {
        setEnabled(selected >= 0 && selectedColumns(plan).length > 0);
      }
    },
    destroy() {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onViewport, true);
      window.removeEventListener("resize", onResize);
      feedbackTimers.forEach((t) => clearTimeout(t));
      host.remove();
      if (returnFocus?.isConnected) returnFocus.focus?.({ preventScroll: true });
    },
  };

  buttons.forEach((b, id) =>
    b.addEventListener("click", () => {
      api.exportSelected(id).catch((err) => showError(err, id));
    }),
  );
  closeBtn.addEventListener("click", () => api.destroy());
  helpBtn.addEventListener("click", () => openHelp());
  collapseBtn.addEventListener("click", () => {
    const collapsed = panel.classList.toggle("collapsed");
    collapseBtn.setAttribute("aria-expanded", String(!collapsed));
    collapseBtn.setAttribute("aria-label", collapsed ? "Expand panel" : "Collapse panel");
    collapseBtn.title = collapsed ? "Expand" : "Collapse";
    collapseBtn.replaceChildren(icon(collapsed ? "expand" : "collapse"));
  });

  // One table on the page: select it straight away, saving a click.
  if (candidates.length === 1) api.select(0);

  // Keyboard users land inside the panel: on the main action when a table is ready, else on the list.
  const firstFocus = () => (selected >= 0 ? primary : items[0] ?? closeBtn);
  firstFocus().focus({ preventScroll: true });

  // Remembered options and last-used action (local only). Applied unless the user already changed them.
  // The last-used action is marked, not focused: Enter on open always means the big blue button.
  prefsStore
    ?.load()
    .then((p) => {
      if (!host.isConnected) return;
      if (!touchedOptions && (p.links !== undefined || p.skipEmpty !== undefined)) {
        linksBox.checked = p.links ?? linksBox.checked;
        emptyBox.checked = p.skipEmpty ?? emptyBox.checked;
        render();
      }
      lastAction = lastAction ?? p.last;
      markRecent(lastAction);
    })
    .catch(() => {});

  return api;
}
