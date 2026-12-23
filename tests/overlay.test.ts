import { beforeEach, describe, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import { fileNameFor, mountOverlay, rowsText, XLSX_MIME, type Prefs, type PrefsStore } from "../src/ui/overlay";
import { ClipboardBlocked } from "../src/core/errors";

beforeEach(() => {
  document.body.innerHTML = "";
  document.getElementById("truesquare-host")?.remove();
  document.title = "Q3: Sales / Report";
  document.documentElement.lang = "";
  delete (window as Window & { __trueSquarePlans?: unknown }).__trueSquarePlans;
});

const twoTables = () => {
  document.body.innerHTML = `
    <table id="t1"><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><a href="https://x.dev/">link</a></td></tr></table>
    <table id="t2"><tr><th>C</th><th></th></tr><tr><td>3</td><td></td></tr><tr><td></td><td></td></tr></table>`;
};
const people = () => {
  document.body.innerHTML = `<table>
    <tr><th>Name</th><th>Age</th><th>City</th></tr>
    ${Array.from({ length: 9 }, (_, i) => `<tr><td>P${i}</td><td>${20 + i}</td><td>C${i}</td></tr>`).join("")}
  </table>`;
};

type Host = { host: HTMLElement };
const $ = <T extends HTMLElement = HTMLElement>(o: Host, sel: string) => o.host.shadowRoot!.querySelector<T>(sel);
const $$ = <T extends HTMLElement = HTMLElement>(o: Host, sel: string) => Array.from(o.host.shadowRoot!.querySelectorAll<T>(sel));
const btn = (o: Host, id: string) => $<HTMLButtonElement>(o, `button[data-format="${id}"]`)!;
const status = (o: Host) => $(o, ".status")!;
const headerCells = (o: Host) => $$(o, "table.pv tr:first-child th").map((c) => c.textContent);
const tick = (o: Host, col: number, on: boolean) => {
  const cb = $<HTMLInputElement>(o, `input[data-col="${col}"]`)!;
  cb.checked = on;
  cb.dispatchEvent(new Event("change"));
};
const memoryPrefs = (initial: Partial<Prefs> = {}) => {
  const saved: Prefs[] = [];
  const store: PrefsStore = { load: async () => initial, save: (p) => void saved.push(p) };
  return { store, saved };
};

describe("table list", () => {
  test("lists every table and copies TSV for the selected one", async () => {
    twoTables();
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t) });
    expect(o.candidates.length).toBe(2);
    expect($$(o, ".item").length).toBe(2);
    o.select(0);
    await o.exportSelected("tsv");
    expect(copied).toEqual(["A\tB\n1\tlink"]);
    o.destroy();
    expect(document.getElementById("truesquare-host")).toBeNull();
  });

  test("Copy for Excel / Sheets neutralises formula cells from the page", async () => {
    document.body.innerHTML = `<table><tr><th>Name</th><th>Note</th></tr>
      <tr><td>=HYPERLINK("https://evil.example","x")</td><td>-12</td></tr></table>`;
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t), readerLocale: "en-US" });
    o.select(0);
    await o.exportSelected("tsv");
    expect(copied).toEqual([`Name\tNote\n'=HYPERLINK("https://evil.example","x")\t-12`]);
    o.destroy();
  });

  test("selection uses aria-current and a check, not listbox roles (F3, F12)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, '[role="listbox"]')).toBeNull();
    expect($(o, '[role="option"]')).toBeNull();
    o.select(1);
    const items = $$(o, ".item");
    expect(items.map((i) => i.getAttribute("aria-current"))).toEqual(["false", "true"]);
    expect(items[1].querySelector(".tick svg")).not.toBeNull();
    o.destroy();
  });

  test("row counts exclude the header (F7)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, ".item .meta")?.textContent).toBe("9 rows + header · 3 columns");
    expect($(o, ".pmeta")?.textContent).toBe("9 rows + header · 3 columns · first 5 shown");
    o.destroy();
    expect(rowsText(1)).toBe("header only");
    expect(rowsText(2)).toBe("1 row + header");
    expect(rowsText(10001)).toBe("10,000 rows + header");
  });

  test("arrow keys move focus between tables (F12)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    const items = $$<HTMLButtonElement>(o, ".item");
    expect(o.host.shadowRoot!.activeElement).toBe(items[0]); // focus lands in the panel (F2)
    items[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(o.host.shadowRoot!.activeElement).toBe(items[1]);
    items[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(o.host.shadowRoot!.activeElement).toBe(items[0]);
    o.destroy();
  });

  test("nothing selected: buttons disabled and the status says why (F28)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    expect($$<HTMLButtonElement>(o, "button[data-format]").every((b) => b.disabled)).toBe(true);
    expect(status(o).textContent).toBe(""); // the hint says it once; no duplicate status line (round 2 F16)
    expect($(o, ".hint")!.hidden).toBe(false);
    o.select(1);
    expect($$<HTMLButtonElement>(o, "button[data-format]").every((b) => !b.disabled)).toBe(true);
    expect(status(o).textContent).toBe("");
    expect($(o, ".hint")!.hidden).toBe(true); // the step hint goes once a table is picked (F22)
    o.destroy();
  });

  test("auto-selects a lone table and focuses the main action (F2)", () => {
    document.body.innerHTML = `<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`;
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, '.item[aria-current="true"]')).not.toBeNull();
    expect(o.host.shadowRoot!.activeElement).toBe(btn(o, "tsv"));
    o.destroy();
  });

  test("focus returns to where it was when the panel closes (F2)", () => {
    document.body.innerHTML = `<button id="before">x</button><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`;
    const before = document.getElementById("before")!;
    before.focus();
    const o = mountOverlay({ copy: async () => {} });
    o.destroy();
    expect(document.activeElement).toBe(before);
  });

  test("labels name uncaptioned tables by their headers (F29)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    expect(o.candidates.map((c) => c.label)).toEqual(["Table 1: A, B", "Table 2: C"]);
    o.destroy();
  });

  test("shows a helpful message when nothing is found", () => {
    document.body.innerHTML = `<p>No tables here</p>`;
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, ".empty")?.textContent).toContain("No tables found");
    o.destroy();
  });
});

