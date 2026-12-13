// Brand mark and UI icons, as authored SVG. One source for the extension icons (scripts/icons.ts)
// and the panel, so the toolbar icon and the panel header can never drift apart.

export const BLUE = "#1d4ed8";
const CELL_OPACITY = 0.6;

/** 16-unit pixel grid, 2 px margins: blade 3 px wide, tongue 2 px tall, 2x2 cells of 3 px, 1 px gaps. */
export function smallArt(): string {
  return [
    `<rect width="16" height="16" rx="3" fill="${BLUE}" shape-rendering="geometricPrecision"/>`,
    `<path d="M2 2h3v10h9v2H2z" fill="#fff"/>`,
    `<g fill="#ffffff" fill-opacity="${CELL_OPACITY}">`,
    `<rect x="6" y="3" width="3" height="3"/><rect x="10" y="3" width="3" height="3"/>`,
    `<rect x="6" y="7" width="3" height="3"/><rect x="10" y="7" width="3" height="3"/>`,
    `</g>`,
  ].join("");
}

/**
 * 96-unit grid: the same mark, with ruler ticks cut into the inner edges of blade and tongue.
 * Every coordinate is even, so edges land on whole pixels at 48 px (x0.5) and 128 px (x1).
 */
export function largeArt(): string {
  const ticks: string[] = [];
  // Blade: inner (right) edge at x=34, long tick every second mark, like a real square's scale.
  for (let i = 0; i < 6; i++) {
    const len = i % 2 ? 4 : 8;
    ticks.push(`<rect x="${34 - len}" y="${20 + i * 8}" width="${len}" height="2"/>`);
  }
  // Tongue: inner (top) edge at y=66.
  for (let i = 0; i < 5; i++) {
    ticks.push(`<rect x="${40 + i * 8}" y="66" width="2" height="${i % 2 ? 4 : 8}"/>`);
  }
  return [
    `<rect width="96" height="96" rx="20" fill="${BLUE}"/>`,
    `<path d="M14 14h20v52h48v16H14z" fill="#fff"/>`,
    `<g fill="${BLUE}">${ticks.join("")}</g>`,
    `<g fill="#ffffff" fill-opacity="${CELL_OPACITY}">`,
    `<rect x="40" y="20" width="18" height="18" rx="2.5"/><rect x="62" y="20" width="18" height="18" rx="2.5"/>`,
    `<rect x="40" y="42" width="18" height="18" rx="2.5"/><rect x="62" y="42" width="18" height="18" rx="2.5"/>`,
    `</g>`,
  ].join("");
}

/** The mark for the panel header (pixel-snapped art, shown at 18 px). */
export const markSvg = `<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false" shape-rendering="crispEdges">${smallArt()}</svg>`;

// UI icons: one 16-unit grid, one 1.75 stroke, round caps, drawn in currentColor.
const stroke = (d: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;

export const ICONS = {
  close: stroke(`<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>`),
  up: stroke(`<path d="M4.5 9.75L8 6.25l3.5 3.5"/>`),
  down: stroke(`<path d="M4.5 6.25L8 9.75l3.5-3.5"/>`),
  check: stroke(`<path d="M3.75 8.5l2.75 2.75 5.75-6.5"/>`),
  collapse: stroke(`<path d="M4 8h8"/>`),
  expand: stroke(`<path d="M4 8h8M8 4v8"/>`),
  help: stroke(`<circle cx="8" cy="8" r="6.25"/><path d="M6.3 6.4a1.75 1.75 0 0 1 3.4.6c0 1.25-1.7 1.5-1.7 2.6"/><path d="M8 11.75v.01"/>`),
  alert: stroke(`<circle cx="8" cy="8" r="6.25"/><path d="M8 4.75v3.75M8 11.25v.01"/>`),
  grip: `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="6" cy="4" r="1.15"/><circle cx="10" cy="4" r="1.15"/><circle cx="6" cy="8" r="1.15"/><circle cx="10" cy="8" r="1.15"/><circle cx="6" cy="12" r="1.15"/><circle cx="10" cy="12" r="1.15"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;
