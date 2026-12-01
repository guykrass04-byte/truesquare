import { beforeEach, describe, expect, test } from "bun:test";
import { cellText, dropEmpty, htmlTableToMatrix, pickColumns, rectangular, ariaGridToMatrix, repeatedToMatrix } from "../src/core/extract";

const html = (s: string) => {
  document.body.innerHTML = s;
};
const table = () => document.querySelector("table") as HTMLTableElement;

beforeEach(() => html(""));

describe("htmlTableToMatrix", () => {
  test("reads header and body rows in order", () => {
    html(`<table><thead><tr><th>Name</th><th>Qty</th></tr></thead>
      <tbody><tr><td>Apple</td><td>3</td></tr><tr><td>Pear</td><td>5</td></tr></tbody></table>`);
    expect(htmlTableToMatrix(table())).toEqual([["Name", "Qty"], ["Apple", "3"], ["Pear", "5"]]);
  });

  test("keeps numbers exactly as displayed (review: 1,420 became 1,42)", () => {
    html(`<table><tr><th>Amount</th><th>Rate</th></tr><tr><td>1,420</td><td>3.50%</td></tr><tr><td>1.420,75</td><td>-0,5</td></tr></table>`);
    expect(htmlTableToMatrix(table())).toEqual([["Amount", "Rate"], ["1,420", "3.50%"], ["1.420,75", "-0,5"]]);
  });

  test("expands colspan and rowspan (review: merged cells lost)", () => {
    html(`<table>
      <tr><th colspan="2">Region</th><th>Total</th></tr>
      <tr><td rowspan="2">EU</td><td>DE</td><td>10</td></tr>
      <tr><td>FR</td><td>7</td></tr></table>`);
    expect(htmlTableToMatrix(table())).toEqual([
      ["Region", "Region", "Total"],
      ["EU", "DE", "10"],
      ["EU", "FR", "7"],
    ]);
  });

  test("rowspan past the last row does not invent rows", () => {
    html(`<table><tr><td rowspan="9">A</td><td>B</td></tr><tr><td>C</td></tr></table>`);
    expect(htmlTableToMatrix(table())).toEqual([["A", "B"], ["A", "C"]]);
  });

  test("ignores rows of nested tables", () => {
    html(`<table><tr><th>Outer</th><th>Info</th></tr>
      <tr><td>x</td><td><table><tr><td>inner1</td></tr><tr><td>inner2</td></tr></table></td></tr></table>`);
    const m = htmlTableToMatrix(table());
    expect(m.length).toBe(2);
    expect(m[1][0]).toBe("x");
  });

  test("pads ragged rows", () => {
    html(`<table><tr><td>a</td><td>b</td><td>c</td></tr><tr><td>d</td></tr></table>`);
    expect(htmlTableToMatrix(table())).toEqual([["a", "b", "c"], ["d", "", ""]]);
  });

  test("skips hidden rows", () => {
    html(`<table><tr><td>a</td><td>b</td></tr><tr style="display:none"><td>x</td><td>y</td></tr><tr><td>c</td><td>d</td></tr></table>`);
    expect(htmlTableToMatrix(table())).toEqual([["a", "b"], ["c", "d"]]);
  });
});

describe("cellText", () => {
  const cell = (inner: string) => {
    html(`<div id="c">${inner}</div>`);
    return document.getElementById("c")!;
  };

  test("collapses whitespace and turns <br> into a space", () => {
    expect(cellText(cell("  Hello <br>  world\n\t!"))).toBe("Hello world !");
  });

  test("flattens lists (review: lists mangled)", () => {
    expect(cellText(cell("<ul><li>red</li><li>green</li><li>blue</li></ul>"))).toBe("red; green; blue");
  });

  test("links as text by default", () => {
    expect(cellText(cell('<a href="https://x.dev/a">Docs</a>'))).toBe("Docs");
  });

  test("links as Markdown when asked (review: links stripped)", () => {
    expect(cellText(cell('See <a href="https://x.dev/a b">the [docs]</a>'), { links: "markdown" })).toBe(
      "See [the \\[docs\\]](https://x.dev/a%20b)",
    );
  });

  test("skips scripts, styles, buttons and hidden spans", () => {
    expect(cellText(cell('Total<script>x=1</script><style>.a{}</style><button>Sort</button><span hidden>secret</span>'))).toBe("Total");
  });

  test("uses image alt text", () => {
    expect(cellText(cell('<img src="x.png" alt="Yes"> ok'))).toBe("Yes ok");
  });
});

describe("div-built tables", () => {
  test("ARIA grid (review: table not detected)", () => {
    html(`<div role="grid" id="g">
      <div role="row"><div role="columnheader">Ticker</div><div role="columnheader">Price</div></div>
      <div role="row"><div role="gridcell">ACME</div><div role="gridcell">12.40</div></div>
    </div>`);
    expect(ariaGridToMatrix(document.getElementById("g")!)).toEqual([["Ticker", "Price"], ["ACME", "12.40"]]);
  });

  test("repeated ul > li > div (review: ul > li > div tables)", () => {
    html(`<ul id="l">
      <li><div>Alice</div><div>Admin</div></li>
      <li><div>Bob</div><div>Editor</div></li>
      <li><div>Cy</div><div>Viewer</div></li></ul>`);
    expect(repeatedToMatrix(document.getElementById("l")!)).toEqual([["Alice", "Admin"], ["Bob", "Editor"], ["Cy", "Viewer"]]);
  });
});

describe("matrix helpers", () => {
  test("rectangular", () => expect(rectangular([["a"], ["b", "c"]])).toEqual([["a", ""], ["b", "c"]]));
  test("dropEmpty removes blank rows and columns", () =>
    expect(dropEmpty([["a", "", "b"], ["", "", ""], ["c", "", "d"]])).toEqual([["a", "b"], ["c", "d"]]));
  test("dropEmpty on an all-blank matrix", () => expect(dropEmpty([["", ""]])).toEqual([]));
  test("pickColumns reorders and drops", () => expect(pickColumns([["a", "b", "c"]], [2, 0])).toEqual([["c", "a"]]));
});
