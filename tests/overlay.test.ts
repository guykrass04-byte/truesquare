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
    document.documentElement.lang = "";
  });

  describe("preview and column picker", () => {
    const people = () => {
      document.body.innerHTML = `<table>
        <tr><th>Name</th><th>Age</th><th>City</th></tr>
        ${Array.from({ length: 9 }, (_, i) => `<tr><td>P${i}</td><td>${20 + i}</td><td>C${i}</td></tr>`).join("")}
      </table>`;
    };
    const $ = (o: { host: HTMLElement }, sel: string) => o.host.shadowRoot!.querySelector<HTMLElement>(sel);
    const $$ = (o: { host: HTMLElement }, sel: string) => Array.from(o.host.shadowRoot!.querySelectorAll<HTMLElement>(sel));
    const headerCells = (o: { host: HTMLElement }) => $$(o, "table.pv tr:first-child th").map((c) => c.textContent);

    test("hidden until a table is picked, then shows the first 6 rows and the size", () => {
      twoTables();
      const o = mountOverlay({ copy: async () => {} });
      expect(($(o, ".preview") as HTMLElement).hidden).toBe(true);
      people();
      const p = mountOverlay({ copy: async () => {} });
      expect(($(p, ".preview") as HTMLElement).hidden).toBe(false);
      expect($(p, ".pmeta")?.textContent).toBe("Preview · 10 rows × 3 cols (first 6 shown)");
      expect($$(p, "table.pv tr").length).toBe(6);
      expect(headerCells(p)).toEqual(["Name", "Age", "City"]);
      expect($(p, "details.cols summary")?.textContent).toBe("Columns: 3 of 3");
      expect(($(p, "button.link") as HTMLButtonElement).hidden).toBe(true);
      p.destroy();
    });

    test("unticking a column drops it from the preview and every export", async () => {
      people();
      const copied: string[] = [];
      const o = mountOverlay({ copy: async (t) => void copied.push(t) });
      const age = $(o, 'input[data-col="1"]') as HTMLInputElement;
      age.checked = false;
      age.dispatchEvent(new Event("change"));
      expect(headerCells(o)).toEqual(["Name", "City"]);
      expect($(o, "details.cols summary")?.textContent).toBe("Columns: 2 of 3");
      expect($(o, "li.col.off")?.textContent).toContain("Age");
      await o.exportSelected("csv");
      expect(copied[0].split("\r\n")[0]).toBe("Name,City");
      expect(copied[0].split("\r\n")[1]).toBe("P0,C0");
      o.destroy();
    });

    test("arrows reorder columns, the end arrows are disabled, and Reset restores", async () => {
      people();
      const copied: string[] = [];
      const o = mountOverlay({ copy: async (t) => void copied.push(t) });
      expect(($(o, 'button[data-col="0"][data-dir="up"]') as HTMLButtonElement).disabled).toBe(true);
      expect(($(o, 'button[data-col="2"][data-dir="down"]') as HTMLButtonElement).disabled).toBe(true);
      ($(o, 'button[data-col="2"][data-dir="up"]') as HTMLButtonElement).click();
      ($(o, 'button[data-col="2"][data-dir="up"]') as HTMLButtonElement).click();
      expect(headerCells(o)).toEqual(["City", "Name", "Age"]);
      expect($$(o, "li.col label").map((l) => l.textContent?.trim())).toEqual(["City", "Name", "Age"]);
      await o.exportSelected("tsv");
      expect(copied[0].split("\n")[1]).toBe("C0\tP0\t20");
      const reset = $(o, "button.link") as HTMLButtonElement;
      expect(reset.hidden).toBe(false);
      reset.click();
      expect(headerCells(o)).toEqual(["Name", "Age", "City"]);
      expect(reset.hidden).toBe(true);
      o.destroy();
    });

    test("no columns left: export buttons disable and export refuses", async () => {
      people();
      const o = mountOverlay({ copy: async () => {} });
      for (const i of [0, 1, 2]) {
        const cb = $(o, `input[data-col="${i}"]`) as HTMLInputElement;
        cb.checked = false;
        cb.dispatchEvent(new Event("change"));
      }
      expect($(o, ".pvwrap .empty")?.textContent).toBe("No columns selected.");
      expect($$(o, "button.fmt").every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
      await expect(o.exportSelected("csv")).rejects.toThrow("Pick at least one column.");
      o.destroy();
    });

    test("picking another table starts fresh with all its columns", () => {
      twoTables();
      const o = mountOverlay({ copy: async () => {} });
      o.select(0);
      const b = $(o, 'input[data-col="1"]') as HTMLInputElement;
      b.checked = false;
      b.dispatchEvent(new Event("change"));
      o.select(1);
      o.select(0);
      expect(headerCells(o)).toEqual(["A", "B"]);
      o.destroy();
    });

    test("toggling skip-empty refreshes the preview and resets a stale plan", () => {
      twoTables();
      const o = mountOverlay({ copy: async () => {} });
      o.select(1);
      expect(headerCells(o)).toEqual(["C"]);
      const empty = $$(o, '.opts input[type="checkbox"]')[1] as HTMLInputElement;
      empty.checked = false;
      empty.dispatchEvent(new Event("change"));
      expect(headerCells(o)).toEqual(["C", ""]);
      expect($(o, "details.cols summary")?.textContent).toBe("Columns: 2 of 2");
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
