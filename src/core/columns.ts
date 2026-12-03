// Column picker model: which columns to export, and in what order. Pure functions, no DOM.
import type { Matrix } from "./extract";

export interface ColumnPlan {
  /** Source column indices in export order (every column, included or not). */
  order: number[];
  /** include[sourceIndex] is false when the user dropped that column. */
  include: boolean[];
}

export const widthOf = (m: Matrix): number => m.reduce((w, r) => Math.max(w, r.length), 0);

export function defaultPlan(width: number): ColumnPlan {
  return { order: Array.from({ length: width }, (_, i) => i), include: Array(width).fill(true) };
}

export function isDefaultPlan(p: ColumnPlan): boolean {
  return p.include.every(Boolean) && p.order.every((src, i) => src === i);
}

/** Source indices that will be exported, in order. */
export function selectedColumns(p: ColumnPlan): number[] {
  return p.order.filter((i) => p.include[i]);
}

export function applyPlan(m: Matrix, p: ColumnPlan): Matrix {
  if (isDefaultPlan(p)) return m;
  const cols = selectedColumns(p);
  return m.map((row) => cols.map((i) => row[i] ?? ""));
}

export function toggleColumn(p: ColumnPlan, source: number, on: boolean): ColumnPlan {
  const include = p.include.slice();
  if (source >= 0 && source < include.length) include[source] = on;
  return { order: p.order, include };
}

/** Moves a source column `delta` places in the export order, clamped to the ends. */
export function moveColumn(p: ColumnPlan, source: number, delta: number): ColumnPlan {
  const from = p.order.indexOf(source);
  if (from < 0) return p;
  const to = Math.max(0, Math.min(p.order.length - 1, from + delta));
  if (to === from) return p;
  const order = p.order.slice();
  order.splice(from, 1);
  order.splice(to, 0, source);
  return { order, include: p.include };
}

/** A short name per column: its header text, or "Column N" when the header is blank. */
export function columnLabels(m: Matrix, max = 28): string[] {
  const head = m[0] ?? [];
  return Array.from({ length: widthOf(m) }, (_, i) => {
    const t = (head[i] ?? "").replace(/\s+/g, " ").trim();
    if (!t) return `Column ${i + 1}`;
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  });
}
