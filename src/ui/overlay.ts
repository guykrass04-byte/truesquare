// The picker panel. Lives in a Shadow DOM so the page's CSS can't touch it, and vice versa.
import { findTables, type Candidate } from "../core/detect";
import { dropEmpty, type Matrix } from "../core/extract";
import { serialise, toCSV, type Format } from "../core/format";
import { decimalForLang, toXLSX } from "../core/xlsx";

export type Action = Format | "csv-download" | "xlsx-download";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface OverlayDeps {
  copy?: (text: string) => Promise<void>;
  download?: (filename: string, data: string | Uint8Array, mime: string) => void;
}

export interface Overlay {
  host: HTMLElement;
  candidates: Candidate[];
  select(index: number): void;
  exportSelected(action: Action): Promise<string | Uint8Array>;
  destroy(): void;
}

const HOST_ID = "truesquare-host";

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.panel { position: fixed; top: 16px; right: 16px; width: 320px; max-height: calc(100vh - 32px); overflow: auto;
  background: #fff; color: #1c1917; border: 1px solid #d6d3d1; border-radius: 10px;
  box-shadow: 0 10px 30px rgba(0,0,0,.18); z-index: 2147483647; font-size: 13px; line-height: 1.4; }
@media (prefers-color-scheme: dark) {
  .panel { background: #1c1917; color: #f5f5f4; border-color: #44403c; }
  .item:hover, .item[aria-selected="true"] { background: #292524 !important; }
  button.fmt { background: #292524 !important; color: #f5f5f4 !important; border-color: #57534e !important; }
  .hint, .meta, .status { color: #a8a29e !important; }
}
header { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid rgba(120,113,108,.3); }
header strong { font-size: 14px; }
.close { background: none; border: 0; font-size: 18px; cursor: pointer; color: inherit; padding: 0 4px; }
.hint { padding: 8px 12px 0; color: #57534e; font-size: 12px; }
ul { list-style: none; margin: 8px 0; padding: 0 6px; max-height: 220px; overflow: auto; }
.item { display: block; width: 100%; text-align: left; padding: 7px 8px; border: 0; border-radius: 6px; background: none;
  color: inherit; cursor: pointer; font-size: 13px; }
.item:hover, .item[aria-selected="true"] { background: #f5f5f4; }
.item[aria-selected="true"] { font-weight: 600; }
.meta { color: #78716c; font-weight: 400; }
.empty { padding: 12px; color: #78716c; }
.opts { display: flex; flex-direction: column; gap: 4px; padding: 4px 12px 8px; font-size: 12px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 0 12px 12px; }
button.fmt { padding: 8px; border: 1px solid #d6d3d1; border-radius: 6px; background: #fafaf9; color: #1c1917; cursor: pointer; font-size: 12px; }
button.fmt.wide { grid-column: 1 / -1; }
button.fmt.primary { grid-column: 1 / -1; background: #1d4ed8 !important; color: #fff !important; border-color: #1d4ed8 !important; font-weight: 600; }
button.fmt:disabled { opacity: .45; cursor: default; }
.status { min-height: 18px; padding: 0 12px 10px; color: #57534e; font-size: 12px; }
.box { position: fixed; pointer-events: none; border: 2px solid #1d4ed8; background: rgba(29,78,216,.08);
  border-radius: 3px; z-index: 2147483646; display: none; }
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
    if (!ok) throw new Error("Clipboard blocked on this page");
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

export function fileNameFor(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${base || "table"}.${ext}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e.textContent = text;
  return e;
}

export function mountOverlay(deps: OverlayDeps = {}): Overlay {
  document.getElementById(HOST_ID)?.remove();
  const copy = deps.copy ?? defaultCopy;
  const download = deps.download ?? defaultDownload;

  const host = el("div", { id: HOST_ID });
  const root = host.attachShadow({ mode: "open" });
  const style = el("style");
  style.textContent = CSS;
  const box = el("div", { class: "box" });
  const panel = el("div", { class: "panel", role: "dialog", "aria-label": "TrueSquare table exporter" });

  const header = el("header");
  header.append(el("strong", {}, "TrueSquare"));
  const closeBtn = el("button", { class: "close", "aria-label": "Close", title: "Close (Esc)" }, "×");
  header.append(closeBtn);

  const hint = el("div", { class: "hint" }, "1. Pick a table  ·  2. Choose a format  ·  3. Paste anywhere");
  const list = el("ul", { role: "listbox", "aria-label": "Tables on this page" });

  const opts = el("div", { class: "opts" });
  const linksLabel = el("label");
  const linksBox = el("input", { type: "checkbox" }) as HTMLInputElement;
  linksLabel.append(linksBox, " Keep links (Markdown style)");
  const emptyLabel = el("label");
  const emptyBox = el("input", { type: "checkbox" }) as HTMLInputElement;
  emptyBox.checked = true;
  emptyLabel.append(emptyBox, " Skip empty rows and columns");
  opts.append(linksLabel, emptyLabel);

  const grid = el("div", { class: "grid" });
  const actions: [Action, string, string][] = [
    ["tsv", "Copy for Excel / Sheets", "fmt primary"],
    ["csv", "Copy CSV", "fmt"],
    ["markdown", "Copy Markdown", "fmt"],
    ["html", "Copy HTML", "fmt"],
    ["csv-download", "Download CSV", "fmt"],
    ["xlsx-download", "Download Excel (.xlsx)", "fmt wide"],
  ];
  const buttons = actions.map(([fmt, label, cls]) => {
    const b = el("button", { class: cls, "data-format": fmt }, label);
    b.disabled = true;
    grid.append(b);
    return b;
  });
  const status = el("div", { class: "status", role: "status", "aria-live": "polite" });

  panel.append(header, hint, list, opts, grid, status);
  root.append(style, box, panel);
  document.documentElement.appendChild(host);

  const candidates = findTables(document);
  let selected = -1;
  let highlighted: Element | null = null;

  const placeBox = () => {
    if (!highlighted || !highlighted.isConnected) {
      box.style.display = "none";
      return;
    }
    const r = highlighted.getBoundingClientRect();
    Object.assign(box.style, { display: "block", top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  const highlight = (e: Element | null) => {
    highlighted = e;
    placeBox();
  };

  if (candidates.length === 0) {
    list.replaceWith(el("div", { class: "empty" }, "No tables found on this page. If one is still loading, close and click the icon again."));
  }
  candidates.forEach((c, i) => {
    const li = el("li");
    const b = el("button", { class: "item", role: "option", "aria-selected": "false", "data-index": String(i) });
    b.append(c.label, " ", el("span", { class: "meta" }, `· ${c.rows} rows × ${c.cols} cols`));
    b.addEventListener("mouseenter", () => highlight(c.el));
    b.addEventListener("mouseleave", () => highlight(selected >= 0 ? candidates[selected].el : null));
    b.addEventListener("click", () => api.select(i));
    li.append(b);
    list.append(li);
  });

  const matrix = (): Matrix => {
    const m = candidates[selected].extract({ links: linksBox.checked ? "markdown" : "text" });
    return emptyBox.checked ? dropEmpty(m) : m;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") api.destroy();
  };
  const onViewport = () => placeBox();
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("scroll", onViewport, true);
  window.addEventListener("resize", onViewport);

  const api: Overlay = {
    host,
    candidates,
    select(index) {
      if (!candidates[index]) return;
      selected = index;
      list.querySelectorAll(".item").forEach((b, i) => b.setAttribute("aria-selected", String(i === index)));
      buttons.forEach((b) => (b.disabled = false));
      const target = candidates[index].el;
      // Only scroll if the table is off screen, and never jump the page to the top.
      const r = target.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) target.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      highlight(target);
      status.textContent = `${candidates[index].label} selected.`;
    },
    async exportSelected(format) {
      if (selected < 0) throw new Error("No table selected");
      const m = matrix();
      if (format === "xlsx-download") {
        const data = toXLSX(m, {
          sheetName: candidates[selected].label,
          decimalHint: decimalForLang(document.documentElement.lang),
        });
        download(fileNameFor(document.title, "xlsx"), data, XLSX_MIME);
        status.textContent = `Downloaded ${m.length} rows as Excel.`;
        return data;
      }
      if (format === "csv-download") {
        const text = toCSV(m, { bom: true, escapeFormulas: true });
        download(fileNameFor(document.title, "csv"), text, "text/csv;charset=utf-8");
        status.textContent = `Downloaded ${m.length} rows as CSV.`;
        return text;
      }
      const text = serialise(m, format);
      await copy(text);
      status.textContent = `Copied ${m.length} rows × ${m[0]?.length ?? 0} cols.`;
      return text;
    },
    destroy() {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onViewport, true);
      window.removeEventListener("resize", onViewport);
      host.remove();
    },
  };

  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      api.exportSelected(b.dataset.format as Action).catch((err: unknown) => {
        status.textContent = err instanceof Error ? err.message : "Something went wrong.";
      });
    }),
  );
  closeBtn.addEventListener("click", () => api.destroy());

  // One table on the page: select it straight away, saving a click.
  if (candidates.length === 1) api.select(0);
  return api;
}
