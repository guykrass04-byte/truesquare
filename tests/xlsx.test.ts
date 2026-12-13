import { describe, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import { columnDecimals, columnName, decimalForLang, inferDecimal, parseNumber, safeSheetName, toXLSX } from "../src/core/xlsx";
import { ExportError } from "../src/core/errors";

const parts = (bytes: Uint8Array) => {
  const files = unzipSync(bytes);
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
};

/** Reads the sheet back as { A1: {type, value, style} } using the shared-strings table. */
function readSheet(bytes: Uint8Array) {
  const p = parts(bytes);
  const strings = [...p["xl/sharedStrings.xml"].matchAll(/<si><t xml:space="preserve">([\s\S]*?)<\/t><\/si>/g)].map((x) => x[1]);
  const cells: Record<string, { type: "s" | "n"; value: string; style: number }> = {};
  for (const c of p["xl/worksheets/sheet1.xml"].matchAll(/<c r="([A-Z]+\d+)"(?: s="(\d+)")?( t="s")?><v>([^<]*)<\/v><\/c>/g)) {
    cells[c[1]] = { type: c[3] ? "s" : "n", value: c[3] ? strings[Number(c[4])] : c[4], style: Number(c[2] ?? 0) };
  }
  return { cells, parts: p };
}

describe("parseNumber", () => {
  const cases: [string, "." | ",", number | null, string?][] = [
    ["1420", ".", 1420, "General"],
    ["1,420", ".", 1420, "#,##0"],
    ["1,420", ",", 1.42, "0.000"], // keeps all 3 decimals so it still displays as 1,420
    ["1.234,56", ",", 1234.56, "#,##0.00"],
    ["1,234.56", ".", 1234.56, "#,##0.00"],
    ["1 234 567", ".", 1234567, "#,##0"],
    ["1 234,5", ",", 1234.5, "#,##0.0"],
    ["-12.50", ".", -12.5, "0.00"],
    ["−5", ".", -5, "General"],
    ["(1,234)", ".", -1234, "#,##0"],
    ["12.5%", ".", 0.125, "0.0%"],
    ["45 %", ".", 0.45, "0%"],
    ["$1,299.00", ".", 1299, '"$"#,##0.00'],
    ["-$5", ".", -5, '"$"#,##0'],
    ["$-5", ".", -5, '"$"#,##0'],
    ["12,50 €", ",", 12.5, '#,##0.00" €"'],
    ["₹2,50,000", ".", null], // Indian lakh grouping isn't 3-digit groups: kept as text rather than guessed
    [".5", ".", 0.5, "0.0"],
    ["0", ".", 0, "General"],
    ["0.75", ".", 0.75, "0.00"],
    // stays text
    ["007", ".", null],
    ["+91 98765 43210", ".", null],
    ["4111111111111111", ".", null], // 16 digits: Excel would round it
    ["2026-12-04", ".", null],
    ["10:30", ".", null],
    ["1.2.3", ".", null],
    ["N/A", ".", null],
    ["", ".", null],
    ["-", ".", null],
    ["12 apples", ".", null],
    ["1,42,0", ".", null],
  ];
  for (const [raw, dec, value, format] of cases) {
    test(`${JSON.stringify(raw)} with "${dec}" decimal`, () => {
      const p = parseNumber(raw, dec);
      if (value === null) expect(p).toBeNull();
      else {
        expect(p?.value).toBeCloseTo(value, 10);
        expect(p?.format).toBe(format!);
      }
    });
  }
});

describe("inferDecimal", () => {
  test("dot evidence", () => expect(inferDecimal(["1,420", "3.5", "12"])).toBe("."));
  test("comma evidence", () => expect(inferDecimal(["1.420", "3,5", "12"])).toBe(","));
  test("both separators in one value decide it", () => expect(inferDecimal(["1.234,56"])).toBe(","));
  test("repeated separator is thousands", () => expect(inferDecimal(["1.234.567"])).toBe(","));
  test("no evidence falls back to the hint", () => {
    expect(inferDecimal(["1,420", "2,000"])).toBe(".");
    expect(inferDecimal(["1,420", "2,000"], ",")).toBe(",");
  });
  test("conflicting evidence means keep the column as text", () => expect(inferDecimal(["3.5", "3,5"])).toBeNull());
});

test("decimalForLang", () => {
  expect(decimalForLang("de-DE")).toBe(",");
  expect(decimalForLang("fr")).toBe(",");
  expect(decimalForLang("en-US")).toBe(".");
  expect(decimalForLang("es-MX")).toBe(".");
  expect(decimalForLang("")).toBe(".");
  expect(decimalForLang(null)).toBe(".");
});

test("columnName", () => {
  expect([0, 25, 26, 51, 52, 701, 702, 16383].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA", "XFD"]);
});

test("safeSheetName", () => {
  expect(safeSheetName("Table 1: Sales [Q3] / 2026?")).toBe("Table 1 Sales Q3 2026");
  expect(safeSheetName("x".repeat(40))).toHaveLength(31);
  expect(safeSheetName("'quoted'")).toBe("quoted");
  expect(safeSheetName("")).toBe("Sheet1");
});

describe("toXLSX", () => {
  const table = [
    ["Name", "Units", "Price", "Share", "Code"],
    ["Widget", "1,420", "$12.50", "12.5%", "007"],
    ["Gadget & <Co>", "3", "$1,299.00", "4%", "0042"],
  ];

  test("is a zip with every part Excel needs", () => {
    const bytes = toXLSX(table);
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe("PK");
    expect(Object.keys(parts(bytes)).sort()).toEqual(
      [
        "[Content_Types].xml",
        "_rels/.rels",
        "xl/_rels/workbook.xml.rels",
        "xl/sharedStrings.xml",
        "xl/styles.xml",
        "xl/workbook.xml",
        "xl/worksheets/sheet1.xml",
      ].sort(),
    );
  });

  test("numbers become numbers, codes and header stay text, header is bold", () => {
    const { cells } = readSheet(toXLSX(table));
    expect(cells.A1).toEqual({ type: "s", value: "Name", style: 1 });
    expect(cells.B1.type).toBe("s");
    expect(cells.B2).toMatchObject({ type: "n", value: "1420" });
    expect(cells.C3).toMatchObject({ type: "n", value: "1299" });
    expect(cells.D2).toMatchObject({ type: "n", value: "0.125" });
    expect(cells.E2).toMatchObject({ type: "s", value: "007" });
    expect(cells.E3).toMatchObject({ type: "s", value: "0042" });
    expect(cells.A3.value).toBe("Gadget &amp; &lt;Co&gt;");
  });

  test("number formats keep the look of the page", () => {
    const { cells, parts: p } = readSheet(toXLSX(table));
    const xfs = [...p["xl/styles.xml"].matchAll(/<xf numFmtId="(\d+)"[^>]*\/>/g)].slice(1).map((x) => Number(x[1])); // skip cellStyleXfs
    const fmtOf = (ref: string) => xfs[cells[ref].style];
    expect(fmtOf("B2")).toBe(3); // #,##0
    expect(fmtOf("D2")).toBeGreaterThanOrEqual(164); // custom 0.0%
    expect(p["xl/styles.xml"]).toContain('formatCode="0.0%"');
    expect(p["xl/styles.xml"]).toContain('formatCode="&quot;$&quot;#,##0.00"');
    expect(fmtOf("D3")).toBe(9); // 0%
  });

  test("comma-decimal pages: 1.234,56 is 1234.56", () => {
    const { cells } = readSheet(toXLSX([["Betrag"], ["1.234,56"], ["7,5"]], { decimalHint: "," }));
    expect(cells.A2.value).toBe("1234.56");
    expect(cells.A3.value).toBe("7.5");
  });

  test("ambiguous 1,420 follows the page language", () => {
    expect(readSheet(toXLSX([["n"], ["1,420"]], { decimalHint: "." })).cells.A2.value).toBe("1420");
    expect(readSheet(toXLSX([["n"], ["1,420"]], { decimalHint: "," })).cells.A2.value).toBe("1.42");
  });

  test("a column with conflicting separators stays text", () => {
    const { cells } = readSheet(toXLSX([["n"], ["3.5"], ["3,5"]]));
    expect(cells.A2.type).toBe("s");
    expect(cells.A3.type).toBe("s");
  });

  test("numbers: false keeps everything as text", () => {
    expect(readSheet(toXLSX(table, { numbers: false })).cells.B2.type).toBe("s");
  });

  test("formulas are stored as plain text, never as formulas", () => {
    const { cells, parts: p } = readSheet(toXLSX([["h"], ["=HYPERLINK(\"http://x\",\"y\")"], ["@SUM(A1)"]]));
    expect(cells.A2.type).toBe("s");
    expect(p["xl/worksheets/sheet1.xml"]).not.toContain("<f>");
  });

  test("XML-unsafe text is cleaned: control chars, lone surrogates, _xHHHH_ escapes", () => {
    const { cells } = readSheet(toXLSX([["h"], ["a\u0001b\u0008c"], ["x\ud800y"], ["_x0041_"], ["😀 ok"]]));
    expect(cells.A2.value).toBe("abc");
    expect(cells.A3.value).toBe("xy");
    expect(cells.A4.value).toBe("_x005F_x0041_");
    expect(cells.A5.value).toBe("😀 ok");
  });

  test("leading and trailing spaces survive", () => {
    expect(readSheet(toXLSX([["  padded "]])).cells.A1.value).toBe("  padded ");
  });

  test("ragged rows, empty cells skipped, dimension covers the widest row", () => {
    const { cells, parts: p } = readSheet(toXLSX([["a", "b", "c"], ["x"], ["", "", "z"]]));
    expect(cells.B2).toBeUndefined();
    expect(cells.C3.value).toBe("z");
    expect(p["xl/worksheets/sheet1.xml"]).toContain('<dimension ref="A1:C3"/>');
  });

  test("header row is frozen; a single-row table is not", () => {
    expect(parts(toXLSX(table))["xl/worksheets/sheet1.xml"]).toContain('state="frozen"');
    expect(parts(toXLSX([["only"]]))["xl/worksheets/sheet1.xml"]).not.toContain("frozen");
  });

  test("sheet name is sanitised and escaped", () => {
    expect(parts(toXLSX(table, { sheetName: 'Table 1: "R&D"' }))["xl/workbook.xml"]).toContain(
      'name="Table 1 &quot;R&amp;D&quot;"',
    );
  });

  test("repeated strings share one entry", () => {
    const sst = parts(toXLSX([["a"], ["x"], ["x"], ["x"]]))["xl/sharedStrings.xml"];
    expect(sst).toContain('count="4" uniqueCount="2"');
  });

  test("empty matrix still makes a valid workbook", () => {
    expect(Object.keys(parts(toXLSX([])))).toContain("xl/worksheets/sheet1.xml");
  });

  test("10,000 rows × 12 columns in well under a few seconds", () => {
    const big = [Array.from({ length: 12 }, (_, i) => `Col ${i}`)];
    for (let r = 0; r < 10_000; r++) big.push(Array.from({ length: 12 }, (_, c) => (c % 2 ? `${(r * c).toLocaleString("en-US")}.5` : `row ${r} text ${c}`)));
    const t0 = performance.now();
    const bytes = toXLSX(big);
    const ms = performance.now() - t0;
    const { cells } = readSheet(bytes);
    expect(cells.L10001.type).toBe("n");
    expect(ms).toBeLessThan(3000);
  });
});

// Chrome throws a RangeError once Math.max(...rows) passes about 125k arguments; Bun only past ~1M.
// These pin the loop-based width so "No row limit" holds for huge tables.
describe("huge tables", () => {
  test("a 200,000-row table exports to a real .xlsx", () => {
    const m = [["id", "value"], ...Array.from({ length: 200_000 }, (_, i) => [`r${i}`, String(i)])];
    const files = unzipSync(toXLSX(m));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain('<row r="200001">');
    expect(sheet).toContain('<dimension ref="A1:B200001"/>');
  });

  test("past Excel's row limit it says so instead of crashing", () => {
    const row = ["a"];
    const m = new Array<string[]>(1_048_577).fill(row);
    expect(() => toXLSX(m)).toThrow(ExportError);
  });
});

test("columnDecimals decides each column from its body values", () => {
  const m = [["Price", "Code", "Rate"], ["1.234,50", "007", "3.5"], ["99,9", "123", "2.25"]];
  expect(columnDecimals(m, 1, ".")).toEqual([",", ".", "."]);
  expect(columnDecimals([["1,420"]], 0, ",")).toEqual([","]);
  expect(columnDecimals([], 1, ".")).toEqual([]);
});
