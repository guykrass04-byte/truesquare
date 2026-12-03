import { describe, expect, test } from "bun:test";
import { decimalOfLocale, localiseNumbers } from "../src/core/localise";

// Rows taken from de.wikipedia.org "Liste der Staaten der Erde" (the 2026-12-04 manual test).
const german = [
  ["Staat", "Einwohner 2024", "Fläche in km²", "Einw. pro km²", "ISO"],
  ["Abchasien", "240.000", "8.600", "27,9", ""],
  ["Afghanistan", "42.600.000", "652.230", "65,3", "AFG"],
  ["Ägypten", "106.300.000", "1.001.450", "106", "EGY"],
  ["Albanien", "2.800.000", "28.748", "97,4", "ALB"],
];

describe("localiseNumbers", () => {
  test("German page into an English spreadsheet: the bug from the manual test", () => {
    const out = localiseNumbers(german, { pageDecimal: ",", readerDecimal: "." });
    expect(out[0]).toEqual(german[0]); // header untouched
    expect(out[1]).toEqual(["Abchasien", "240000", "8600", "27.9", ""]);
    expect(out[2]).toEqual(["Afghanistan", "42600000", "652230", "65.3", "AFG"]);
    expect(out[3]).toEqual(["Ägypten", "106300000", "1001450", "106", "EGY"]);
  });

  test("columns decide their own decimal mark even when the page lang is missing", () => {
    // No lang hint: "8.600" alone is ambiguous, but "1.001.450" (repeated dot) settles the column.
    expect(localiseNumbers(german, { readerDecimal: "." })[2][2]).toBe("652230");
    expect(localiseNumbers(german, { readerDecimal: "." })[1][3]).toBe("27.9");
  });

  test("German page into a German spreadsheet keeps decimal commas", () => {
    const out = localiseNumbers(german, { pageDecimal: ",", readerDecimal: "," });
    expect(out[1]).toEqual(["Abchasien", "240000", "8600", "27,9", ""]);
  });

  test("English page into a German spreadsheet: 1,420 no longer becomes 1,42", () => {
    const m = [["Item", "Units", "Price", "Share"], ["A", "1,420", "$1,299.50", "17.3%"], ["B", "38,857", "-$5.00", "0.0005%"]];
    expect(localiseNumbers(m, { pageDecimal: ".", readerDecimal: "," }).slice(1)).toEqual([
      ["A", "1420", "$1299,50", "17,3%"],
      ["B", "38857", "-$5,00", "0,0005%"],
    ]);
  });

  test("English page into an English spreadsheet only drops thousands separators", () => {
    const m = [["Location", "Population", "% of world"], ["World", "8,232,000,000", "100%"], ["India", "1,429,404,000", "17.3%"]];
    expect(localiseNumbers(m, { pageDecimal: ".", readerDecimal: "." }).slice(1)).toEqual([
      ["World", "8232000000", "100%"],
      ["India", "1429404000", "17.3%"],
    ]);
  });

  test("non-numbers and ambiguous columns stay exactly as displayed", () => {
    const m = [
      ["h", "mixed", "code", "date", "note"],
      ["x", "3.5", "007", "1 Jul 2026", "15,8 bezogen auf das Festland"],
      ["y", "3,5", "0042", "13 Jun 2025", "Official estimate[5]"],
    ];
    expect(localiseNumbers(m, { pageDecimal: ".", readerDecimal: "," })).toEqual(m);
  });

  test("ragged rows are fine", () => {
    expect(localiseNumbers([["a", "b"], ["1.234,5"]], { pageDecimal: ",", readerDecimal: "." })).toEqual([["a", "b"], ["1234.5"]]);
  });
});

test("decimalOfLocale reads the browser's number format", () => {
  expect(decimalOfLocale("en-US")).toBe(".");
  expect(decimalOfLocale("en-IN")).toBe(".");
  expect(decimalOfLocale("de-DE")).toBe(",");
  expect(decimalOfLocale("fr-FR")).toBe(",");
  expect(decimalOfLocale("not a locale!!")).toBe(".");
});