describe("export feedback", () => {
  test("a copy confirms on the button and in the status, every time (F1)", async () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    await new Promise((r) => setTimeout(r, 150)); // live regions settle into the tree first (round 2 F24)
    await o.exportSelected("tsv");
    expect(btn(o, "tsv").classList.contains("done")).toBe(true);
    expect(btn(o, "tsv").textContent).toBe("Copied");
    expect(status(o).dataset.kind).toBe("ok");
    expect(status(o).textContent).toMatch(/^Copied 9 rows for Excel \/ Sheets\. Paste with (Ctrl\+V|⌘V)\.$/);
    // A repeat copy is announced again: alternate live regions carry it.
    const regions = () => $$(o, '.sr[role="status"]').map((r) => r.textContent);
    const first = regions();
    await o.exportSelected("tsv");
    expect(regions()).not.toEqual(first);
    expect(regions().filter(Boolean)).toEqual([status(o).textContent]);
    o.destroy();
  });

  test("errors look like errors, are announced, and offer the way out (F11)", async () => {
    people();
    const o = mountOverlay({
      copy: async () => {
        throw new ClipboardBlocked("Clipboard blocked on this page");
      },
    });
    btn(o, "tsv").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(status(o).dataset.kind).toBe("error");
    expect(status(o).textContent).toBe("This page blocks copying. Use Download Excel or Download CSV instead.");
    expect($(o, '[role="alert"]')?.textContent).toBe(status(o).textContent);
    expect(o.host.shadowRoot!.activeElement).toBe(btn(o, "xlsx-download"));
    o.destroy();
  });

  test("actions are grouped: one primary, Copy as (3), Download (2) (F4, F5)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const groups = $$(o, '[role="group"]').map((g) => [g.getAttribute("aria-label"), Array.from(g.querySelectorAll("button")).map((b) => b.textContent)]);
    expect(groups).toEqual([
      ["Copy as", ["CSV", "Markdown", "HTML"]],
      ["Download", ["Excel (.xlsx)", "CSV"]],
    ]);
    expect($$(o, "button[data-format]").every((b) => b.title.length > 10)).toBe(true); // every format explains itself (F16)
    expect($(o, ".sub")?.textContent).toContain("local format");
    expect($(o, ".trust")?.textContent).toBe("Free · No row limit · Nothing leaves this page"); // (F17)
    o.destroy();
  });

  test("download CSV has a BOM and names the table in the filename (F25)", async () => {
    twoTables();
    const downloads: [string, string | Uint8Array, string][] = [];
    const o = mountOverlay({ copy: async () => {}, download: (f, t, m) => void downloads.push([f, t, m]) });
    o.select(0);
    await o.exportSelected("csv-download");
    o.select(1);
    await o.exportSelected("csv-download");
    expect(downloads[0][0]).toBe("Q3 Sales Report - Table 1 A, B.csv");
    expect(downloads[1][0]).toBe("Q3 Sales Report - Table 2 C.csv");
    expect(downloads[0][1]).toBe("﻿A,B\r\n1,link");
    expect(downloads[0][2]).toBe("text/csv;charset=utf-8");
    o.destroy();
  });

  test("download Excel writes an .xlsx with real numbers", async () => {
    document.body.innerHTML = `<table><caption>Sales</caption><tr><th>Item</th><th>Units</th></tr><tr><td>Widget</td><td>1,420</td></tr></table>`;
    const downloads: [string, string | Uint8Array, string][] = [];
    const o = mountOverlay({ copy: async () => {}, download: (f, d, m) => void downloads.push([f, d, m]) });
    await o.exportSelected("xlsx-download");
    const [name, data, mime] = downloads[0];
    expect(name).toBe("Q3 Sales Report - Table 1 Sales.xlsx");
    expect(mime).toBe(XLSX_MIME);
    const files = unzipSync(data as Uint8Array);
    expect(strFromU8(files["xl/worksheets/sheet1.xml"])).toContain("<v>1420</v>");
    expect(strFromU8(files["xl/workbook.xml"])).toContain('name="Table 1 Sales"');
    expect(status(o).textContent).toBe("Sent 1 row to your downloads: Q3 Sales Report - Table 1 Sales.xlsx"); // names the file, claims no more (round 2 F10)
    expect(btn(o, "xlsx-download").textContent).toBe("Sent");
    o.destroy();
  });

  test("Copy for Excel rewrites a German page's numbers for the reader's locale; Copy CSV does not", async () => {
    document.documentElement.lang = "de";
    document.body.innerHTML = `<table><tr><th>Staat</th><th>Fläche</th><th>Dichte</th></tr>
      <tr><td>Afghanistan</td><td>652.230</td><td>65,3</td></tr></table>`;
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t), readerLocale: "en-IN" });
    await o.exportSelected("tsv");
    await o.exportSelected("csv");
    expect(copied[0]).toBe("Staat\tFläche\tDichte\nAfghanistan\t652230\t65.3");
    expect(copied[1]).toBe('Staat,Fläche,Dichte\r\nAfghanistan,652.230,"65,3"');
    o.destroy();
  });
});

