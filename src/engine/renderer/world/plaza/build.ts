// 霓虹天轨 as a block of flats across a rain-flooded square. The city comes
// from ../world and the one-window grid from ../strokes: every tower keeps its
// place, its order and its windows' addresses. The four message towers are
// walls with one kind of window in them, from the shops to the roof;
// ./shaders.ts lays the wall, ./district.ts builds what stands either side.
import type { City } from "../../../city/city";
import { strokeWorld, type Grid } from "../strokes/kit";
import type { Unit } from "../strokes/grid";
import { textPanes } from "../track";
import { stride, type Facade, type World } from "../world";
import { addDistrict } from "./district";
import { CONCRETE, CYAN, GOLD, LINE, METAL, partsTo, RIVER, SHOPS, TANK, MAST, TREE, type Part } from "./parts";
import { addSquare } from "./square";

/** Heights of the blueprint, as drawn here: y → LOW + SQUASH · y. */
export const SQUASH = .84, LOW = 11;
/** Share of a cell that the opening takes. The rest is wall. */
const OPEN = { x: .57, y: .63 };
/** Rows that the shops may take, and rows that stay whole below the writing. */
const GROUND_ROWS = 1, KEEP_BELOW = 1;
/** Level of the wet stone. */
export const FLOOR = -1;

/** Rows from the bottom of every tower that no page of the letter reaches. */
function free(city: City, units: readonly Unit[]): { ground: number; line: number } {
  const towers = city.buildings.filter((b) => b.isDisplay), floors = Math.min(...towers.map((b) => b.windowRows));
  let first = Infinity, last = -Infinity;
  for (const key of textPanes(city, units as Parameters<typeof textPanes>[1])) {
    const [id, row] = key.split(":") as [string, string];
    // The towers stand on one level and share their lowest rows.
    const depth = +row - (towers.find((b) => b.id === id)!.windowRows - floors);
    first = Math.min(first, depth); last = Math.max(last, depth);
  }
  if (!Number.isFinite(first)) return { ground: 0, line: floors };
  return { ground: Math.max(0, Math.min(GROUND_ROWS, floors - 1 - last - KEEP_BELOW)), line: first };
}

/** The same facade at this preview's heights, its openings cut to `OPEN`. */
export function lowered(f: Facade): Facade {
  const pitchY = SQUASH * f.pitchY, paneW = OPEN.x * f.pitchX, paneH = OPEN.y * pitchY;
  return {
    ...f, top: LOW + SQUASH * f.top, pitchY, paneW, paneH,
    ox: f.ox + (f.paneW - paneW) / 2, oy: SQUASH * (f.oy + f.paneH / 2) - paneH / 2,
  };
}

/** A blade or a split crown, as the blueprint has it: dark ribbed metal with
 *  one thin line of light along its edge. */
export function addCrown(part: Part, x: number, w: number, top: number, front: number, d: number, roof: { kind: string; rise: number; facing: number }, glow: number, tone = CYAN) {
  const rise = SQUASH * roof.rise, side = (u: number) => x + (roof.facing === 1 ? u - .5 : .5 - u) * w, z = front - d / 2;
  part(x, top, z, w + 2.4, 1.6, d + 2.4, CONCRETE, 1.2);
  if (roof.kind === "split") {
    for (const [a, b, h] of [[.06, .5, rise * .56], [.5, .95, rise]] as const) {
      const cx = (side(a) + side(b)) / 2, cw = Math.abs(side(b) - side(a));
      part(cx, top + 1.6, z, cw, h, d * .8, METAL, 1);
      part(cx, top + h + 1.2, front - d * .1 + .3, cw, .7, .4, LINE, glow, 0, 0, 0, tone);
    }
    return;
  }
  const near = side(.05), far = side(.95), cw = Math.abs(far - near), slope = rise * .56 / (far - near);
  part((near + far) / 2, top - rise * .3, z, cw, rise * 1.02, d * .8, METAL, 1, 0, 0, slope);
  part((near + far) / 2, top + rise * .72 - .5, front - d * .1 + .3, cw, .7, .4, LINE, glow, 0, 0, slope, tone);
}

/** Trees along the edge of a roof or a terrace, a lamp at the foot of each,
 *  and the lit coping they stand behind. */
