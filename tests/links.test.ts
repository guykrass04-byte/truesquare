import { describe, expect, test } from "bun:test";
import { cellHtml, hasLink, linkText, linkUrls, splitLinks } from "../src/core/links";

describe("links", () => {
  test("repeated calls never skip matches (no shared regex state)", () => {
    const v = "[India](https://x.dev/in)";
    for (let i = 0; i < 3; i++) {
      expect(hasLink(v)).toBe(true);
      expect(linkUrls(v)).toEqual(["https://x.dev/in"]);
      expect(cellHtml(v, true)).toBe('<a href="https://x.dev/in">India</a>');
    }
  });

  test("text and URLs, including escaped brackets and several links in one cell", () => {
    const v = "see [a \\[b\\]](https://x.dev/1) and [c](https://x.dev/2)";
    expect(linkText(v)).toBe("see a [b] and c");
    expect(linkUrls(v)).toEqual(["https://x.dev/1", "https://x.dev/2"]);
  });

  test("splitLinks adds a URL column right after each linked column", () => {
    expect(
      splitLinks([
        ["Country", "Pop", "Source"],
        ["[India](https://x.dev/in)", "1", "UN"],
        ["China", "2", "[NBS](https://x.dev/nbs)"],
      ]),
    ).toEqual([
      ["Country", "Country URL", "Pop", "Source", "Source URL"],
      ["India", "https://x.dev/in", "1", "UN", ""],
      ["China", "", "2", "NBS", "https://x.dev/nbs"],
    ]);
  });

  test("a blank header still gets a named URL column; no links means no new columns", () => {
    expect(splitLinks([["", "b"], ["[x](https://x.dev)", "y"]])[0]).toEqual(["", "Column 1 URL", "b"]);
    expect(splitLinks([["a"], ["plain"]])).toEqual([["a"], ["plain"]]);
  });

  test("HTML only links safe schemes and escapes everything", () => {
    expect(cellHtml("[x](javascript:alert(1))", true)).toBe("[x](javascript:alert(1))".replace(/&/g, "&amp;"));
    expect(cellHtml("[<b>](https://x.dev/?a=1&b=2)", true)).toBe('<a href="https://x.dev/?a=1&amp;b=2">&lt;b&gt;</a>');
    expect(cellHtml("[m](mailto:a@b.c)", true)).toBe('<a href="mailto:a@b.c">m</a>');
    expect(cellHtml("[x](https://x.dev)", false)).toBe("[x](https://x.dev)");
  });
});