describe("rating link", () => {
  test("opens the store reviews without a referrer and stores nothing", () => {
    const { store, saved } = memoryPrefs({});
    const o = mountOverlay({ copy: async () => {}, prefs: store });
    const a = $<HTMLAnchorElement>(o, ".foot a")!;
    expect(a.href).toBe("https://chromewebstore.google.com/detail/truesquare-table-to-csv-e/igommpdkjlafagbocihikhjmaoimijci/reviews");
    expect(a.target).toBe("_blank");
    expect(a.rel).toBe("noopener noreferrer");
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
    expect(saved).toEqual([]);
    o.destroy();
  });
});

describe("Include link URLs (F6)", () => {
  const linked = () => {
    document.body.innerHTML = `<table><tr><th>Country</th><th>Pop</th></tr>
      <tr><td><a href="https://x.dev/in">India</a></td><td>1,429</td></tr>
      <tr><td><a href="https://x.dev/cn">China</a></td><td>1,404</td></tr></table>`;
  };
  const withLinks = (o: Host) => {
    const box = $<HTMLInputElement>(o, 'input[name="links"]')!;
    box.checked = true;
    box.dispatchEvent(new Event("change"));
  };

  test("spreadsheets get a URL column, never Markdown syntax", async () => {
    linked();
    const copied: string[] = [];
    const downloads: (string | Uint8Array)[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t), download: (_f, d) => void downloads.push(d), readerLocale: "en-US" });
    withLinks(o);
    await o.exportSelected("tsv");
    await o.exportSelected("csv");
    await o.exportSelected("xlsx-download");
    expect(copied[0]).toBe("Country\tCountry URL\tPop\nIndia\thttps://x.dev/in\t1429\nChina\thttps://x.dev/cn\t1404");
    expect(copied[1]).toBe('Country,Country URL,Pop\r\nIndia,https://x.dev/in,"1,429"\r\nChina,https://x.dev/cn,"1,404"');
    const sst = strFromU8(unzipSync(downloads[0] as Uint8Array)["xl/sharedStrings.xml"]);
    expect(sst).toContain("Country URL");
    expect(sst).not.toContain("](");
    o.destroy();
  });

  test("Markdown keeps [text](url) and HTML gets real anchors", async () => {
    linked();
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t) });
    withLinks(o);
    await o.exportSelected("markdown");
    await o.exportSelected("html");
    expect(copied[0]).toContain("| [India](https://x.dev/in) | 1,429 |");
    expect(copied[1]).toContain('<td><a href="https://x.dev/in">India</a></td>');
    o.destroy();
  });

  test("the label says what it does", () => {
    linked();
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, 'input[name="links"]')!.parentElement!.textContent).toBe("Include link URLs");
    o.destroy();
  });
});

