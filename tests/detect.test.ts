import { describe, expect, test } from "bun:test";
import { findTables } from "../src/core/detect";

const html = (s: string) => {
  document.body.innerHTML = s;
};

describe("findTables", () => {
  test("finds a real table with its caption as the label", () => {
    html(`<table><caption>Q3 sales</caption><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`);
    const found = findTables(document);
    expect(found.length).toBe(1);
    expect(found[0]).toMatchObject({ kind: "table", rows: 2, cols: 2, label: "Table 1: Q3 sales" });
  });

  test("skips layout tables and one-cell tables", () => {
    // A 2x2 page-layout table (sidebar + content) wrapping a real data table.
    html(`<table><tr><td>Menu</td><td><table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table></td></tr>
      <tr><td>Footer</td><td>(c) 2026</td></tr></table>
      <table><tr><td>only</td></tr></table>`);
    const found = findTables(document);
    expect(found.length).toBe(1); // only the inner data table
    expect(found[0].rows).toBe(2);
    expect(found[0].extract()).toEqual([["a", "b"], ["c", "d"]]);
  });

  test("finds ARIA grids and repeated lists, in document order", () => {
    html(`
      <ul class="rows"><li><span>a</span><span>1</span></li><li><span>b</span><span>2</span></li><li><span>c</span><span>3</span></li></ul>
      <div role="table" aria-label="Prices">
        <div role="row"><span role="columnheader">X</span><span role="columnheader">Y</span></div>
        <div role="row"><span role="cell">1</span><span role="cell">2</span></div>
      </div>
      <table><tr><th>P</th><th>Q</th></tr><tr><td>1</td><td>2</td></tr></table>`);
    const kinds = findTables(document).map((c) => c.kind);
    expect(kinds).toEqual(["repeated", "aria", "table"]);
    const labels = findTables(document).map((c) => c.label);
    expect(labels[1]).toBe("Table 2: Prices"); // one numbering for every kind, no "Grid"
    expect(labels[2]).toBe("Table 3: P, Q"); // no caption: named by its header cells
  });

  test("uncaptioned labels list the first three headers, then an ellipsis", () => {
    document.body.innerHTML = `<table><tr><th>Region</th><th>Population</th><th>Share</th><th>Year</th></tr>
      <tr><td>Asia</td><td>4.8bn</td><td>58%</td><td>2025</td></tr></table>`;
    expect(findTables(document)[0].label).toBe("Table 1: Region, Population, Share, …");
  });

  test("does not treat nav menus or card grids without text as tables", () => {
    html(`
      <nav><ul><li><a>Home</a><a>x</a></li><li><a>About</a><a>y</a></li><li><a>Blog</a><a>z</a></li></ul></nav>
      <div class="cards"><div><img><img></div><div><img><img></div><div><img><img></div></div>`);
    expect(findTables(document)).toEqual([]);
  });

  test("does not double-count rows inside a real table", () => {
    html(`<table><tbody><tr><td>a</td><td>1</td></tr><tr><td>b</td><td>2</td></tr><tr><td>c</td><td>3</td></tr></tbody></table>`);
    expect(findTables(document).length).toBe(1);
  });

  test("handles 10,000 rows without choking (review: freezes on big tables)", () => {
    const rows = Array.from({ length: 10_000 }, (_, i) => `<tr><td>${i}</td><td>name ${i}</td><td>${i * 3}</td><td>x</td><td>y</td></tr>`);
    html(`<table><tr><th>id</th><th>name</th><th>n</th><th>a</th><th>b</th></tr>${rows.join("")}</table>`);
    const t0 = performance.now();
    const [c] = findTables(document);
    const m = c.extract();
    const ms = performance.now() - t0;
    expect(m.length).toBe(10_001);
    expect(m[10_000]).toEqual(["9999", "name 9999", "29997", "x", "y"]);
    console.log(`10k-row detect+extract in happy-dom: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(15_000); // happy-dom is far slower than Chrome; this is a smoke bound
  });
});

test("aria-labelledby with several ids names the table from all of them", () => {
  document.body.innerHTML = `
    <h2 id="t">Population</h2><p id="s">by region</p>
    <table aria-labelledby="t s"><tr><th>Region</th><th>People</th></tr><tr><td>North</td><td>10</td></tr></table>`;
  expect(findTables(document)[0].label).toBe("Table 1: Population by region");
});
