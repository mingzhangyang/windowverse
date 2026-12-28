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
import { BALCONY, CONCRETE, GOLD, LINE, METAL, partsTo, PAVILION, RIVER, SHOPS, TREE, type Part } from "./parts";
import { addSquare } from "./square";

/** Heights of the blueprint, as drawn here: y → LOW + SQUASH · y. */
export const SQUASH = .84, LOW = 11;
/** Share of a cell that the opening takes. The rest is wall. */
const OPEN = { x: .62, y: .74 };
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

/** One tree, `k` 0–1 its own number: size, blossom and place all follow it. */
const at = (i: number, seed: number) => { const r = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453; return r - Math.floor(r); };

/** A roof garden inside the blueprint's outline. Its blade or split crown is a
 *  thin canopy here, over a glass pavilion on the high side; tall trees stand
 *  on the low side, more behind, and every one has a lamp at its foot. */
export function addCrown(part: Part, x: number, w: number, top: number, front: number, d: number, roof: { kind: string; rise: number; facing: number }, seed: number, tone = GOLD, glow = 1) {
  const rise = SQUASH * roof.rise, split = roof.kind === "split", side = (u: number) => x + (roof.facing === 1 ? u - .5 : .5 - u) * w, turn = roof.facing === 1 ? 1 : -1;
  const deck = top + 1.6, z = front - d * .5, keep = (at: number, h: number) => Math.max(x - w / 2 + h * .52, Math.min(x + w / 2 - h * .52, at));
  part(x, top, z, w + 2.4, 1.6, d + 2.4, CONCRETE, 1.2);
  // The coping, lit along its edge.
  part(x, top - .2, front + 1.4, w + 2.6, 1, .5, LINE, .95 * glow, 0, 0, 0, GOLD);
  const from = split ? .5 : .4, cw = (.97 - from) * w, cx = side((from + .97) / 2), slope = split ? 0 : turn * rise * .34 / cw, mid = rise * (split ? .98 : .8);
  part(cx, deck - rise * .3, front - 17, cw * .82, mid + rise * .3 - 1, 14, PAVILION, glow, 0, 0, slope, seed);
  part(cx, deck + mid - 1, front - 16, cw, 1.7, 26, METAL, 2, 0, 0, slope);
  part(cx, deck + mid - .7, front - 2.8, cw, 1.1, .4, LINE, 1.05 * glow, 0, 0, slope, tone);
  for (const u of [-.46, 0, .46]) part(cx + u * cw, deck, front - 4.5, .8, mid + u * cw * slope - 1, .8, METAL, 1);
  // Tall trees on the low side, a back row that rises over the canopy.
  const free = from * w, tall = Math.min(rise * 1.25, free * .8), count = Math.max(2, Math.round(free / (tall * .62)));
  for (let i = 0; i < count; i++) {
    const k = at(i, seed), h = tall * (.78 + .34 * k);
    part(keep(side(from * (i + .5) / count), h), deck, front - 5 - 7 * k, h * 1.18, h, .1, TREE, seed * 9 + i, 0, 0, 1.5 * glow);
  }
  for (let i = 0; i < 4; i++) {
    const k = at(i + 9, seed), h = Math.min(rise * (1.02 + .3 * k), w * .42);
    part(keep(side(.14 + .25 * i + .05 * k), h), deck, front - 34, h * 1.2, h, .1, TREE, seed * 9 + i + 20, 0, 0, .55 * glow);
  }
  // One in blossom before the pavilion.
  const small = tall * .74;
  part(side(from + .03), deck, front - 3.4, small * 1.25, small, .1, TREE, seed * 7 + 3, 1, 0, 1.25 * glow);
  part(x, deck - .2, front - 1.6, w - 2, 5.6, .1, TREE, seed + .5, 0, 1, 1.3 * glow);
}

/** Smaller trees and a hedge on a terrace, behind the lit edge of the slab. */
export function addGarden(part: Part, x: number, w: number, top: number, front: number, seed: number, tall = 19, glow = 1) {
  part(x, top - .6, front + 1, w + 1.8, .9, .5, LINE, .8 * glow, 0, 0, 0, GOLD);
  const count = Math.max(2, Math.round(w / (tall * .95)));
  for (let i = 0; i < count; i++) {
    const k = at(i, seed), h = tall * (.7 + .5 * k);
    part(x + ((i + .5) / count - .5 + (k - .5) * .05) * (w - tall * .5), top, front - 3 - 5 * k, h * 1.2, h, .1, TREE, seed * 9 + i, +(k > .74), 0, 1.3 * glow);
  }
  part(x, top - .2, front - 1.2, w - 2, tall * .28, .1, TREE, seed + .5, 0, 1, 1.2 * glow);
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
    // Balconies round the front corners, party walls behind them, shops, the roof.
    for (const s of [-1, 1]) if (wide > .3) part(x + s * (w - wide) / 2, foot, f.z + .5, wide, f.top - foot, 2.4, CONCRETE, 2, 0, 0, 0, rank, f.pitchY);
    for (const s of [-1, 1]) part(x + s * (w / 2 - wide + (wide + 3) / 2), foot, f.z - 6, wide + 3, f.top - foot, 17, BALCONY, f.pitchY);
    part(x, 0, f.z + 1.4, w + 1, foot - 1.4, 3.6, SHOPS, 6, rank * 3.7 + 1);
    part(x, foot - 1.6, f.z + 3.4, w + 1.4, 1.5, 9, CONCRETE, 1.1);
    part(x, foot - 1.5, f.z + 8, w + 1.4, .7, .3, LINE, .7, 0, 0, 0, GOLD);
    addCrown(part, x, w, f.top, f.z, 52, b.neonRoof!, rank + 1);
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
