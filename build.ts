// bun run build → dist/ (load it in chrome://extensions with "Load unpacked").
import { rmSync, mkdirSync, cpSync } from "node:fs";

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
cpSync("static", "dist", { recursive: true });
console.log(`Built ${result.outputs.length} bundles + static files into dist/`);
