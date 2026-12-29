// 静夜留白 as four houses of cast concrete in a dark lake. The city comes from
// ../world and the one-window grid from ../strokes: every tower keeps its
// place, its order and its windows' addresses. Around them stand the
// blueprint's few volumes and nothing else: the shaft, which has one window
// now, a landing on the left, a wall with a tree on the right. Everything
// above the water is built twice, the second time upside down in it.
import type { City } from "../../../city/city";
import { textPanes } from "../track";
import { strokeWorld, type Grid } from "../strokes/kit";
import type { Unit } from "../strokes/grid";
import { stride, waterY, type Facade, type World } from "../world";
import { BOAT, CONCRETE, partsTo, RIVER, SHAFT, TWIN } from "./parts";
import { addTree } from "./tree";

/** Heights of the blueprint, as drawn here: y → LOW + SQUASH · y. */
const SQUASH = .84, LOW = 11;
/** Share of a cell that the opening takes. The rest is wall. */
const OPEN = { x: .56, y: .62 };
/** Rows that stay plain wall at the foot, if no page writes there, and rows of windows kept below the writing. */
const GROUND_ROWS = 2, KEEP_BELOW = 1;

/** Rows at the foot of the towers that no page of the letter needs. */
function spare(city: City, units: readonly Unit[]): number {
  const towers = city.buildings.filter((b) => b.isDisplay);
  let rows = GROUND_ROWS;
  for (const key of textPanes(city, units as Parameters<typeof textPanes>[1])) {
    const [id, row] = key.split(":") as [string, string];
    rows = Math.min(rows, towers.find((b) => b.id === id)!.windowRows - 1 - +row - KEEP_BELOW);
  }
  return units.length ? Math.max(0, rows) : 0;
}

/** The same facade at this preview's heights, its openings cut to `OPEN`. */
function lowered(f: Facade): Facade {
  const pitchY = SQUASH * f.pitchY, paneW = OPEN.x * f.pitchX, paneH = OPEN.y * pitchY;
  return {
    ...f, top: LOW + SQUASH * f.top, pitchY, paneW, paneH,
    ox: f.ox + (f.paneW - paneW) / 2, oy: SQUASH * (f.oy + f.paneH / 2) - paneH / 2,
  };
}

export interface StillWorld extends World {
  /** The one window that never goes dark: x, y and z of its middle, as built for a wide frame. */
  vigil: readonly [number, number, number];
}

/** Size of the paper boat's card. */
export const HULL = { w: 30, h: 19 } as const;
/** Where the shaft goes in a narrow frame, which has no room beside the towers:
 *  back into the fog behind the first of them. */
const ASIDE = [214, -330] as const;

export function buildStill(city: City, units: readonly Unit[] = [], pane: string | null = null): StillWorld {
  const ground = spare(city, units);
  const world = strokeWorld(city, units, pane, (_, g: Grid) => ({ ...g, rows: g.rows - ground })), from = world.instances;
  const own: number[] = [], rest: number[] = [], part = partsTo(rest);
  const facades = new Map<string, Facade>();
  const plots = new Map(city.blueprint!.composition.skyline.map((p) => [p.id, p])), K = world.scale;
  /** Left edge, width, top and front of a volume without windows. */
  const lot = (id: string) => {
    const b = city.buildings.find((v) => v.id === id)!, p = plots.get(id)!;
    return { x: (b.x + b.width / 2) * K, w: b.width * K, top: LOW + SQUASH * b.height, front: -p.setback * K, d: p.footprintDepth * K };
  };
  let at = 0;
  for (const b of city.buildings) {
    if (!b.isDisplay) continue;
    while (from[at + 3] !== 1) at += stride;
    const old = world.facades.get(b.id)!, f = lowered(old), box = from.slice(at, at + stride);
    facades.set(b.id, f);
    at += stride;
    // The wall goes down into the water; its rows count from the top.
    box[5] = f.top - waterY; box[1] = f.top - box[5] / 2;
    box[8] = box[8]! + f.ox - old.ox; box[9] = f.oy; box[11] = f.pitchY; box[12] = f.paneW; box[13] = f.paneH;
    own.push(...box);
  }
  const wall = (x: number, top: number, front: number, w: number, d: number, tone = 1, foot: number = waterY) =>
    part(x, foot, front - d / 2, w, top - foot, d, CONCRETE, tone);

  const shaft = lot("obelisk"), sill = 146, high = 40, lit = { x: 5.5, w: 7.2, h: 11.4 };
  part(shaft.x, waterY, shaft.front - shaft.d / 2, shaft.w, shaft.top - waterY, shaft.d, SHAFT, 1, lit.x, sill, lit.w / 2, lit.h / 2, high, 0, ...ASIDE);

  // A landing: steps that go on under the water, a block to put things down on.
  const west = lot("west");
  wall(west.x - west.w * .12, west.top, west.front - 14, west.w * .76, 27);
  for (let i = 0; i < 4; i++) wall(west.x, 8 - 4 * i, west.front + 6 * i, west.w, 41, 1.05);

  // A terrace, two walls that leave a slit for the light, the tree before them.
  const east = lot("east"), left = east.x - east.w / 2, slit = left + east.w * .63, back = east.front - 30;
  wall((left + 8 + slit - 2.6) / 2, east.top, back, slit - 10.6 - left, 5);
  wall((slit + 2.6 + left + east.w) / 2, east.top, back, left + east.w - slit - 2.6, 5);
  for (let i = 0; i < 4; i++) wall(east.x, 8 - 4 * i, east.front + 6 * i, east.w, 41, 1.05);
  addTree(rest, [left + east.w * .37, 7.4, east.front - 14], 150);

  part(0, waterY - .6, 0, HULL.w, HULL.h, .1, BOAT);
  // Nearest first: what the front hides is never shaded.
  const things: number[][] = [];
  for (let i = 0; i < rest.length; i += stride) things.push(rest.slice(i, i + stride));
  const near = (b: readonly number[]) => b[3] === BOAT ? 1e4 : b[2]! + b[6]! / 2;
  things.sort((a, b) => near(b) - near(a));
  // On the water all doubles lie in one plane. The fraction of the kind keeps
  // their order: the nearer the thing, the higher.
  const twin = (b: readonly number[], rank: number) => [...b.slice(0, 3), b[3]! + TWIN + rank, ...b.slice(4)];
  const step = .9 / (things.length + 1);
  const doubles = things.map((b, i) => twin(b, .95 - step * i));
  const lake: number[] = [];
  partsTo(lake)(world.cx, waterY - 2, -2500, 12000, 2, 8000, RIVER);
  const houses: number[] = [];
  for (let i = 0; i < own.length; i += stride) houses.push(...twin(own.slice(i, i + stride), .5));
  return {
    ...world, facades, instances: new Float32Array([...own, ...houses, ...things.flat(), ...doubles.flat(), ...lake]), shoreStart: 2 * own.length / stride,
    textTop: Math.max(...[...facades.values()].map((f) => f.top)), focus: world.indices.get(pane ?? "") ?? -1,
    vigil: [shaft.x + lit.x, shaft.top - sill, shaft.front],
  };
}
