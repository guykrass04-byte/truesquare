import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { iconSvg, renderPng } from "../scripts/icons";

const root = `${import.meta.dir}/..`;
const pngSize = (b: Uint8Array) => {
  const v = new DataView(b.buffer, b.byteOffset);
  return [v.getUint32(16), v.getUint32(20)];
};

test("committed icon PNGs match the drawing (run `bun run icons` after changing it)", () => {
  for (const size of [16, 32, 48, 128] as const) {
    const committed = readFileSync(`${root}/static/icons/icon-${size}.png`);
    expect(pngSize(committed)).toEqual([size, size]);
    expect(Buffer.from(renderPng(iconSvg(size))).equals(committed)).toBe(true);
  }
});

test("manifest points at every icon, and the files exist", () => {
  const manifest = JSON.parse(readFileSync(`${root}/static/manifest.json`, "utf8"));
  const paths = [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)] as string[];
  expect(Object.keys(manifest.icons)).toEqual(["16", "32", "48", "128"]);
  for (const p of paths) expect(existsSync(`${root}/static/${p}`)).toBe(true);
});

test("16 px icon is pixel-snapped: the square's edges are fully opaque white, no blur", () => {
  // Decode via resvg's own raw pixels: render again and read RGBA.
  const { Resvg } = require("@resvg/resvg-js");
  const px = new Resvg(iconSvg(16)).render().pixels as Uint8Array;
  const at = (x: number, y: number) => Array.from(px.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 4));
  expect(at(2, 2)).toEqual([255, 255, 255, 255]); // blade top-left pixel
  expect(at(4, 11)).toEqual([255, 255, 255, 255]); // blade bottom-right pixel
  expect(at(13, 13)).toEqual([255, 255, 255, 255]); // tongue end
  expect(at(5, 5)).toEqual([0x1d, 0x4e, 0xd8, 255]); // gap between blade and cells stays blue
});
