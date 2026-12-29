// Which rooms by the opening window keep something to be found, and what.
// See docs/KEEPSAKES.md.
import { hashSeed } from "../../../city/city";
import type { World } from "../world";

/** In the order the shader tells them apart. */
export const KEEPSAKES = ["heart", "birthday", "katie", "year", "shan", "yi", "fan"] as const;
export type Keepsake = (typeof KEEPSAKES)[number];
/** What belongs together hangs together. */
const SETS: readonly (readonly Keepsake[])[] = [["heart"], ["birthday"], ["katie"], ["year"], ["shan"], ["yi", "fan"]];
/** Room for a pair and two more. */
export const FINDS = 4;

/** Rows down and windows along from the first of a pair to the second: side by
 *  side if two such rooms are lit, or else read down, or a room further. */
const PAIRS = [[0, 1], [1, 0], [0, 2], [1, 1], [1, -1], [0, 3], [2, 0], [2, 1], [0, 4]] as const;

/** Neighbours come home from the fourth second on, and by the sixth the camera
 *  is too far off to look in. */
const EARLY = 4600, LATE = 5400;

/** How the show is lit at a moment of its opening. */
export interface Rooms {
  readonly openingMs: number;
  frameAt(ms: number): { frame: { lit: ReadonlyMap<string, { brightness: number; isText: boolean }> } };
}

/** Address and kind, `FINDS` pairs, −1 where there is none. `first`: what
 *  this city always shows, nearest to the window the camera leaves. Two more
 *  change from letter to letter. */
export function hang(world: Pick<World, "indices" | "standIns">, pane: string | null, rooms: Rooms | undefined, seed: number, first: Keepsake): Float32Array {
  const out = new Float32Array(2 * FINDS).fill(-1);
  if (!pane || !rooms || rooms.openingMs < LATE) return out; // older letters open from afar
  const shown = world.standIns?.get(pane) ?? pane, [id, r0, c0] = shown.split(":") as [string, string, string];
  const early = rooms.frameAt(EARLY).frame.lit, late = rooms.frameAt(LATE).frame.lit;
  const home = (row: number, col: number) => {
    const key = `${id}:${row}:${col}`;
    return key !== shown && key !== pane && world.indices.has(key) && [early, late].every((lit) => { const l = lit.get(key); return !!l && !l.isText && l.brightness > .12; });
  };
  const taken: [number, number][] = [];
  const order = SETS.map((set, i) => ({ set, rank: set.includes(first) ? -1 : hashSeed(`${i}|keepsake|${seed}`) })).sort((a, b) => a.rank - b.rank).slice(0, 3);
  let slot = 0;
  for (const { set } of order) {
    if (slot + set.length > FINDS) continue;
    let best: [number, number][] | null = null, nearest = Infinity;
    for (const [down, along] of set.length > 1 ? PAIRS : PAIRS.slice(0, 1)) {
      if (best) break;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -5; dx <= 5; dx++) {
        const spots = set.map((_, i): [number, number] => [Number(r0) + dy + i * down, Number(c0) + dx + i * along]);
        if (!spots.every(([row, col]) => home(row, col) && !taken.some(([y, x]) => Math.abs(y - row) < 2 && Math.abs(x - col) < 2))) continue;
        const away = Math.hypot(1.3 * (dy + (set.length - 1) * down / 2), dx + (set.length - 1) * along / 2);
        if (away < nearest - 1e-6) { nearest = away; best = spots; }
      }
    }
    best?.forEach(([row, col], i) => {
      taken.push([row, col]);
      out.set([world.indices.get(`${id}:${row}:${col}`)!, KEEPSAKES.indexOf(set[i]!)], 2 * slot++);
    });
  }
  return out;
}