describe("preview and column picker", () => {
  test("hidden until a table is picked, then shows the header + 5 rows", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, ".preview")!.hidden).toBe(true);
    people();
    const p = mountOverlay({ copy: async () => {} });
    expect($(p, ".preview")!.hidden).toBe(false);
    expect($$(p, "table.pv tr").length).toBe(6);
    expect(headerCells(p)).toEqual(["Name", "Age", "City"]);
    expect($(p, "details.cols summary")?.textContent).toBe("Columns · 3 of 3");
    expect($<HTMLButtonElement>(p, ".coltools button:nth-of-type(3)")!.hidden).toBe(true); // Reset order
    p.destroy();
  });

  test("unticking a column drops it from the preview and every export", async () => {
    people();
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t) });
    tick(o, 1, false);
    expect(headerCells(o)).toEqual(["Name", "City"]);
    expect($(o, "details.cols summary")?.textContent).toBe("Columns · 2 of 3");
    expect($(o, "li.col.off")?.textContent).toContain("Age");
    await o.exportSelected("csv");
    expect(copied[0].split("\r\n").slice(0, 2)).toEqual(["Name,City", "P0,C0"]);
    o.destroy();
  });

  test("arrow buttons reorder, the end arrows are disabled, Reset order restores", async () => {
    people();
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t) });
    expect($<HTMLButtonElement>(o, 'button[data-col="0"][data-dir="up"]')!.disabled).toBe(true);
    expect($<HTMLButtonElement>(o, 'button[data-col="2"][data-dir="down"]')!.disabled).toBe(true);
    $<HTMLButtonElement>(o, 'button[data-col="2"][data-dir="up"]')!.click();
    $<HTMLButtonElement>(o, 'button[data-col="2"][data-dir="up"]')!.click();
    expect(headerCells(o)).toEqual(["City", "Name", "Age"]);
    await o.exportSelected("tsv");
    expect(copied[0].split("\n")[1]).toBe("C0\tP0\t20");
    const reset = $<HTMLButtonElement>(o, ".coltools button:nth-of-type(3)")!;
    expect(reset.hidden).toBe(false);
    reset.click();
    expect(headerCells(o)).toEqual(["Name", "Age", "City"]);
    o.destroy();
  });

  test("Alt+Up / Alt+Shift+Down move the focused column (F15)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const row = (c: number) => $(o, `li.col[data-col="${c}"]`)!;
    row(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true }));
    expect(headerCells(o)).toEqual(["Name", "City", "Age"]);
    row(0).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, shiftKey: true, bubbles: true }));
    expect(headerCells(o)).toEqual(["City", "Age", "Name"]);
    o.destroy();
  });

  test("Select all and Select none (F15); none left disables exports and says why", async () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const [all, none] = $$<HTMLButtonElement>(o, ".coltools button");
    expect(all.disabled).toBe(true);
    none.click();
    expect($(o, ".pvwrap .empty")?.textContent).toBe("No columns selected. Tick at least one below.");
    expect($$<HTMLButtonElement>(o, "button[data-format]").every((b) => b.disabled)).toBe(true);
    expect(status(o).textContent).toBe("Pick at least one column to export.");
    await expect(o.exportSelected("csv")).rejects.toThrow("Pick at least one column.");
    all.click();
    expect(headerCells(o)).toEqual(["Name", "Age", "City"]);
    expect(status(o).textContent).toBe("");
    o.destroy();
  });

  test("each table remembers its own column plan for this page session (F27)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    o.select(0);
    tick(o, 1, false);
    o.select(1);
    expect(headerCells(o)).toEqual(["C"]);
    o.select(0);
    expect(headerCells(o)).toEqual(["A"]);
    o.destroy();
    const again = mountOverlay({ copy: async () => {} }); // reopening the panel on the same page
    again.select(0);
    expect(headerCells(again)).toEqual(["A"]);
    again.destroy();
  });

  test("toggling skip-empty refreshes the preview and resets a stale plan", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    o.select(1);
    expect(headerCells(o)).toEqual(["C"]);
    const empty = $<HTMLInputElement>(o, 'input[name="skipEmpty"]')!;
    empty.checked = false;
    empty.dispatchEvent(new Event("change"));
    expect(headerCells(o)).toEqual(["C", ""]);
    expect($(o, "details.cols summary")?.textContent).toBe("Columns · 2 of 2");
    expect($$(o, "li.col label").map((l) => l.textContent?.trim())).toEqual(["C", "Column 2"]);
    o.destroy();
  });

  test("preview text is inert: page HTML in cells is shown as text, never parsed", () => {
    document.body.innerHTML = `<table><tr><th>h</th><th>x</th></tr><tr><td>&lt;img src=x onerror=alert(1)&gt;</td><td>y</td></tr></table>`;
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, "table.pv img")).toBeNull();
    expect($(o, "table.pv td")?.textContent).toBe("<img src=x onerror=alert(1)>");
    o.destroy();
  });
});

