// The camera frames the resting glyphs. Only the lit panes move on entry.
import type { City } from "../../city/city";
import { displayFacades } from "../../city/displayFacade";
import type { MapResult } from "../../mapping/mapper";
import { alignedRowStarts } from "../../mapping/rows";
import type { World } from "./world";

/** First built column of a tower and how many there are. */
export interface Columns { col: number; cols: number }

/** The columns each tower really has. A page of single characters gets fewer
 *  and larger windows than the authored grid (planGrid, strokeWorld). A
 *  stand-in is an address without a window of its own. */
export function builtColumns(world: Pick<World, "indices" | "standIns">): Map<string, Columns> {
  const built = new Map<string, Columns>();
  for (const key of world.indices.keys()) {
    if (world.standIns?.has(key)) continue;
    const [id, , at] = key.split(":") as [string, string, string], col = Number(at), now = built.get(id);
    const first = Math.min(col, now?.col ?? col), last = Math.max(col, now ? now.col + now.cols - 1 : col);
    if (!now || now.col !== first || now.cols !== last - first + 1) built.set(id, { col: first, cols: last - first + 1 });
  }
  return built;
}

/** Bring a page in from beyond the last tower and brake to a stop at its
 *  authored windows. It moves by whole columns, like a line that scrolls: a
 *  window half as bright looks almost as bright, so light shared between two
 *  columns made every stroke swell and shrink on its way. `built`: the columns
 *  that exist, left out when all do. A stroke on any other goes dark. */
export function slidePage(city: City, map: MapResult, progress: number, built?: ReadonlyMap<string, Columns>): MapResult {
  if (!map.placements.length || progress >= 1) return map;
  const towers = displayFacades(city), rows = alignedRowStarts(towers, map.usedRows);
  // Every column the writing can stand on, from left to right.
  const line = towers.flatMap((b) => {
    const { col, cols } = built?.get(b.id) ?? { col: 0, cols: b.windowCols };
    return Array.from({ length: cols }, (_, i) => ({ b, col: col + i }));
  });
  const places = new Map(line.map(({ b, col }, i) => [`${b.id}:${col}`, i]));
  const column = (p: MapResult["placements"][number]) => places.get(`${p.buildingId}:${p.col}`)!;
  const left = Math.min(...map.placements.map(column));
  const shift = Math.floor((line.length - left) * (1 - progress) ** 2);
  if (!shift) return map;
  const placements: MapResult["placements"] = [];
  for (const p of map.placements) {
    const to = line[column(p) + shift];
    if (!to) continue;
    const row = rows.get(to.b.id)! + p.row - rows.get(p.buildingId)!;
    if (row >= 0 && row < to.b.windowRows) placements.push({ buildingId: to.b.id, row, col: to.col, brightness: p.brightness });
  }
  return { ...map, placements };
}
