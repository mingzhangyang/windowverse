// 雪岸夜车 in brick, stone and snow. The city comes from ../world; each message
// tower keeps its place, height and window grid and gets a new wall, base,
// cornice and roof. ./town.ts and ./railway.ts build what stands around them.
import type { City } from "../../../city/city";
import { strokeWorld, type Grid } from "../strokes/kit";
import { writtenColumns, type Unit } from "../strokes/grid";
import { textPanes } from "../track";
import { nearBankZ, paneRect, stride, type Facade, type World } from "../world";
import { addRailway } from "./railway";
import { addTown, BASE, BRICK, DORMER, LAMP_PITCH, partsTo, STONE, type Homes } from "./town";

const LIGHT = 4, DISTRICT = 5, LAND = 6, RIVER = 11, SLATE = 13, SNOW = 14;
/** Rows of windows that the ground floor and the frieze take, if no page writes there. */
const GROUND_ROWS = 3, FRIEZE_ROWS = 1;

/** Which windows each tower keeps. One column stays beside the widest glyph
 *  and one row below the lowest, so that brick frames the writing and the
 *  ground floor has its wall. A moving line needs every column. */
export function trimmer(city: City, units: readonly Unit[]): (id: string, grid: Grid) => Grid {
  const rows = new Map<string, [number, number]>(), columns = writtenColumns(units);
  const moving = !units.length || units.some((u) => u.kind === "scroll");
  const towers = city.buildings.filter((b) => b.isDisplay), floors = Math.min(...towers.map((b) => b.windowRows));
  for (const key of textPanes(city, units as Parameters<typeof textPanes>[1])) {
    const [id, row] = key.split(":") as [string, string], now = rows.get(id) ?? [Infinity, -Infinity];
    rows.set(id, [Math.min(now[0], +row), Math.max(now[1], +row)]);
  }
  // Every tower stands on the same ground: count rows from the bottom.
  const below = Math.min(...towers.map((b) => b.windowRows - 1 - (rows.get(b.id)?.[1] ?? b.windowRows - floors)), floors);
  const ground = units.length ? Math.max(0, Math.min(GROUND_ROWS, below - 1)) : 0;
  return (id, g) => {
    const top = Math.max(0, Math.min(FRIEZE_ROWS, (rows.get(id)?.[0] ?? g.rows) - 1));
    let side = 0;
    if (!moving) {
      const [a, z] = columns.get(id) ?? [g.col + 2, g.col + g.cols - 3];
      side = Math.max(0, Math.min(a - g.col, g.col + g.cols - 1 - z) - 1);
      side = Math.min(side, Math.max(0, (g.cols - 9) >> 1));
    }
    return { col: g.col + side, cols: g.cols - 2 * side, row: top, rows: g.rows - top - ground };
  };
}

/** One tower's masonry around its facade. `x0`, `x1`: the outer edges of its
 *  windows, `foot`: the height of the ground floor. Returns the chimney that smokes. */