describe("panel chrome", () => {
  test("Escape inside the panel closes it; Escape elsewhere on the page does not (F18)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    expect(o.host.isConnected).toBe(true);
    $(o, ".item")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    expect(o.host.isConnected).toBe(false);
  });

  test("collapse hides the body and footer and flips its own label (F8)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const collapse = $<HTMLButtonElement>(o, 'button[aria-expanded]')!;
    collapse.click();
    expect($(o, ".panel")!.classList.contains("collapsed")).toBe(true);
    expect(collapse.getAttribute("aria-expanded")).toBe("false");
    expect(collapse.getAttribute("aria-label")).toBe("Expand panel");
    collapse.click();
    expect($(o, ".panel")!.classList.contains("collapsed")).toBe(false);
    o.destroy();
  });

  test("header carries the brand mark, a help button and 32px icon buttons (F21, F24, F10 help)", () => {
    people();
    let helped = 0;
    const o = mountOverlay({ copy: async () => {}, openHelp: () => void helped++ });
    expect($(o, ".brand svg")).not.toBeNull();
    $<HTMLButtonElement>(o, 'button[aria-label="How TrueSquare works"]')!.click();
    expect(helped).toBe(1);
    expect($$(o, ".iconbtn").length).toBe(3);
    o.destroy();
  });

  test("no Unicode glyphs stand in for icons", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const text = o.host.shadowRoot!.querySelector(".panel")!.textContent ?? "";
    expect(text).not.toMatch(/[×↑↓✓]/);
    o.destroy();
  });

  test("dark mode is one token swap, covering every text colour (F14, F19, F20)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const css = $(o, "style")!.textContent!;
    expect(css.match(/!important/g)?.length).toBe(1); // only the [hidden] utility; no per-selector dark patches
    expect(css).toContain("color-scheme: dark");
    expect(css).toMatch(/\.empty \{[^}]*var\(--muted\)/);
    o.destroy();
  });

  test("mounting twice replaces the old panel instead of stacking", () => {
    twoTables();
    const a = mountOverlay({ copy: async () => {} });
    mountOverlay({ copy: async () => {} });
    expect(document.querySelectorAll("#truesquare-host").length).toBe(1);
    expect(a.host.isConnected).toBe(false);
    document.getElementById("truesquare-host")?.remove();
  });
});

