import { beforeEach, expect, test } from "bun:test";
import { detectPaging } from "../src/core/paging";

beforeEach(() => {
  document.body.innerHTML = "";
});

const table = `<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>`;
const find = () => document.querySelector("table")!;

test("DataTables wrapper with info text", () => {
  document.body.innerHTML = `<div class="dataTables_wrapper">${table}<div class="dataTables_info">Showing 1 to 10 of 57 entries</div><div class="dataTables_paginate">Next</div></div>`;
  expect(detectPaging(find())).toEqual({ paged: true, info: "Showing 1 to 10 of 57 entries" });
});

test("generic pagination nav a few levels up", () => {
  document.body.innerHTML = `<section><div><div class="scroll">${table}</div></div><nav aria-label="Pagination"><a>1</a><a>2</a></nav></section>`;
  expect(detectPaging(find()).paged).toBe(true);
});

test("MUI-style range text, Page X of Y text", () => {
  document.body.innerHTML = `<div>${table}<div><p>1–25 of 1,204</p></div></div>`;
  expect(detectPaging(find())).toEqual({ paged: true, info: "1–25 of 1,204" });
  document.body.innerHTML = `<div>${table}<span>Page 2 of 9</span></div>`;
  expect(detectPaging(find())).toEqual({ paged: true, info: "Page 2 of 9" });
});

test("plain tables and unrelated text are not paged", () => {
  document.body.innerHTML = `<main><p>We had 3 of 5 meetings.</p>${table}<p>Source: census.</p></main>`;
  expect(detectPaging(find())).toEqual({ paged: false });
  document.body.innerHTML = table;
  expect(detectPaging(find())).toEqual({ paged: false });
});

test("the table's own text never counts (a cell saying 'Page 1 of 2')", () => {
  document.body.innerHTML = `<div><table><tr><th>note</th><th>x</th></tr><tr><td>Page 1 of 2</td><td>y</td></tr></table></div>`;
  expect(detectPaging(find())).toEqual({ paged: false });
});
