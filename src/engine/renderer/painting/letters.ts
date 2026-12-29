// Where the writing goes on the painted houses.
//
// The show's timeline lights the city's window cells. On a tower those cells
// are narrow and tall, and a letter made of them is too: up to 2.8 times as
// high as wide. The painter keeps every cell and its moment, but lays them
// on the wall in an upright, readable proportion.
import type { City } from "../../city/city";
import { alignedRowStarts } from "../../mapping/rows";
import { widestDisplayBuilding } from "../../mapping/scroll";
import type { PlaybackUnit } from "../../engine";
import type { Lens, Town } from "./town";

export interface Box { left: number; right: number; top: number; bottom: number }
/** One wall's grid: cell (row, col) is centred on x0 + col · px, y0 + row · py. */
export interface Grid { id: string; x0: number; y0: number; px: number; py: number; rows: number; cols: number }

export function letterGrids(city: City, lens: Lens, town: Town, units: readonly PlaybackUnit[]): { grids: Grid[]; box: Box | null } {
  const display = city.buildings.filter((b) => b.isDisplay && b.windows.length);
  /** the cells each wall uses during the whole show */
  const used = new Map<string, { c0: number; c1: number; r0: number; r1: number }>();
  const use = (id: string, r0: number, r1: number, c0: number, c1: number) => {
    const u = used.get(id);
    if (!u) used.set(id, { c0, c1, r0, r1 });
    else { u.c0 = Math.min(u.c0, c0); u.c1 = Math.max(u.c1, c1); u.r0 = Math.min(u.r0, r0); u.r1 = Math.max(u.r1, r1); }
  };
  for (const unit of units) {
    for (const p of unit.map.placements) use(p.buildingId, p.row, p.row, p.col, p.col);
    if (unit.strip?.horizontal) for (const [id, row] of alignedRowStarts(display, unit.strip.rows)) use(id, row, row + unit.strip.rows - 1, 0, display.find((b) => b.id === id)!.windowCols - 1);
    else if (unit.strip) { const wide = widestDisplayBuilding(city); if (wide) use(wide.id, 0, wide.windowRows - 1, 0, wide.windowCols - 1); }
  }
  const walls = display.map((b) => {
    const w = b.windows[0]!, px = (b.windowWidth + b.windowGapX) * lens.sx, py = (b.windowHeight + b.windowGapY) * lens.sy;
    return {
      b, px, py, x: lens.ox + b.x * lens.sx, w: b.width * lens.sx, top: lens.horizon - b.height * lens.sy, u: used.get(b.id),
      x0: lens.ox + (b.x + w.x + w.width / 2) * lens.sx - w.col * px, y0: lens.horizon - (b.height - w.y - w.height / 2) * lens.sy - w.row * py,
    };
  });
  // One size of writing for the whole letter, and one line it stands on.
  let kx = Infinity, room = Infinity, top = Infinity, bottom = -Infinity, wallTop = -Infinity;
  for (const { px, py, w, u, y0, top: t } of walls) if (u) {
    kx = Math.min(kx, w * 0.88 / ((u.c1 - u.c0 + 1) * px));
    top = Math.min(top, y0 + (u.r0 - 0.5) * py); bottom = Math.max(bottom, y0 + (u.r1 + 0.5) * py);
    wallTop = Math.max(wallTop, t);
  }
  if (!used.size) kx = 1;
  kx = Math.max(0.9, Math.min(kx, 2.2));
  let ky = 1;
  for (const { px, py, u } of walls) if (u) ky = Math.min(ky, 1.34 * px * kx / py);
  if (used.size) {
    const tall = lens.horizon - wallTop;
    room = tall * 0.74;
    if ((bottom - top) * ky > room) ky = room / (bottom - top);
    for (const { px, py, u } of walls) if (u) kx = Math.min(kx, py * ky / px);
  }
  // Clear of the eaves above and the street door below.
  const half = (bottom - top) / 2 * ky, middle = used.size ? Math.min(lens.horizon - 70 * town.u - half, Math.max(wallTop + 26 * town.u + half, (top + bottom) / 2)) : 0, from = (top + bottom) / 2;
  let box: Box | null = null;
  const grids = walls.map(({ b, px, py, x, w, u, x0, y0 }): Grid => {
    const g: Grid = { id: b.id, rows: b.windowRows, cols: b.windowCols, px: px * kx, py: py * ky, x0, y0: used.size ? middle + (y0 - from) * ky : y0 };
    const mid = u ? (u.c0 + u.c1) / 2 : (b.windowCols - 1) / 2;
    // Off centre stays off centre, as far as the wall allows.
    const slack = Math.max(0, (w * 0.94 - (u ? u.c1 - u.c0 + 1 : b.windowCols) * g.px) / 2), lean = Math.min(slack, Math.max(-slack, x0 + mid * px - (x + w / 2)));
    g.x0 = x + w / 2 + lean - mid * g.px;
    if (u) {
      const own = { left: g.x0 + (u.c0 - 0.5) * g.px, right: g.x0 + (u.c1 + 0.5) * g.px, top: g.y0 + (u.r0 - 0.5) * g.py, bottom: g.y0 + (u.r1 + 0.5) * g.py };
      box = box ? { left: Math.min(box.left, own.left), right: Math.max(box.right, own.right), top: Math.min(box.top, own.top), bottom: Math.max(box.bottom, own.bottom) } : own;
    }
    return g;
  });
  return { grids, box };
}