describe("remembered options (F27)", () => {
  test("restores saved options and marks (not focuses) the last-used action (round 2 F23)", async () => {
    people();
    const { store } = memoryPrefs({ links: true, skipEmpty: false, last: "markdown" });
    const o = mountOverlay({ copy: async () => {}, prefs: store });
    await new Promise((r) => setTimeout(r, 0));
    expect($<HTMLInputElement>(o, 'input[name="links"]')!.checked).toBe(true);
    expect($<HTMLInputElement>(o, 'input[name="skipEmpty"]')!.checked).toBe(false);
    expect(o.host.shadowRoot!.activeElement).toBe(btn(o, "tsv"));
    expect(btn(o, "markdown").classList.contains("recent")).toBe(true);
    expect(btn(o, "markdown").title).toContain("(last used)");
    o.destroy();
  });

  test("saves options and the last action, and never overrides a choice made before loading", async () => {
    people();
    const { store, saved } = memoryPrefs({ links: true });
    const o = mountOverlay({ copy: async () => {}, prefs: store });
    const links = $<HTMLInputElement>(o, 'input[name="links"]')!;
    links.checked = false;
    links.dispatchEvent(new Event("change")); // user acts before storage answers
    await new Promise((r) => setTimeout(r, 0));
    expect(links.checked).toBe(false);
    await o.exportSelected("csv");
    expect(saved.at(-1)).toEqual({ links: false, skipEmpty: true, last: "csv" });
    o.destroy();
  });
});

