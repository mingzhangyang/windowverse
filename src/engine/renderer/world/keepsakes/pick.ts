// Which rooms by the opening window keep something to be found, and what.
// See docs/KEEPSAKES.md.
import { hashSeed } from "../../../city/city";
import type { World } from "../world";
import { MEDIA } from "./words";

/** In the order the shader tells them apart: what fills a room, what is
 *  hidden in one, who lives there, then the writer's own words. */
export const KEEPSAKES = ["heart", "birthday", "katie", "year", "shan", "princess", "yi", "fan", "cat", "wave", ...MEDIA] as const;
export type Keepsake = (typeof KEEPSAKES)[number];
/** These leave a room as it was, curtains and glazing bars included. */
export const QUIET: readonly Keepsake[] = ["yi", "fan", "cat", "wave"];
/** What changes from letter to letter. Two of a set go together, apart. */
const SETS: readonly (readonly Keepsake[])[] = [["heart"], ["birthday"], ["katie"], ["year"], ["shan"], ["princess"], ["yi", "fan"]];
export const FINDS = 6;

/** Neighbours come home from the fourth second on, and by the sixth the camera
 *  is too far off to look in. */
const EARLY = 4600, LATE = 5400;

/** How the show is lit at a moment of its opening. */
export interface Rooms {
  readonly openingMs: number;
  readonly config?: { readonly keepsake?: string } | null;
  frameAt(ms: number): { frame: { lit: ReadonlyMap<string, { brightness: number; isText: boolean }> } };
}

/** Address and kind, `FINDS` pairs, −1 where there is none. `first`: what
 *  this city always shows, near the window the camera leaves. `own`: the
 *  writer's words, which hang there instead and alone. A cat and a neighbour
 *  who waves live in every city. */
export function hang(world: Pick<World, "indices" | "standIns">, pane: string | null, rooms: Rooms | undefined, seed: number, first: Keepsake, own?: Keepsake | null): Float32Array {
  const out = new Float32Array(2 * FINDS).fill(-1);
  if (!pane || !rooms || rooms.openingMs < LATE) return out; // older letters open from afar
  const shown = world.standIns?.get(pane) ?? pane, [id, r0, c0] = shown.split(":") as [string, string, string];
  const early = rooms.frameAt(EARLY).frame.lit, late = rooms.frameAt(LATE).frame.lit;
  const home = (row: number, col: number) => {
    const key = `${id}:${row}:${col}`;
    return key !== shown && key !== pane && world.indices.has(key) && [early, late].every((lit) => { const l = lit.get(key); return !!l && !l.isText && l.brightness > .12; });
  };
  const always = SETS.find((set) => set.includes(first))!;
  const rest = SETS.filter((set) => set !== always).map((set) => ({ set, rank: hashSeed(`${set[0]}|keepsake|${seed}`) })).sort((a, b) => a.rank - b.rank).slice(0, 2);
  const list: Keepsake[] = own ? [own, "cat", "wave"] : [...always, "cat", "wave", ...rest.flatMap(({ set }) => set)];
  const taken: { row: number; col: number; quiet: boolean }[] = [];
  for (const what of list) {
    if (taken.length === FINDS) break;
    const quiet = QUIET.includes(what), hidden = what === "yi" || what === "fan";
    let best: [number, number] | null = null, nearest = Infinity;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -5; dx <= 5; dx++) {
      const row = Number(r0) + dy, col = Number(c0) + dx;
      // Rooms with writing in them keep a home between them.
      if (!home(row, col) || taken.some((t) => t.row === row && t.col === col || !quiet && !t.quiet && Math.abs(t.row - row) < 2 && Math.abs(t.col - col) < 2)) continue;
      // Two floors away is out of a wide picture when the camera is nearest.
      const floors = Math.abs(dy), near = Math.hypot(dy * 1.4, dx) + [0, 0, 1, 6][floors]!;
      // The two that are hidden keep away from the reader and from each other,
      // somewhere else in every letter.
      const beside = taken.some((t) => t.quiet && Math.abs(t.row - row) < 2 && Math.abs(t.col - col) < 2);
      const shy = !hidden ? 0 : 9 * Number(near < 2) + 4 * Number(beside)
        + (floors < 2 && Math.abs(dx) > 1 && Math.abs(dx) < 4 ? hashSeed(`${row}:${col}|${what}|${seed}`) / 2 ** 32 - near : 0);
      if (near + shy < nearest - 1e-6) { nearest = near + shy; best = [row, col]; }
    }
    if (!best) continue;
    out.set([world.indices.get(`${id}:${best[0]}:${best[1]}`)!, KEEPSAKES.indexOf(what)], 2 * taken.length);
    taken.push({ row: best[0], col: best[1], quiet });
  }
  return out;
}