function addTower(out: number[], f: Facade & { width: number; depth: number; rise: number; x0: number; x1: number; foot: number }, index: number) {
  const part = partsTo(out);
  const { width: w, depth: d, rise, top: h, z: front } = f, x = f.left + w / 2, z = front - d / 2;
  const snow = (cx: number, base: number, cz: number, sw: number, sd: number, thick = 1.1) => part(cx, base, cz, sw, thick, sd, SNOW, 1);

  // Corner piers, as wide as the blind margin allows, with every floor's course.
  const floor = f.oy - (f.pitchY - f.paneH) / 2;
  for (const s of [-1, 1]) {
    const inner = s < 0 ? f.x0 - f.left : f.left + w - f.x1, pw = Math.max(1.6, Math.min(8, inner * .55));
    part(x + s * (w - pw) / 2, 0, front, pw + .8, h - 6, 2.4, BRICK, 1.1, 0, 0, h - floor, f.pitchY);
  }
  // Ground floor in ashlar under a snowy belt.
  if (f.foot > 12) {
    part(x, 0, front + .3, w + 2.4, f.foot, 3, BASE, index);
    part(x, f.foot, front + .6, w + 4, 2, 4.4, STONE, 1.15);
    snow(x, f.foot + 2, front + .5, w + 4.2, 4.6, .9);
    if (f.foot > 36) {
      for (const [j, sw] of [17, 14, 11].entries()) part(x, j * 1.1, front + 5 - j * 1.4, sw, 1.1, 3, STONE, .9);
      for (const s of [-1, 1]) part(x + s * 13, 18.2, front + 2.7, 1.7, 3.2, 1.5, LIGHT, 2.6);
    }
  } else part(x, 0, front + .4, w + 2, 4, 2.6, STONE, .8);

  // Frieze, brackets and cornice. Everything stands clear of the top windows.
  const clear = f.oy > 12 ? 10 : 3.4;
  part(x, h - clear, front - .4, w + 1.4, clear - 1.6, 2.6, STONE, 2);
  part(x, h - 1.6, z, w + 6.4, 2.4, d + 6.4, STONE, 1.2);
  snow(x, h + .8, z, w + 7, d + 7);

  // Mansard: slate under a slab of snow, short ridge, iron cresting on the tallest.
  const eaves = h + 1.6, crest = h + rise, tall = rise > 40;
  const taper = tall ? .36 : index % 2 ? .24 : .17;
  part(x, eaves, z, w + 2, rise - 4.4, d + 2, SLATE, 1, taper, .86);
  // The vertex stage shears by the last two: it is flat here, and the
  // shader reads how bare the slope is from a shear too small to see.
  part(x, eaves + 2.2, z, w + 1.6, rise - 4.4, d + 1.6, SNOW, 1 + .1 * index, taper, .86, 0, [.05, .3, 0, .1][index % 4]! * 1e-3);
  const ridge = (w + 2) * (1 - taper);
  part(x, crest - 1.8, z, ridge + 1, 1, 8, STONE, .7);
  snow(x, crest - .8, z, ridge + 1.4, 8.4, 1);
  if (tall) for (let i = -9; i <= 9; i++) part(x + i * ridge / 19, crest + .2, z + 3, i % 3 ? .5 : .9, i % 3 ? 3 : 5, .5, SLATE, .4);

  // Dormers: a stone front with an arched window, shouldered snow above.
  const slope = (y: number) => front + 1 - (d + 2) * .43 * (y - eaves) / (rise - 4.4);
  const dormer = (cx: number, base: number, dw: number, dh: number, lit: number) => {
    const face = slope(base) + 1.2;
    part(cx, base, face - 6, dw, dh, 12, DORMER, lit);
    for (let j = 0; j < 5; j++) part(cx, base + dh + j * .8 - .5, face - 6, dw * 1.18 * Math.sqrt(1 - (j / 5.4) ** 2), 1, 13.4 - j * .3, SNOW, 1.4);
    snow(cx, base - .2, face + .3, dw + 1.4, 1.6, .8);
  };
  if (tall) {
    const base = eaves + rise * .16;
    dormer(x, base, 17, rise * .56, .001);
    for (const s of [-1, 1]) {
      part(x + s * 14.5, base, slope(base) - 4, 11, rise * .28, 10, DORMER, .001);
      snow(x + s * 14.5, base + rise * .28, slope(base) - 4, 13, 11, 1.2);
    }
  } else for (const j of [-1, 0, 1]) dormer(x + j * w * .25, eaves + rise * .15, 13.5, rise * .44, [[1, 1, 0], [1, 1, 1], [0, 0, 0], [0, 0, 0]][index % 4]![j + 1]! || .001);

  // Chimneys of the same brick, corbelled and capped with snow.
  let flue: [number, number, number] | null = null;
  for (const s of [-1, 1]) {
    const big = tall || (index + (s > 0 ? 1 : 0)) % 2 === 0, cw = big ? 11 : 7.5, cx = x + s * (w / 2 - cw * .62), cz = z - d * .1;
    const top = crest + (tall ? 8 : big ? 9 : 4) + index % 3;
    part(cx, h, cz, cw, top - h, 8, BRICK, .8);
    part(cx, top - 5.4, cz, cw + 1.4, 1.2, 9.4, STONE, .8);
    part(cx, top, cz, cw + 2.2, 1.8, 10.2, STONE, 1);
    snow(cx, top + 1.8, cz, cw + 2.6, 10.6, 1);
    for (const j of [-1, 1]) part(cx + j * cw * .24, top + 1.8, cz, 1.9, 4.2, 1.9, BRICK, .8);
    if (big && !flue) flue = [cx, top + 6, cz];
  }
  return flue;
}

