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
import { BALCONY, CONCRETE, GOLD, LINE, MAST, METAL, partsTo, PAVILION, RIVER, SHOPS, TREE, type Part } from "./parts";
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

/** The top of a wall that one can stand on: middle, width, height, the plane of
 *  its front and how far it reaches back. */
export interface Deck { x: number; w: number; top: number; front: number; d: number }

/** The wall runs on above the last floor and closes the roof on three sides.
 *  What grows up there stands behind it, and hangs over it here and there. */
function addParapet(part: Part, { x, w, top, front, d }: Deck, seed: number, glow: number, high = 3.4) {
  part(x, top, front - .9, w, high, 1.8, CONCRETE, .95);
  for (const s of [-1, 1]) part(x + s * (w / 2 - .9), top, front - .9 - d / 2, 1.8, high, d - 1.8, CONCRETE, .9);
  part(x, top - .3, front + .25, w + .3, .55, .5, LINE, .5 * glow, 0, 0, 0, GOLD);
  part(x, top + .2, front - 2.6, w - 5, 5.8, .1, TREE, seed + .5, 0, 1, 1.4 * glow);
  for (let i = 0; i < Math.max(1, Math.round(w / 46)); i++) {
    const k = at(i + 30, seed), long = Math.min(w * .5, 13 + 13 * k);
    part(x + ((i + .25 + .5 * at(i + 40, seed)) / Math.max(1, Math.round(w / 46)) - .5) * (w - long), top - 3.6, front + .55, long, high + 4, .1, TREE, seed * 3 + i, 0, 2, 1.1 * glow);
  }
}

/** The roof of a tower: a penthouse of the same glass and bronze under a thin
 *  canopy on the high side of the blueprint's crown, trees on the low side and
 *  behind it. `split` crowns are flat, on the tall towers two floors and a
 *  lift house; a blade keeps its slope. */
export function addCrown(part: Part, deck: Deck, roof: { kind: string; rise: number; facing: number }, seed: number, tone = GOLD, glow = 1) {
  const { x, w, top, front } = deck, big = w > 100, split = roof.kind === "split", sgn = roof.facing === 1 ? 1 : -1, y = top + .3;
  addParapet(part, deck, seed, glow);
  const m = big ? 7 : 4, cw = w * (big ? .5 : .6), cx = x + sgn * (w / 2 - m - cw / 2), z = front - (big ? 10 : 7), deep = deck.d - (big ? 22 : 16);
  const tall = split && !big, floor = tall ? 9.9 : 60, high = tall ? 19.8 : big ? 14 : 12.5, slope = split ? 0 : sgn * (big ? 7 : 4) / cw, sunk = Math.abs(slope) * cw / 2 + .5;
  part(cx, y - sunk, z - deep / 2, cw, high + sunk, deep, PAVILION, glow, 0, 0, slope, seed, sunk, floor, big ? 9.2 : 6.9);
  part(cx, y + high - .2, z - deep / 2 + .6, cw + 5, 1.2, deep + 5, METAL, 2, 0, 0, slope);
  part(cx, y + high + .1, z + 3.3, cw + 5, .6, .3, LINE, .75 * glow, 0, 0, slope, tone);
  if (tall) {
    part(cx + sgn * cw * .16, y + high + 1, z - deep / 2 - 2, cw * .4, 9.5, deep * .5, METAL, 1);
    part(cx + sgn * cw * .16, y + high + 10.5, z - deep / 2 - 2, 5, 11, .1, MAST, seed);
  }
  // Trees keep their crowns over the roof they stand on.
  const free = w - cw - m, tree = big ? 20 : Math.min(17, free * .88), keep = (to: number, h: number) => Math.max(x - w / 2 + h * .62, Math.min(x + w / 2 - h * .62, to));
  const plant = (u: number, back: number, h: number, id: number, lamp: number, blossom = 0) =>
    part(keep(x - sgn * (w / 2 - u * free), h), y, front - back, h * 1.18, h, .1, TREE, seed * 9 + id, blossom, 0, lamp * glow);
  const count = Math.max(2, Math.round(free / (tree * .72)));
  for (let i = 0; i < count; i++) {
    const k = at(i, seed), last = i === count - 1;
    plant((i + .5) / count, 5 + 6 * k, tree * (last ? .74 : .86 + .3 * k), i, 1.5, +last);
  }
  for (let i = 0; i < (big ? 3 : 1); i++) plant((i + .8) / (big ? 3 : 1.4), 20 + 5 * i, tree * (1.02 + .2 * at(i + 9, seed)), i + 20, .7);
  // The grove goes on behind the low end of the canopy. Nothing rises from the
  // middle of it: that would seem to stand on the canopy.
  if (big) for (const u of [0, .26]) {
    const h = (high + 16) * (.94 + .12 * at(u * 50, seed));
    part(keep(cx + sgn * (u - .5) * cw, h), y, z - deep - 3, h * 1.18, h, .1, TREE, seed * 9 + 30 + u * 10, 0, 0, .7 * glow);
  }
}

/** Where a tower steps back, the floor below it becomes a garden: a strip in
 *  front, and one beside the wall where that is narrower too. */
export function addTerrace(part: Part, deck: Deck, wall: { x: number; w: number; front: number }, seed: number, glow = 1) {
  const { x, w, top, front } = deck, y = top + .3, step = front - wall.front;
  addParapet(part, deck, seed, glow);
  const count = Math.max(2, Math.round(w / 15));
  for (let i = 0; i < count; i++) {
    const k = at(i, seed), h = 12.5 + 5.5 * k;
    if (at(i + 60, seed) < .8) part(x + ((i + .5) / count - .5 + (k - .5) * .04) * (w - h * 1.3), y, front - 3.4 - (step - 4) * .6 * k, h * 1.18, h, .1, TREE, seed * 9 + i, +(k > .74), 0, 1.7 * glow);
  }
  for (const s of [-1, 1]) {
    const side = s * (x + s * w / 2 - wall.x) - wall.w / 2;
    if (side < 8) continue;
    for (let i = 0; i < 2; i++) {
      const h = Math.min(side * .95, 13) * (1 + .15 * at(i + 70, seed));
      part(wall.x + s * (wall.w / 2 + side / 2), y, wall.front - 6 - 15 * i, h * 1.18, h, .1, TREE, seed * 9 + 50 + i, 0, 0, 1.25 * glow);
    }
  }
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
    // Each balcony is a box of its own, from under its slab to its handrail, and
    // a second one for the plants: an edge cut out by the shader would flicker.
    for (const s of [-1, 1]) for (let floor = 0; floor < f.rows; floor++) {
      const edge = x + s * (w / 2 - wide + (wide + 3) / 2), y = foot + floor * f.pitchY;
      part(edge, y - .7, f.z - 6, wide + 3, 4.8, 17, BALCONY, 0, floor);
      part(edge, y + 4.1, f.z - 6, wide + 3, 2.5, 17, BALCONY, 1, floor);
    }
    part(x, 0, f.z + 1.4, w + 1, foot - 1.4, 3.6, SHOPS, 6, rank * 3.7 + 1);
    part(x, foot - 1.6, f.z + 3.4, w + 1.4, 1.5, 9, CONCRETE, 1.1);
    part(x, foot - 1.5, f.z + 8, w + 1.4, .7, .3, LINE, .7, 0, 0, 0, GOLD);
    addCrown(part, { x, w, top: f.top, front: f.z, d: 52 }, b.neonRoof!, rank + 1);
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
