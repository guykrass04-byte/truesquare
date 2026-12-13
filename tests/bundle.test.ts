// Tests the real built bundle, the exact file Chrome injects, not the TypeScript sources.
import { beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

let content = "";

beforeAll(() => {
  const build = Bun.spawnSync(["bun", "run", "build.ts"], { cwd: `${import.meta.dir}/..` });
  expect(build.exitCode).toBe(0);
  content = readFileSync(`${import.meta.dir}/../dist/content.js`, "utf8");
});

test("bundles are pure ASCII, so Chrome's UTF-8 check can never reject them", () => {
  for (const f of ["content.js", "background.js"]) {
    const js = readFileSync(`${import.meta.dir}/../dist/${f}`, "utf8");
    expect(js.match(/[^\x00-\x7f]/)).toBeNull();
  }
});

test("the built content script mounts the panel with intact text when injected", () => {
  document.body.innerHTML = `<table><tr><th>Name</th><th>Note</th></tr><tr><td>Ann</td><td>${"x".repeat(80)}</td></tr></table>`;
  new Function(content)(); // what chrome.scripting.executeScript({ files: ["content.js"] }) does
  const root = document.getElementById("truesquare-host")!.shadowRoot!;
  expect(root.querySelector(".trust")?.textContent).toBe("Free · No row limit · Nothing leaves this page");
  expect(root.querySelector(".pmeta")?.textContent).toBe("1 row + header · 2 columns");
  expect(root.querySelector(".brand svg")).not.toBeNull();
  expect(root.querySelector("table.pv td:last-child")?.textContent).toBe(`${"x".repeat(59)}…`);
  new Function(content)(); // clicking the icon again closes it
  expect(document.getElementById("truesquare-host")).toBeNull();
});
