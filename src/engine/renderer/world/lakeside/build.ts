// 月落长阶 as a stone town on a lake. The city comes from ../world and the
// one-window grid from ../strokes: every tower keeps its place, its order and
// its windows' addresses. The whole elevation is drawn a little lower, so that
// a mansard roof fits under the moon, and gets a ground floor, piers and
// upper storeys of stone. ./village.ts and ./terrace.ts build the rest.
import type { City } from "../../../city/city";
import { strokeWorld, type Grid } from "../strokes/kit";
import type { Unit } from "../strokes/grid";
import { textPanes } from "../track";
import { nearBankZ, stride, waterY, type Facade, type World } from "../world";
import { ARCADE, BALUSTRADE, CREST, DORMER, partsTo, RIVER, SALON, SLATE, STONE, type Part } from "./parts";
import { addTerrace } from "./terrace";
import { addVillage } from "./village";

/** Heights of the blueprint, as drawn here: y → LOW + SQUASH · y. */
const SQUASH = .84, LOW = 11;
/** How far a corner pier stands out over the authored lot on either side. */
const PIER_OUT = 3.4;
/** Between two towers, as the blueprint leaves it. */
const GAP = 9.7;
/** Rows of windows beside the writing that stay whole, and the height of a
 *  storey of French windows and of the frieze over them. */
const KEEP_ABOVE = 2, KEEP_BELOW = 1, GROUND_ROWS = 3, STOREY = 34, FRIEZE = 15;

interface Cut { above: number; ground: number }

/** Rows of the grid that give way to stone: above the writing for storeys of
 *  French windows, below it for the arcade. Every column stays. */
function cuts(city: City, units: readonly Unit[]): Map<string, Cut> {
  const towers = city.buildings.filter((b) => b.isDisplay), floors = Math.min(...towers.map((b) => b.windowRows));
  const rows = new Map<string, [number, number]>();
  for (const key of textPanes(city, units as Parameters<typeof textPanes>[1])) {
    const [id, row] = key.split(":") as [string, string], now = rows.get(id) ?? [Infinity, -Infinity];
    rows.set(id, [Math.min(now[0], +row), Math.max(now[1], +row)]);
  }
  // The towers stand on one level and share their lowest rows. The highest
  // line of writing, on whichever tower, is level across all of them too.
  const depth = (id: string, row: number) => row - (towers.find((b) => b.id === id)!.windowRows - floors);
  const lines = [...rows].map(([id, [a, z]]) => [depth(id, a), depth(id, z)] as const);
  const first = lines.length ? Math.min(...lines.map((l) => l[0])) : floors, last = lines.length ? Math.max(...lines.map((l) => l[1])) : floors - 1;
  const ground = units.length ? Math.max(0, Math.min(GROUND_ROWS, floors - 1 - last - KEEP_BELOW)) : 0;
  return new Map(towers.map((b) => [b.id, { above: units.length ? Math.max(0, first + b.windowRows - floors - KEEP_ABOVE) : 0, ground }]));
}

function lowered(f: Facade): Facade {
  return { ...f, top: LOW + SQUASH * f.top, oy: SQUASH * f.oy, pitchY: SQUASH * f.pitchY, paneH: SQUASH * f.paneH };
}

/** A tower's stone around its grid, from the quay to the chimneys. Returns
 *  the flue that smokes. `foot`: the height of the ground floor; `lip`: the
 *  top of the grid; `rank`: 0 for the tallest. */
