// bun run icons → static/icons/icon-{16,32,48,128}.png + assets/icon.svg (master)
//
// The mark: a carpenter's square (the L-shaped tool that checks a corner is true) framing a
// 2x2 grid of table cells. The art lives in src/ui/mark.ts, shared with the panel header.
// Two hand-tuned drawings, because one SVG can't be crisp at both ends:
//   small: a 16-unit pixel grid, every edge on a whole pixel, for the 16/32 px toolbar icons
//   large: a 96-unit grid with ruler ticks, for 48 (chrome://extensions) and 128 (Web Store)
// The 128 icon keeps Chrome's recommended 16 px transparent margin around 96 px of artwork.
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { largeArt, smallArt } from "../src/ui/mark";

export { BLUE, largeArt, smallArt } from "../src/ui/mark";

const svg = (size: number, viewBox: string, body: string, crisp = false) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}"${crisp ? ' shape-rendering="crispEdges"' : ""}>${body}</svg>`;

export function iconSvg(size: 16 | 32 | 48 | 128): string {
  if (size <= 32) return svg(size, "0 0 16 16", smallArt(), true);
  if (size === 48) return svg(size, "0 0 96 96", largeArt());
  // 128: 96 px of art inside a 16 px transparent margin (Chrome Web Store guidance).
  return svg(size, "-16 -16 128 128", largeArt());
}

export function renderPng(svgText: string): Uint8Array {
  return new Resvg(svgText, { shapeRendering: 2, textRendering: 0 }).render().asPng();
}

if (import.meta.main) {
  mkdirSync("static/icons", { recursive: true });
  for (const size of [16, 32, 48, 128] as const) {
    const png = renderPng(iconSvg(size));
    writeFileSync(`static/icons/icon-${size}.png`, png);
    console.log(`static/icons/icon-${size}.png  ${png.length} bytes`);
  }
  mkdirSync("assets", { recursive: true });
  writeFileSync("assets/icon.svg", svg(512, "0 0 96 96", largeArt()));
  console.log("assets/icon.svg (master, for the store listing; not shipped in the extension)");
}