describe("round 2 fixes", () => {
  test("a paged table is flagged in the list and warned about in the preview (F1)", async () => {
    document.body.innerHTML = `<div class="dataTables_wrapper">
      <table><tr><th>Name</th><th>Pay</th></tr><tr><td>A</td><td>1,000</td></tr><tr><td>B</td><td>2,000</td></tr></table>
      <div class="dataTables_info">Showing 1 to 2 of 57 entries</div>
      <div class="dataTables_paginate"><a>Previous</a><a>1</a><a>2</a><a>Next</a></div></div>`;
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, ".item .meta")?.textContent).toBe("2 rows + header · 2 columns · paged");
    // The warning sits in the fixed footer, right above Copy, so it can't scroll away (round 3 F1).
    const note = $(o, ".foot > .paged")!;
    expect(note.hidden).toBe(false);
    expect(note.nextElementSibling).toBe(btn(o, "tsv"));
    expect(note.textContent).toContain("Only this page is included (Showing 1 to 2 of 57 entries)");
    // No "No row limit" next to a one-page export, and the result says it was partial (round 3 F2).
    expect($(o, ".trust")?.textContent).toBe("Free · Nothing leaves this page");
    await o.exportSelected("tsv");
    expect(status(o).dataset.kind).toBe("warn");
    expect(status(o).textContent).toMatch(/^Copied 2 rows for Excel \/ Sheets\. Paste with .+\. Only this page's rows were included\.$/);
    o.destroy();
  });

  test("an ordinary table is not flagged as paged", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, ".paged")!.hidden).toBe(true);
    expect($(o, ".item .meta")?.textContent).not.toContain("paged");
    expect($(o, ".trust")?.textContent).toBe("Free · No row limit · Nothing leaves this page");
    o.destroy();
  });

  test("picking a table from the keyboard moves focus to Copy; the list is one Tab stop (F4)", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    const items = $$<HTMLButtonElement>(o, ".item");
    expect(items.map((i) => i.tabIndex)).toEqual([0, -1]);
    items[1].dispatchEvent(new MouseEvent("click", { detail: 0, bubbles: true })); // Enter / Space
    expect(o.host.shadowRoot!.activeElement).toBe(btn(o, "tsv"));
    expect(items.map((i) => i.tabIndex)).toEqual([-1, 0]);
    o.destroy();
  });

  test("a mouse pick leaves focus alone", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    const items = $$<HTMLButtonElement>(o, ".item");
    items[1].focus();
    items[1].dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    expect(o.host.shadowRoot!.activeElement).toBe(items[1]);
    o.destroy();
  });

  test("every action has a distinct accessible name (F5)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const names = $$(o, "button[data-format]").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Copy for Excel / Sheets", "Copy as CSV", "Copy as Markdown", "Copy as HTML", "Download Excel (.xlsx) file", "Download CSV file"]);
    expect(new Set(names).size).toBe(names.length);
    o.destroy();
  });

  test("numeric columns are right-aligned in the preview (F17)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const firstRow = $$(o, "table.pv tr:nth-child(2) td").map((td) => td.className);
    expect(firstRow).toEqual(["", "num", ""]);
    o.destroy();
  });

  test("our own messages are shown as written; unknown failures suggest a different route (F11)", async () => {
    people();
    const o = mountOverlay({
      copy: async () => {
        throw new TypeError("x is undefined");
      },
      download: () => {
        throw new TypeError("blob failed");
      },
    });
    btn(o, "csv").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(status(o).textContent).toBe("Couldn't copy this table. Try Download CSV instead.");
    btn(o, "csv-download").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(status(o).textContent).toBe("Couldn't create the file. Try Copy for Excel / Sheets instead.");
    expect(status(o).textContent).not.toContain("blob failed");
    $$<HTMLButtonElement>(o, ".coltools button")[1].click(); // None
    await o.exportSelected("csv").catch(() => {});
    btn(o, "tsv").disabled = false;
    btn(o, "tsv").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(status(o).textContent).toBe("Pick at least one column.");
    o.destroy();
  });

  test("Escape closes the panel when nothing on the page has focus, but not from a page field (F25)", () => {
    twoTables();
    document.body.insertAdjacentHTML("beforeend", `<input id="field">`);
    const o = mountOverlay({ copy: async () => {} });
    const field = document.getElementById("field") as HTMLInputElement;
    field.focus();
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    expect(o.host.isConnected).toBe(true);
    field.blur();
    (document.activeElement as HTMLElement | null)?.blur?.();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    expect(o.host.isConnected).toBe(false);
  });

  test("the options group is named and the link option explains itself when on (F14, F15)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    expect($(o, "fieldset.opts legend")?.textContent).toBe("Export options");
    expect($(o, ".pvwrap")?.getAttribute("role")).toBe("region");
    const box = $<HTMLInputElement>(o, 'input[name="links"]')!;
    expect(box.getAttribute("aria-describedby")).toBe("ts-links-help");
    expect($(o, "#ts-links-help")!.hidden).toBe(true);
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    expect($(o, "#ts-links-help")!.hidden).toBe(false);
    o.destroy();
  });

  test("Copy and Download rows share one grid; the column picker names its shortcut (F18, F20)", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    expect(btn(o, "xlsx-download").classList.contains("span2")).toBe(true);
    expect($(o, ".keyhint")?.textContent).toBe("Alt+Up/Down moves a column");
    expect($(o, ".sub")?.textContent).toBe("Numbers paste in your local format.");
    o.destroy();
  });
});

