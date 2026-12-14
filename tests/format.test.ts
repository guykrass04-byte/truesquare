import { describe, expect, test } from "bun:test";
import { guardFormula, serialise, toCSV, toHTML, toMarkdown, toTSV } from "../src/core/format";

describe("toCSV", () => {
  test("RFC 4180 quoting: commas, quotes, newlines, edge spaces", () => {
    expect(toCSV([["a,b", 'say "hi"', "line1\nline2", " pad", "plain"]])).toBe(
      '"a,b","say ""hi""","line1\nline2"," pad",plain',
    );
  });

  test("rows joined with CRLF", () => expect(toCSV([["a"], ["b"]])).toBe("a\r\nb"));

  test("BOM for Excel", () => expect(toCSV([["é"]], { bom: true })).toBe("﻿é"));

  test("1,420 survives a CSV round trip because it is quoted", () => expect(toCSV([["1,420"]])).toBe('"1,420"'));

  test("custom delimiter", () => expect(toCSV([["a;b", "c"]], { delimiter: ";" })).toBe('"a;b";c'));
});

describe("guardFormula (CSV injection)", () => {
  test("neutralises formulas", () => {
    expect(guardFormula("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(guardFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(guardFormula("+cmd|x")).toBe("'+cmd|x");
    expect(guardFormula("-2+3")).toBe("'-2+3");
  });

  test("leaves real numbers and phone numbers alone", () => {
    for (const v of ["-5", "+12.5", "-1,420.00", "+91 98765 43210", "-3%", "plain", ""]) expect(guardFormula(v)).toBe(v);
  });
});

describe("toTSV", () => {
  test("tabs and newlines inside cells become spaces so paste stays aligned", () => {
    expect(toTSV([["a\tb", "c\nd"], ["e", "f"]])).toBe("a b\tc d\ne\tf");
  });
  test("escapeFormulas neutralises formula cells and leaves numbers alone", () => {
    const m = [["=HYPERLINK(\"x\")", "@SUM(A1)", "+cmd|x"], ["-1420", "+12.5", "plain"]];
    expect(toTSV(m, { escapeFormulas: true })).toBe("'=HYPERLINK(\"x\")\t'@SUM(A1)\t'+cmd|x\n-1420\t+12.5\tplain");
    expect(toTSV([["=1+1"]])).toBe("=1+1");
  });
  test("leading whitespace or a newline can't smuggle a formula past the guard", () => {
    expect(toTSV([["\n=1+1", "  @A1", " -2+3", " -5"]], { escapeFormulas: true })).toBe("' =1+1\t'  @A1\t' -2+3\t -5");
  });
});

describe("toMarkdown", () => {
  test("header, separator, escaped pipes", () => {
    expect(toMarkdown([["Name", "Note"], ["a|b", "x\ny"]])).toBe("| Name | Note |\n| --- | --- |\n| a\\|b | x<br>y |");
  });
  test("empty matrix", () => expect(toMarkdown([])).toBe(""));
  test("ragged rows padded", () => expect(toMarkdown([["a", "b"], ["c"]])).toBe("| a | b |\n| --- | --- |\n| c |  |"));
});

describe("toHTML", () => {
  test("escapes and uses th for the header", () => {
    expect(toHTML([["<b>", "x"], ["a&b", '"q"']])).toBe(
      "<table><thead><tr><th>&lt;b&gt;</th><th>x</th></tr></thead><tbody><tr><td>a&amp;b</td><td>&quot;q&quot;</td></tr></tbody></table>",
    );
  });
});

test("serialise csv guards formulas by default", () => {
  expect(serialise([["=1+1"]], "csv")).toBe("'=1+1");
});

test("toMarkdown handles more rows than Chrome allows as call arguments", () => {
  const m = new Array<string[]>(1_100_000).fill(["a"]);
  const md = toMarkdown(m);
  expect(md.startsWith("| a |\n| --- |\n| a |")).toBe(true);
  expect(md.split("\n").length).toBe(1_100_001);
});