export function addGarden(part: Part, x: number, w: number, top: number, front: number, seed: number, tall = 22, glow = .5) {
  part(x, top - .3, front + .5, w + 1.6, .8, .5, LINE, glow, 0, 0, 0, GOLD);
  const count = Math.max(2, Math.round(w / (tall * 1.05)));
  for (let i = 0; i < count; i++) {
    const r = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453, k = r - Math.floor(r);
    if (k < .16) continue;
    const h = tall * (.6 + .55 * k);
    part(x + ((i + .5) / count - .5 + (k - .5) * .05) * (w - tall * .6), top + .4, front - 3 - 5 * k, h * 1.3, h, .1, TREE, seed * 9 + i, +(k > .8), 0, .9);
  }
  // A hedge between them.
  part(x, top + .4, front - 1.6, w - 3, tall * .26, .1, TREE, seed + .5, 0, 1, .5);
}

export interface PlazaWorld extends World {
  /** From this height up, well above the writing, some rooms stay lit. */
  hush: number;
}

export function buildPlaza(city: City, units: readonly Unit[] = [], pane: string | null = null): PlazaWorld {
  const { ground, line } = free(city, units);
  const world = strokeWorld(city, units, pane, (_, g: Grid) => ({ ...g, rows: g.rows - ground })), from = world.instances;
  const own: number[] = [], rest: number[] = [], part = partsTo(rest);
  const facades = new Map<string, Facade>();
  let at = 0, hush = 1e6, rank = 0;
  for (const b of city.buildings) {
    while (from[at + 3] !== 1 && from[at + 3] !== 2) at += stride;
    const old = world.facades.get(b.id)!, f = lowered(old), box = from.slice(at, at + stride);
    facades.set(b.id, f);
    at += stride;
    if (!b.isDisplay) continue;
    box[1] = f.top / 2; box[5] = f.top;
    box[8] = box[8]! + f.ox - old.ox; box[9] = f.oy; box[11] = f.pitchY; box[12] = f.paneW; box[13] = f.paneH;
    own.push(...box);
    const w = b.width * world.scale, x = f.left + w / 2, grid = f.cols * f.pitchX, half = (f.pitchY - f.paneH) / 2;
    const foot = f.top - f.oy + half - f.rows * f.pitchY, wide = (w - grid) / 2;
    // Party walls either side of the grid, a plinth of shops, the roof.
    for (const s of [-1, 1]) if (wide > .3) part(x + s * (w - wide) / 2, foot, f.z + .5, wide, f.top - foot, 2.4, CONCRETE, 2, 0, 0, 0, rank);
    part(x, 0, f.z + 1.4, w + 1, foot - 1.4, 3.6, SHOPS, 6, rank * 3.7 + 1);
    part(x, foot - 1.6, f.z + 3.4, w + 1.4, 1.5, 9, CONCRETE, 1.1);
    addCrown(part, x, w, f.top, f.z, 52, b.neonRoof!, .3, GOLD);
    addGarden(part, x, w, f.top + 1.6, f.z, rank + 1);
    const roof = f.top + 1.6;
    part(x + (rank % 2 ? 30 : -34), roof, f.z - 40, 17, 19, .1, TANK, rank);
    part(x + (rank % 2 ? -52 : 50), roof, f.z - 34, 7, 40 + 9 * (rank % 3), .1, MAST, rank);
    rank++;
  }
  const towers = city.buildings.filter((b) => b.isDisplay), first = facades.get(towers[0]!.id)!;
  if (units.length) hush = first.top - first.oy - (line + towers[0]!.windowRows - Math.min(...towers.map((b) => b.windowRows)) - 3.5) * first.pitchY;
  addDistrict(rest, city, facades, world);
  addSquare(rest, world.cx, world.plane);
  part(world.cx, FLOOR - 2, 1000, 9000, 2, 2030, RIVER);
  const town = [];
  for (let i = 0; i < rest.length; i += stride) town.push(rest.slice(i, i + stride));
  // Nearest first: what the front hides is never shaded.
  town.sort((a, b) => b[2]! + b[6]! / 2 - a[2]! - a[6]! / 2);
  return {
    ...world, facades, textTop: Math.max(...towers.map((b) => facades.get(b.id)!.top)) + 28, hush,
    instances: new Float32Array([...own, ...town.flat()]), shoreStart: own.length / stride, focus: world.indices.get(pane ?? "") ?? -1,
  };
}
