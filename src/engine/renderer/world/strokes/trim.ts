// Shared between waterfronts that need room for piers and a ground floor.
import type { City } from "../../../city/city";
import { textPanes } from "../track";
import { writtenColumns, type Unit } from "./grid";
import type { Grid } from "./kit";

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
