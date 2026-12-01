import type { IJsonModel } from 'flexlayout-react';
import type { WindowType } from './types';

/**
 * Geometry for the drawing board: windows sit at fixed pixel positions on a plain canvas. Moving
 * and resizing snap to an 8px grid, and edges are pulled into line with other windows (aligned, or
 * abutting with an 8px gap) and with the board's edge, so freehand layouts still come out tidy.
 * Pure functions only.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface BoardRect extends Box {
  /** Stacking order: higher is in front. */
  z: number;
}
export type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
/** An alignment line to draw while snapping: vertical (`x`) or horizontal (`y`) at `at`. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
}

export const GRID = 8;
export const GAP = 8;
/** How close (px) an edge must come to another edge to be pulled onto it. */
export const MAGNET = 8;
export const MIN_W = 220;
export const MIN_H = 140;

/** A sensible first size for each kind of window. */
export const DEFAULT_SIZE: Record<WindowType, { w: number; h: number }> = {
  monitor: { w: 440, h: 360 },
  quote: { w: 560, h: 320 },
  chart: { w: 680, h: 420 },
  orderbook: { w: 320, h: 440 },
  ticket: { w: 340, h: 460 },
  blotter: { w: 760, h: 280 },
  news: { w: 520, h: 380 },
  comparison: { w: 560, h: 340 },
  marketShare: { w: 460, h: 360 },
  scanner: { w: 620, h: 420 },
  messages: { w: 640, h: 440 },
  forum: { w: 520, h: 440 },
  otc: { w: 600, h: 440 },
  tape: { w: 300, h: 380 },
  flow: { w: 340, h: 320 },
  pnl: { w: 460, h: 260 },
  portfolio: { w: 620, h: 400 },
  search: { w: 400, h: 380 },
};

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

/** Where a left (or top) edge may land: the board edge, others' edges, and just past others with a gap. */
const startTargets = (others: Box[], axis: 'x' | 'y') => {
  const t = [0];
  for (const o of others) {
    const a = axis === 'x' ? o.x : o.y;
    const b = axis === 'x' ? o.x + o.w : o.y + o.h;
    t.push(a, b, b + GAP);
  }
  return t;
};
/** Where a right (or bottom) edge may land: others' edges, and just before others with a gap. */
const endTargets = (others: Box[], axis: 'x' | 'y') => {
  const t: number[] = [];
  for (const o of others) {
    const a = axis === 'x' ? o.x : o.y;
    const b = axis === 'x' ? o.x + o.w : o.y + o.h;
    t.push(a, b, a - GAP);
  }
  return t;
};
const nearest = (v: number, targets: number[], threshold: number): number | null => {
  let best: number | null = null;
  for (const t of targets) if (Math.abs(t - v) <= threshold && (best == null || Math.abs(t - v) < Math.abs(best - v))) best = t;
  return best;
};

export interface SnapOptions {
  /** Hold-to-place-freely: no grid, no magnets. */
  free?: boolean;
  threshold?: number;
}

/** Moves a window to (x, y), snapping one of its edges per axis onto a neighbour or the grid. */
export function snapMove(box: Box, others: Box[], opts: SnapOptions = {}): { box: Box; guides: Guide[] } {
  const th = opts.threshold ?? MAGNET;
  const guides: Guide[] = [];
  let { x, y } = box;
  if (!opts.free) {
    const axis = (pos: number, size: number, a: 'x' | 'y') => {
      const s = nearest(pos, startTargets(others, a), th);
      const e = nearest(pos + size, endTargets(others, a), th);
      const ds = s == null ? Infinity : Math.abs(s - pos);
      const de = e == null ? Infinity : Math.abs(e - (pos + size));
      if (ds === Infinity && de === Infinity) return roundTo(pos, GRID);
      if (ds <= de) {
        guides.push({ axis: a, at: s! });
        return s!;
      }
      guides.push({ axis: a, at: e! });
      return e! - size;
    };
    x = axis(x, box.w, 'x');
    y = axis(y, box.h, 'y');
  }
  return { box: { ...box, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) }, guides: guides.filter((g) => g.at >= 0) };
}

/** Resizes from an edge or corner by (dx, dy) from `start`, snapping the moving edges, keeping the minimum size. */
export function snapResize(start: Box, edge: Edge, dx: number, dy: number, others: Box[], opts: SnapOptions = {}): { box: Box; guides: Guide[] } {
  const th = opts.threshold ?? MAGNET;
  const guides: Guide[] = [];
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  const snap = (v: number, targets: number[], a: 'x' | 'y') => {
    if (opts.free) return v;
    const t = nearest(v, targets, th);
    if (t == null) return roundTo(v, GRID);
    guides.push({ axis: a, at: t });
    return t;
  };
  if (edge.includes('e')) right = Math.max(left + MIN_W, snap(right + dx, endTargets(others, 'x'), 'x'));
  if (edge.includes('w')) left = Math.max(0, Math.min(right - MIN_W, snap(left + dx, startTargets(others, 'x'), 'x')));
  if (edge.includes('s')) bottom = Math.max(top + MIN_H, snap(bottom + dy, endTargets(others, 'y'), 'y'));
  if (edge.includes('n')) top = Math.max(0, Math.min(bottom - MIN_H, snap(top + dy, startTargets(others, 'y'), 'y')));
  return { box: { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) }, guides };
}

export const overlaps = (a: Box, b: Box, margin = 0) => a.x < b.x + b.w + margin && b.x < a.x + a.w + margin && a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;

/**
 * The first free spot for a new window, reading left to right and top to bottom across the visible
 * area; when nothing is free, it cascades from the top-left so it is never hidden.
 */
