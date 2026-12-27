// What both one-window faces of a city (./kit and ../waterfront) need to
// know about the pages their towers carry.
export interface Placement { buildingId: string; row: number; col: number; brightness: number }
export interface Unit { kind: string; map: { placements: readonly Placement[] } }

/** First and last column with writing on each tower, over all pages. */
export function writtenColumns(units: readonly Unit[]): Map<string, [number, number]> {
  const used = new Map<string, [number, number]>();
  for (const u of units) for (const p of u.map.placements) {
    if (!(p.brightness > 0)) continue;
    const now = used.get(p.buildingId) ?? [Infinity, -Infinity];
    used.set(p.buildingId, [Math.min(now[0], p.col), Math.max(now[1], p.col)]);
  }
  return used;
}

/** The opening shot starts from `pane`, so it must exist. If it was left out
 *  of the grid, the nearest window without writing stands in for it, under
 *  the same address. Changes `indices`. */
export function standIn(indices: Map<string, number>, units: readonly Unit[], pane: string | null,
  grid: { col: number; cols: number; row: number; rows: number } | undefined): Map<string, string> {
  const standIns = new Map<string, string>();
  if (!pane || indices.has(pane)) return standIns;
  const [id, row, col] = pane.split(":") as [string, string, string];
  const written = new Set(units.flatMap((u) => u.map.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`)));
  let nearest = Infinity;
  if (grid) for (let r = grid.row; r < grid.row + grid.rows; r++) for (let c = grid.col; c < grid.col + grid.cols; c++) {
    const key = `${id}:${r}:${c}`, away = Math.hypot(r - Number(row), c - Number(col));
    if (away < nearest && !written.has(key)) { nearest = away; standIns.set(pane, key); }
  }
  const shown = standIns.get(pane);
  if (shown) indices.set(pane, indices.get(shown)!);
  return standIns;
}
