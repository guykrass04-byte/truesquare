import { describe, expect, test } from "bun:test";
import {
  applyPlan,
  columnLabels,
  defaultPlan,
  isDefaultPlan,
  moveColumn,
  selectedColumns,
  toggleColumn,
  widthOf,
} from "../src/core/columns";

const m = [
  ["Name", "Age", "City"],
  ["Ann", "31", "Pune"],
  ["Bo", "27"], // ragged
];

describe("column plan", () => {
  test("default plan returns the matrix untouched", () => {
    const p = defaultPlan(3);
    expect(isDefaultPlan(p)).toBe(true);
    expect(applyPlan(m, p)).toBe(m);
  });

  test("dropping a column", () => {
    const p = toggleColumn(defaultPlan(3), 1, false);
    expect(isDefaultPlan(p)).toBe(false);
    expect(applyPlan(m, p)).toEqual([["Name", "City"], ["Ann", "Pune"], ["Bo", ""]]);
  });

  test("reordering moves one column and keeps the rest in place", () => {
    const p = moveColumn(defaultPlan(3), 2, -2);
    expect(p.order).toEqual([2, 0, 1]);
    expect(applyPlan(m, p)[0]).toEqual(["City", "Name", "Age"]);
  });

  test("moves clamp at both ends and return the same plan when nothing changes", () => {
    const p = defaultPlan(3);
    expect(moveColumn(p, 0, -1)).toBe(p);
    expect(moveColumn(p, 2, 5)).toBe(p);
    expect(moveColumn(p, 0, 99).order).toEqual([1, 2, 0]);
    expect(moveColumn(p, 7, 1)).toBe(p); // unknown column
  });

  test("toggle and move compose; dropped columns keep their place in the order", () => {
    let p = toggleColumn(defaultPlan(3), 0, false);
    p = moveColumn(p, 2, -1);
    expect(p.order).toEqual([0, 2, 1]);
    expect(selectedColumns(p)).toEqual([2, 1]);
    p = toggleColumn(p, 0, true);
    expect(applyPlan(m, p)[1]).toEqual(["Ann", "Pune", "31"]);
  });

  test("plans are never mutated in place", () => {
    const p = defaultPlan(3);
    toggleColumn(p, 0, false);
    moveColumn(p, 0, 1);
    expect(isDefaultPlan(p)).toBe(true);
  });

  test("all columns dropped gives empty rows", () => {
    let p = defaultPlan(2);
    p = toggleColumn(toggleColumn(p, 0, false), 1, false);
    expect(selectedColumns(p)).toEqual([]);
    expect(applyPlan([["a", "b"]], p)).toEqual([[]]);
  });
});

describe("columnLabels", () => {
  test("header text, blank headers named by position, long ones shortened", () => {
    expect(columnLabels([["Name", "  ", "A really quite long column header text"], ["x", "y", "z"]])).toEqual([
      "Name",
      "Column 2",
      "A really quite long column …",
    ]);
  });
  test("covers ragged rows wider than the header", () => {
    expect(columnLabels([["a"], ["1", "2"]])).toEqual(["a", "Column 2"]);
  });
  test("widthOf", () => {
    expect(widthOf([])).toBe(0);
    expect(widthOf(m)).toBe(3);
  });
});
