// bun run build → dist/ (load it in chrome://extensions with "Load unpacked").
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");

const result = await Bun.build({
  entrypoints: ["src/background.ts", "src/content.ts"],
  outdir: "dist",
  target: "browser",
  format: "iife",
  minify: false, // readable output: store reviewers and users can check exactly what runs
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

// Chrome refuses to inject a script it doesn't consider valid UTF-8, and its check also rejects
// noncharacters like U+FFFE that Bun writes out literally from "￾" escapes. Escaping every
// non-ASCII code unit as \uXXXX gives a pure-ASCII bundle that means exactly the same thing
// (inside strings, regexes, templates, identifiers and comments alike).
export function asciiOnly(js: string): string {
  let out = "";
  for (let i = 0; i < js.length; i++) {
    const code = js.charCodeAt(i);
    out += code < 0x80 ? js[i] : `\\u${code.toString(16).padStart(4, "0")}`;
  }
  return out;
}

for (const output of result.outputs) {
  if (!output.path.endsWith(".js")) continue;
  const ascii = asciiOnly(readFileSync(output.path, "utf8"));
  if (/[^\x00-\x7f]/.test(ascii)) {
    console.error(`${output.path} still has non-ASCII characters`);
    process.exit(1);
  }
  writeFileSync(output.path, ascii);
}

cpSync("static", "dist", { recursive: true });
console.log(`Built ${result.outputs.length} bundles + static files into dist/ (ASCII-only)`);
