import { describe, expect, it } from 'vitest';
import { clampMove, clampResize, dockToBoard, fitSize, fitToArea, frontZ, GAP, MIN_H, MIN_W, overlaps, placeNew, snapMove, snapResize, type Box, type BoardRect } from './boardGeometry';
import { makeWindow, model, split, stack } from './layoutModel';

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });

describe('drawing board geometry', () => {
  it('moves onto the 8px grid when nothing is near, and never off the board', () => {
    expect(snapMove(box(101, 59, 300, 200), []).box).toMatchObject({ x: 104, y: 56 });
    expect(snapMove(box(-40, -3, 300, 200), []).box).toMatchObject({ x: 0, y: 0 });
    expect(snapMove(box(101, 59, 300, 200), [], { free: true }).box).toMatchObject({ x: 101, y: 59 });
  });

  it('pulls edges into line with a neighbour: aligned, or abutting with a gap', () => {
    const other = box(400, 100, 300, 200);
    // Left edge 5px right of the neighbour's right edge + gap → abuts it.
    const a = snapMove(box(400 + 300 + GAP + 5, 103, 200, 150), [other]);
    expect(a.box.x).toBe(708);
    expect(a.box.y).toBe(100); // tops aligned
    expect(a.guides).toEqual(expect.arrayContaining([{ axis: 'x', at: 708 }, { axis: 'y', at: 100 }]));
    // Right edge 4px short of the neighbour's left edge − gap → abuts on the other side.
    expect(snapMove(box(400 - GAP - 200 - 4, 300, 200, 150), [other]).box.x).toBe(192);
  });

  it('resizes from any edge or corner, snapping and keeping the minimum size', () => {
    const start = box(100, 100, 400, 300);
    // The moving edges land on grid lines (537 → 536, 421 → 424).
    expect(snapResize(start, 'se', 37, 21, []).box).toEqual({ x: 100, y: 100, w: 436, h: 324 });
    expect(snapResize(start, 'nw', 30, 30, []).box).toEqual({ x: 128, y: 128, w: 372, h: 272 });
    const tiny = snapResize(start, 'e', -1000, 0, []).box;
    expect(tiny.w).toBe(MIN_W);
    const short = snapResize(start, 'n', 0, 1000, []).box;
    expect(short.h).toBe(MIN_H);
    expect(short.y + short.h).toBe(400); // the bottom edge stays put
    expect(snapResize(start, 'w', -500, 0, []).box.x).toBe(0);
    // The right edge is pulled onto a neighbour's left edge minus the gap.
    expect(snapResize(start, 'e', 93, 0, [box(600, 0, 100, 100)]).box.w).toBe(600 - GAP - 100);
  });

  it('places a new window in the first free spot, else cascades', () => {
    const area = { w: 1200, h: 700 };
    const first = placeNew({ w: 400, h: 300 }, [], area);
    expect(first).toEqual({ x: GAP, y: GAP });
    const taken = [box(GAP, GAP, 400, 300)];
    const second = placeNew({ w: 400, h: 300 }, taken, area);
    expect(overlaps({ ...second, w: 400, h: 300 }, taken[0])).toBe(false);
    expect(second.y).toBe(GAP); // beside it, same row
    const full = [box(0, 0, 1200, 700)];
    expect(placeNew({ w: 400, h: 300 }, full, area)).toEqual({ x: GAP + 32, y: GAP + 32 });
  });

  it('turns a tiled layout into board positions that keep its arrangement', () => {
    const a = makeWindow('monitor');
    const b = makeWindow('chart');
    const c = makeWindow('news');
    const d = makeWindow('quote');
    const dock = model(split(100, stack(25, a), split(75, stack(60, b), stack(40, c, d))));
    const r = dockToBoard(dock, { w: 1216, h: 816 });
    // Monitor: the left quarter, full height.
    expect(r[a.id]).toMatchObject({ x: GAP, y: GAP, h: 800 });
    expect(r[a.id].w).toBeCloseTo((1200 - GAP) * 0.25, 0);
    // Chart sits right of the monitor, on top; the stack below it.
    expect(r[b.id].x).toBeGreaterThan(r[a.id].x + r[a.id].w);
    expect(r[c.id].y).toBeGreaterThan(r[b.id].y + r[b.id].h);
    // In a stack, the selected tab (the first) is in front, the other peeks out behind it.
    expect(r[c.id].z).toBeGreaterThan(r[d.id].z);
    expect(r[d.id].y).toBeLessThan(r[c.id].y);
    expect(frontZ(r)).toBe(Math.max(...Object.values(r).map((x) => x.z)) + 1);
  });

  it('keeps windows on the board: moves stop at the edges, resizes are trimmed, new windows fit', () => {
    const area = { w: 1000, h: 600 };
    expect(clampMove(box(900, 500, 300, 200), area)).toEqual(box(700, 400, 300, 200));
    expect(clampMove(box(-20, -5, 300, 200), area)).toEqual(box(0, 0, 300, 200));
    expect(clampMove(box(120, 80, 300, 200), area)).toEqual(box(120, 80, 300, 200));
    expect(clampResize(box(800, 300, 400, 500), area)).toEqual(box(800, 300, 200, 300));
    expect(fitSize({ w: 680, h: 420 }, area)).toEqual({ w: 680, h: 420 });
    expect(fitSize({ w: 680, h: 420 }, { w: 500, h: 300 })).toEqual({ w: 500 - 2 * GAP, h: 300 - 2 * GAP });
    // Nowhere free: the cascade still lands on screen.
    const full = [box(0, 0, 1000, 600)];
    const p = placeNew({ w: 680, h: 420 }, Array(9).fill(full[0]), area);
    expect(p.x + 680).toBeLessThanOrEqual(1000);
    expect(p.y + 420).toBeLessThanOrEqual(600);
  });

  it('shows a layout from a bigger screen scaled to fit, keeping its shape; leaves one that fits alone', () => {
    const r = (x: number, y: number, w: number, h: number, z = 1): BoardRect => ({ x, y, w, h, z });
    const big = { a: r(8, 8, 1192, 500, 1), b: r(1208, 8, 700, 500, 2), c: r(8, 516, 1900, 500, 3) };
    expect(fitToArea(big, { w: 2000, h: 1100 })).toEqual({ rects: big, scaled: false });
    expect(fitToArea(big, { w: 0, h: 0 }).scaled).toBe(false);
    const { rects, scaled } = fitToArea(big, { w: 1200, h: 700 });
    expect(scaled).toBe(true);
    for (const k of Object.keys(big) as (keyof typeof big)[]) {
      expect(rects[k].x + rects[k].w).toBeLessThanOrEqual(1200);
      expect(rects[k].y + rects[k].h).toBeLessThanOrEqual(700);
      expect(rects[k].z).toBe(big[k].z);
    }
    // Same proportions, and windows that lined up still line up.
    expect(rects.a.x + rects.a.w + Math.round(8 * (1192 / 1908))).toBeGreaterThanOrEqual(rects.b.x - 1);
    expect(rects.c.x + rects.c.w).toBe(rects.b.x + rects.b.w);
    expect(rects.a.y).toBe(rects.b.y);
    expect(rects.a.h).toBe(rects.b.h);
  });
});