export function placeNew(size: { w: number; h: number }, existing: Box[], area: { w: number; h: number }): { x: number; y: number } {
  const step = 16;
  const maxX = Math.max(GAP, area.w - size.w - GAP);
  const maxY = Math.max(GAP, area.h - size.h - GAP);
  for (let y = GAP; y <= maxY; y += step)
    for (let x = GAP; x <= maxX; x += step) {
      const b = { x, y, w: size.w, h: size.h };
      if (!existing.some((e) => overlaps(b, e, GAP - 1))) return { x, y };
    }
  const k = existing.length % 10;
  const { x, y } = clampMove({ x: GAP + 32 * k, y: GAP + 32 * k, w: size.w, h: size.h }, area);
  return { x, y };
}

type JsonNode = { type: string; id?: string; weight?: number; selected?: number; children?: JsonNode[] };

/**
 * Turns a tiled layout into board positions, as it would tile in a `size` area: rows alternate
 * horizontal / vertical from the root (as the dock lays them out); each stack's tabs share its
 * rectangle, the selected one in front and the rest cascaded so each stays reachable.
 */
export function dockToBoard(dock: IJsonModel, size: { w: number; h: number }): Record<string, BoardRect> {
  const out: Record<string, BoardRect> = {};
  let z = 1;
  const visit = (n: JsonNode, box: Box, horizontal: boolean) => {
    if (n.type === 'tabset') {
      const tabs = (n.children ?? []).filter((c) => c.type === 'tab' && c.id);
      const sel = Math.min(Math.max(0, n.selected ?? 0), Math.max(0, tabs.length - 1));
      const order = [...tabs.filter((_, i) => i !== sel), ...tabs.filter((_, i) => i === sel)];
      // Back to front, each 24px further in, so every header behind peeks out above the next.
      const shrink = (order.length - 1) * 24;
      order.forEach((t, i) => {
        const off = i * 24;
        out[t.id!] = { x: Math.round(box.x + off), y: Math.round(box.y + off), w: Math.max(MIN_W, Math.round(box.w - shrink)), h: Math.max(MIN_H, Math.round(box.h - shrink)), z: z++ };
      });
      return;
    }
    const kids = (n.children ?? []).filter((c) => c.type === 'row' || c.type === 'tabset');
    if (!kids.length) return;
    const total = kids.reduce((t, c) => t + (c.weight ?? 100), 0) || 1;
    const span = (horizontal ? box.w : box.h) - GAP * (kids.length - 1);
    let at = horizontal ? box.x : box.y;
    for (const c of kids) {
      const len = (span * (c.weight ?? 100)) / total;
      const child = horizontal ? { x: at, y: box.y, w: len, h: box.h } : { x: box.x, y: at, w: box.w, h: len };
      visit(c, child, !horizontal);
      at += len + GAP;
    }
  };
  visit(dock.layout as JsonNode, { x: GAP, y: GAP, w: size.w - 2 * GAP, h: size.h - 2 * GAP }, true);
  return out;
}

/** The next stacking value, putting a window in front of all others. */
export const frontZ = (rects: Record<string, BoardRect>) => Object.values(rects).reduce((m, r) => Math.max(m, r.z), 0) + 1;

export interface Area {
  w: number;
  h: number;
}
const clampTo = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Keeps a moved window wholly on the board: it stops at the edges instead of sliding off. */
export function clampMove(box: Box, area: Area): Box {
  return { ...box, x: clampTo(box.x, 0, area.w - box.w), y: clampTo(box.y, 0, area.h - box.h) };
}

/** Trims a resized window at the board's edges. */
export function clampResize(box: Box, area: Area): Box {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  return { x, y, w: Math.max(0, Math.min(box.x + box.w, area.w) - x), h: Math.max(0, Math.min(box.y + box.h, area.h) - y) };
}

/** A new window's size: its usual size, or smaller when the board is too small for it. */
export function fitSize(size: { w: number; h: number }, area: Area): { w: number; h: number } {
  return { w: Math.min(size.w, Math.max(MIN_W, area.w - 2 * GAP)), h: Math.min(size.h, Math.max(MIN_H, area.h - 2 * GAP)) };
}

/**
 * How a board shows on this screen. When its windows reach past the visible area (it was laid out on
 * a bigger screen, or the browser got smaller), the whole layout scales down evenly, positions and
 * sizes alike, so it fits with its shape intact. Nothing is stored: on a big enough screen the
 * layout is back exactly as it was. Edges that touched stay touching (both ends are scaled).
 */
export function fitToArea(rects: Record<string, BoardRect>, area: Area): { rects: Record<string, BoardRect>; scaled: boolean } {
  if (area.w <= 0 || area.h <= 0) return { rects, scaled: false };
  let right = 0;
  let bottom = 0;
  for (const r of Object.values(rects)) {
    right = Math.max(right, r.x + r.w);
    bottom = Math.max(bottom, r.y + r.h);
  }
  const sx = right > area.w ? (area.w - GAP) / right : 1;
  const sy = bottom > area.h ? (area.h - GAP) / bottom : 1;
  if (sx === 1 && sy === 1) return { rects, scaled: false };
  const out: Record<string, BoardRect> = {};
  for (const [id, r] of Object.entries(rects)) {
    const x = Math.round(r.x * sx);
    const y = Math.round(r.y * sy);
    out[id] = { x, y, w: Math.round((r.x + r.w) * sx) - x, h: Math.round((r.y + r.h) * sy) - y, z: r.z };
  }
  return { rects: out, scaled: true };
}