function addTower(part: Part, x: number, w: number, front: number, top: number, foot: number, lip: number, grid: number, rank: number): number[] {
  const wide = w + 2 * PIER_OUT, pier = (wide - grid) / 2 - .4, z = front - 30;
  for (const s of [-1, 1]) {
    part(x + s * (wide - pier) / 2, foot, front + .2, pier, top - foot - 2, 3.4, STONE, 2);
    part(x + s * (wide / 2 - .8), 0, z - 8, 1.6, top - 2, 60, STONE, .55);
  }
  // Ground floor under a moulded belt; an iron rail guards the row above it.
  if (foot > 24) {
    part(x, 0, front + .4, wide + 1.2, foot, 4, ARCADE, 3, rank * 3.7 + 1);
    part(x, foot - .4, front + .9, wide + 3, 2, 5.6, STONE, 1.25);
    part(x, foot + 1.6, front + 2.4, grid + 1, 4.2, .1, BALUSTRADE, 1);
  } else part(x, 0, front + .6, wide + 2, 4, 4, STONE, .8);

  // Storeys of French windows over the grid, then frieze and cornice.
  const room = top - lip, frieze = Math.min(FRIEZE, Math.max(2.4, room - 1));
  const storeys = Math.floor((room - frieze) / (STOREY * .55)) && Math.max(1, Math.round((room - frieze) / STOREY));
  if (storeys > 0) {
    part(x, lip, front - .4, grid + .8, room - frieze, 2.6, SALON, storeys, 3, rank * 5.3 + 2);
    part(x, lip - .9, front + .2, grid + .8, 1.8, 3.6, STONE, 1.1);
  } else if (room > frieze + .5) part(x, lip, front - .4, grid + .8, room - frieze, 2.4, STONE, .8);
  part(x, top - frieze, front, wide + .6, frieze - 1.4, 4, STONE, frieze > 8 ? 3 : 1);
  part(x, top - 2.6, z, wide + 4.4, 1.6, 68, STONE, 1.1);
  part(x, top - 1, z, wide + 7.4, 1.8, 71, STONE, 1.45);

  // Mansard: a steep lower slope, a flatter one behind it, a leaded ridge.
  const rise = [48, 48, 42, 37][rank] ?? 40, low = rise * .47, eaves = top + .8, base = wide + 4;
  part(x, eaves, z, base, low, 66, SLATE, 1, .15, .2);
  part(x, eaves + low - .3, z, base * .85 + 1.6, 1.3, 55, STONE, 1.3);
  part(x, eaves + low + .8, z, base * .84, rise - low, 53, SLATE, 1.2, .5, .8);
  const ridge = base * .84 * .5;
  part(x, eaves + rise + .4, z, ridge + 2, 1.5, 12, STONE, 1.5);
  part(x, eaves + rise + 1.9, z + 4, ridge, 6.6, .1, CREST);
  const face = (y: number) => z + 33 - 6.6 * (y / low);
  part(x, eaves - 7, face(0) + 2.6, 38, rise * .93, .1, DORMER, 1, rank * 2.1 + .4);
  for (const s of [-1, 1]) part(x + s * wide * .335, eaves - .6, face(0) + 1.2, 18, rise * .6, .1, DORMER, 0, rank * 2.1 + s);

  // Two stacks on the party walls, the taller one in use.
  let flue: number[] = [];
  for (const s of [-1, 1]) {
    const cw = 11, cx = x + s * (wide / 2 - 9.5), cz = z + 4, head = eaves + rise + (s < 0 ? 13 : 5);
    part(cx, top, cz, cw, head - top, 9, STONE, 4);
    part(cx, head - 5.5, cz, cw + 1.8, 1.3, 10.6, STONE, 1.2);
    part(cx, head, cz, cw + 3, 1.9, 12, STONE, 1.35);
    for (const j of [-1, 0, 1]) part(cx + j * 3.1, head + 1.9, cz, 2, 3.4, 2, STONE, .6);
    if (s < 0) flue = [cx, head + 5.4, cz];
  }
  return flue;
}

export interface LakesideWorld extends World {
  /** First address and number of the blueprint's windows left of the towers.
   *  Those houses are not built, their lights go to the town's. */
  homes: Float32Array;
  /** Chimney smoke is drawn with the sky, behind the roofs: x, y, z of each flue. */
  flues: Float32Array;
}

export function buildLakeside(city: City, units: readonly Unit[] = [], pane: string | null = null): LakesideWorld {
  const cut = cuts(city, units);
  const trim = (id: string, g: Grid): Grid => {
    const { above, ground } = cut.get(id)!;
    return { ...g, row: above, rows: g.rows - above - ground };
  };
  const world = strokeWorld(city, units, pane, trim), from = world.instances;
  const own: number[] = [], rest: number[] = [], part = partsTo(rest), flues: number[] = [];
  const facades = new Map<string, Facade>();
  const towers = city.buildings.filter((b) => b.isDisplay);
  let at = 0;
  towers.forEach((b, rank) => {
    while (from[at + 3] !== 1) at += stride;
    const f = lowered(world.facades.get(b.id)!), { above } = cut.get(b.id)!, box = from.slice(at, at + stride);
    facades.set(b.id, f);
    // The same box, squashed: height, first row, vertical pitch, pane height.
    box[1] = f.top / 2; box[5] = f.top;
    box[9] = f.oy + above * f.pitchY; box[11] = f.pitchY; box[13] = f.paneH;
    own.push(...box);
    const w = b.width * world.scale, x = f.left + w / 2, half = (f.pitchY - f.paneH) / 2;
    const lip = f.top - box[9]! + half, foot = lip - f.rows * f.pitchY;
    const grid = (f.cols - 1) * f.pitchX + f.paneW + 2;
    flues.push(...addTower(part, x, w, f.z, f.top, foot, lip, grid, rank));
    at += stride;
  });

  const first = towers[0]!, last = towers[towers.length - 1]!, edge = facades.get(last.id)!;
  addVillage(rest, {
    cx: world.cx, plane: world.plane, from: facades.get(first.id)!.left - PIER_OUT, to: edge.left + last.width * world.scale + PIER_OUT,
    top: facades.get(first.id)!.top, gaps: towers.slice(1).map((b) => facades.get(b.id)!.left - GAP / 2),
  });
  addTerrace(rest, world.cx);
  part(world.cx, waterY - 2, nearBankZ / 2, 9000, 2, nearBankZ, RIVER);
  const town = [];
  for (let i = 0; i < rest.length; i += stride) town.push(rest.slice(i, i + stride));
  // Nearest first: what the front hides is never shaded.
  town.sort((a, b) => b[2]! + b[6]! / 2 - a[2]! - a[6]! / 2);
  const roofs = Math.max(...towers.map((b) => facades.get(b.id)!.top)) + 60;
  return {
    ...world, facades, textTop: roofs, instances: new Float32Array([...own, ...town.flat()]), shoreStart: own.length / stride,
    focus: world.indices.get(pane ?? "") ?? -1, flues: new Float32Array(flues), homes: new Float32Array([0, world.indices.get(`${first.id}:${cut.get(first.id)!.above}:0`) ?? 1]),
  };
}
