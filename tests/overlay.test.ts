import { beforeEach, describe, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import { fileNameFor, mountOverlay, XLSX_MIME } from "../src/ui/overlay";

beforeEach(() => {
  document.body.innerHTML = "";
  document.getElementById("truesquare-host")?.remove();
  document.title = "Q3: Sales / Report";
});

const twoTables = () => {
  document.body.innerHTML = `
    <table id="t1"><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><a href="https://x.dev/">link</a></td></tr></table>
    <table id="t2"><tr><th>C</th><th></th></tr><tr><td>3</td><td></td></tr><tr><td></td><td></td></tr></table>`;
};

describe("overlay", () => {
  test("lists every table and copies TSV for the selected one", async () => {
    twoTables();
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t) });
    expect(o.candidates.length).toBe(2);
    const items = o.host.shadowRoot!.querySelectorAll(".item");
    expect(items.length).toBe(2);
    o.select(0);
    await o.exportSelected("tsv");
    expect(copied).toEqual(["A\tB\n1\tlink"]);
    o.destroy();
    expect(document.getElementById("truesquare-host")).toBeNull();
  });

  test("buttons stay disabled until a table is picked", () => {
    twoTables();
    const o = mountOverlay({ copy: async () => {} });
    const btns = Array.from(o.host.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.fmt"));
    expect(btns.every((b) => b.disabled)).toBe(true);
    o.select(1);
    expect(btns.every((b) => !b.disabled)).toBe(true);
    o.destroy();
  });

  test("skip-empty is on by default; Markdown links when ticked", async () => {
    twoTables();
    const copied: string[] = [];
    const o = mountOverlay({ copy: async (t) => void copied.push(t) });
    o.select(1);
    await o.exportSelected("markdown");
    expect(copied[0]).toBe("| C |\n| --- |\n| 3 |");
    const linkBox = o.host.shadowRoot!.querySelector<HTMLInputElement>('.opts input[type="checkbox"]')!;
    linkBox.checked = true;
    o.select(0);
    await o.exportSelected("markdown");
    expect(copied[1]).toBe("| A | B |\n| --- | --- |\n| 1 | [link](https://x.dev/) |");
    o.destroy();
  });

  test("download CSV has a BOM and a safe filename", async () => {
    twoTables();
    const downloads: [string, string | Uint8Array, string][] = [];
    const o = mountOverlay({ copy: async () => {}, download: (f, t, m) => void downloads.push([f, t, m]) });
    o.select(0);
    await o.exportSelected("csv-download");
    expect(downloads[0][0]).toBe("Q3 Sales Report.csv");
    expect(downloads[0][1]).toBe("﻿A,B\r\n1,link");
    expect(downloads[0][2]).toBe("text/csv;charset=utf-8");
    o.destroy();
  });

  test("download Excel writes an .xlsx with real numbers and a safe filename", async () => {
    document.body.innerHTML = `<table><caption>Sales</caption><tr><th>Item</th><th>Units</th></tr><tr><td>Widget</td><td>1,420</td></tr></table>`;
    const downloads: [string, string | Uint8Array, string][] = [];
    const o = mountOverlay({ copy: async () => {}, download: (f, d, m) => void downloads.push([f, d, m]) });
    await o.exportSelected("xlsx-download");
    const [name, data, mime] = downloads[0];
    expect(name).toBe("Q3 Sales Report.xlsx");
    expect(mime).toBe(XLSX_MIME);
    const files = unzipSync(data as Uint8Array);
    expect(strFromU8(files["xl/worksheets/sheet1.xml"])).toContain("<v>1420</v>");
    expect(strFromU8(files["xl/workbook.xml"])).toContain('name="Table 1 Sales"');
    expect(o.host.shadowRoot!.querySelector(".status")?.textContent).toBe("Downloaded 2 rows as Excel.");
    o.destroy();
  });

  test("auto-selects when the page has exactly one table", () => {
    document.body.innerHTML = `<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`;
    const o = mountOverlay({ copy: async () => {} });
    expect(o.host.shadowRoot!.querySelector('.item[aria-selected="true"]')).not.toBeNull();
    o.destroy();
  });

  test("shows a helpful message when nothing is found", () => {
    document.body.innerHTML = `<p>No tables here</p>`;
    const o = mountOverlay({ copy: async () => {} });
    expect(o.host.shadowRoot!.querySelector(".empty")?.textContent).toContain("No tables found");
    o.destroy();
  });

  test("Escape closes the panel", () => {
    twoTables();
    mountOverlay({ copy: async () => {} });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.getElementById("truesquare-host")).toBeNull();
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

test("fileNameFor strips characters Windows refuses", () => {
  expect(fileNameFor('a<b>:"c"/d\\e|f?g*', "csv")).toBe("a b c d e f g.csv");
  expect(fileNameFor("   ", "csv")).toBe("table.csv");
});