export interface WinterWorld extends World {
  /** Chimney smoke is drawn behind the city, against the sky: x, y, z of each flue. */
  flues: Float32Array;
  /** Lowest and highest y of the floors that carry writing, with one more
   *  floor on either side: no other window is lit there while it is up. */
  script: Float32Array;
}

export function buildWinter(city: City, units: readonly Unit[] = [], pane: string | null = null): WinterWorld {
  const trim = trimmer(city, units);
  const world = strokeWorld(city, units, pane, trim), from = world.instances, out: number[] = [], town: number[] = [];
  const shown = city.buildings, towers = shown.filter((b) => b.isDisplay), flues: number[] = [], feet: number[] = [];
  const middle = (world.textLeft + world.textRight) / 2;
  const homes: { left: Homes[]; right: Homes[] } = { left: [], right: [] };
  // The city lists a facade and then its roof, building by building; then the
  // far districts, the ground and the shore.
  let at = 0, next = 0, street = 0, far = false;
  for (let i = 0; i < from.length; i += stride) {
    const kind = from[i + 3]!, copy = (to: number[]) => { for (let k = 0; k < stride; k++) to.push(from[i + k]!); };
    if (kind === 1 || kind === 2) {
      const b = shown[at++]!, f = world.facades.get(b.id)!;
      if (kind === 2) {
        homes[f.left < middle ? "left" : "right"].push({ facade: f, first: from[i + 15]! });
        street = f.z;
        continue;
      }
      copy(out);
      const x0 = f.left + from[i + 8]!, x1 = x0 + (f.cols - 1) * f.pitchX + f.paneW;
      const lowest = f.top - from[i + 9]! - (f.rows - 1) * f.pitchY - f.paneH, foot = lowest - (f.pitchY - f.paneH) * .5 - 2;
      const flue = addTower(out, { ...f, oy: from[i + 9]!, width: from[i + 4]!, depth: from[i + 6]!, rise: b.winterRoof!.rise, x0, x1, foot }, next);
      if (flue && next < 3) flues.push(...flue);
      feet.push(foot);
      next++;
      continue;
    }
    // The land and the river stay. The houses hide the far town, and the
    // lamps, quay and railway are built anew.
    if (kind === DISTRICT) far = true;
    if (far && (kind === LAND || kind === RIVER) && from[i + 2]! < nearBankZ) copy(town);
  }
  // Nearest the towers first, as their neighbours read their lights.
  homes.left.reverse();
  addTown(town, {
    towers: towers.map((b, i) => { const f = world.facades.get(b.id)!; return { left: f.left, right: f.left + b.width * world.scale, top: f.top, foot: feet[i]! }; }),
    homes, street, plane: world.plane,
  });
  addRailway(town, world.cx, nearBankZ);
  const script = new Float32Array([1, 0]), floor = world.facades.get(towers[0]!.id)!.pitchY;
  if (units.length) {
    const lines = [...textPanes(city, units as Parameters<typeof textPanes>[1])].map((key) => paneRect(world, key)!);
    script.set([Math.min(...lines.map((r) => r.y0)) - floor, Math.max(...lines.map((r) => r.y1)) + floor]);
  }
  return {
    ...world, instances: new Float32Array([...out, ...town]), shoreStart: out.length / stride, lampSpacing: LAMP_PITCH,
    focus: world.indices.get(pane ?? "") ?? -1, flues: new Float32Array(flues), script,
  };
}