test("fileNameFor strips characters Windows refuses", () => {
  expect(fileNameFor('a<b>:"c"/d\\e|f?g*', "csv")).toBe("a b c d e f g.csv");
  expect(fileNameFor("   ", "csv")).toBe("table.csv");
});

describe("audit fixes (2026-12-14)", () => {
  const longCells = () => {
    document.body.innerHTML = `<table>
      <tr><th>Facility name as registered with the regional health board</th><th>Beds</th></tr>
      <tr><td>Wellington Regional Hospital</td><td>12</td></tr>
      <tr><td>Hutt</td><td>4</td></tr>
    </table>`;
  };

  test("preview cells that can clip carry their full text as a tooltip", () => {
    longCells();
    const o = mountOverlay({ copy: async () => {} });
    const cells = $$(o, "table.pv td");
    expect(cells[0].title).toBe("Wellington Regional Hospital");
    expect(cells[2].title).toBe(""); // "Hutt" never clips
    o.destroy();
  });

  test("a shortened column name keeps the whole header in its tooltip", () => {
    longCells();
    const o = mountOverlay({ copy: async () => {} });
    const label = $<HTMLLabelElement>(o, '.col[data-col="0"] label')!;
    expect(label.textContent).toEndWith("…");
    expect(label.title).toBe("Facility name as registered with the regional health board");
    o.destroy();
  });

  test("column bulk buttons start with a verb", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    expect($$(o, ".coltools button").map((b) => b.textContent)).toEqual(["Select all", "Select none", "Reset order"]);
    o.destroy();
  });

  test("picking an off-screen table scrolls instantly under reduced motion, smoothly otherwise", () => {
    const realMatchMedia = window.matchMedia;
    try {
      for (const reduce of [true, false]) {
        twoTables();
        const o = mountOverlay({ copy: async () => {} });
        const target = o.candidates[1].el as HTMLElement;
        let behavior: ScrollBehavior | undefined;
        // Pretend the table sits far below the fold (happy-dom has no layout).
        target.getBoundingClientRect = () => ({ top: 5000, bottom: 5100, left: 0, right: 100, width: 100, height: 100, x: 0, y: 5000, toJSON() {} }) as DOMRect;
        target.scrollIntoView = (opts?: boolean | ScrollIntoViewOptions) => {
          behavior = (opts as ScrollIntoViewOptions).behavior;
        };
        window.matchMedia = ((q: string) => ({ matches: reduce && q.includes("reduce") })) as typeof window.matchMedia;
        o.select(1);
        expect(behavior).toBe(reduce ? "auto" : "smooth");
        o.destroy();
      }
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  test("a cancelled pointer ends a panel drag", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const head = $(o, ".head")!;
    head.dispatchEvent(new PointerEvent("pointerdown", { button: 0, clientX: 900, clientY: 30, bubbles: true }));
    expect(head.classList.contains("dragging")).toBe(true);
    head.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true }));
    expect(head.classList.contains("dragging")).toBe(false);
    o.destroy();
  });

  test("the panel fits narrow windows and keeps its scrolling to itself", () => {
    people();
    const o = mountOverlay({ copy: async () => {} });
    const css = $(o, "style")!.textContent!;
    expect(css).toContain("width: min(360px, calc(100vw - 32px))");
    expect(css.match(/overscroll-behavior: contain/g)?.length).toBe(4); // body, table list, preview, column list
    o.destroy();
  });
});
