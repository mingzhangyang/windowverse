// The camera frames the resting glyphs. Only the lit panes move on entry.
import type { City } from "../../city/city";
import type { MapResult } from "../../mapping/mapper";
import { alignedRowStarts } from "../../mapping/rows";
import { facadeColumns } from "../../mapping/scroll";

export function slidePage(city: City, map: MapResult, progress: number): MapResult {
  if (!map.placements.length || progress >= 1) return map;
  const { buildings, offsets, totalCols } = facadeColumns(city);
  const rows = alignedRowStarts(buildings, map.usedRows);
  const starts = new Map(buildings.map((b, i) => [b.id, offsets[i]!]));
  const column = (p: MapResult["placements"][number]) => starts.get(p.buildingId)! + p.col;
  const left = Math.min(...map.placements.map(column));
  // Start just beyond the last tower and brake to a stop at the authored
  // positions. Share the light between adjacent columns for fractional steps.
  const shift = (totalCols - left) * (1 - progress) ** 2;
  const whole = Math.floor(shift), fraction = shift - whole;
  const lit = new Map<number, MapResult["placements"][number]>();
  for (const p of map.placements) {
    const x = column(p) + whole;
    const y = p.row - rows.get(p.buildingId)!;
    for (let step = 0; step <= 1; step++) {
      const target = x + step;
      const brightness = p.brightness * (step ? fraction : 1 - fraction);
      if (!brightness || target >= totalCols) continue;
      const key = y * totalCols + target;
      const existing = lit.get(key);
      if (existing) { existing.brightness += brightness; continue; }
      const i = buildings.findIndex((b, index) => target < offsets[index]! + b.windowCols);
      const b = buildings[i]!;
      const row = rows.get(b.id)! + y;
      if (row < 0 || row >= b.windowRows) continue;
      lit.set(key, { buildingId: b.id, row, col: target - offsets[i]!, brightness });
    }
  }
  return { ...map, placements: [...lit.values()] };
}
