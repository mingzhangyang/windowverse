import { mulberry32, type City } from "../../city/city";
import { MARGIN_Y } from "../../city/windowGrid";
import type { ThemeId } from "../../config/showConfig";
import type { SceneGeom } from "../sceneGeometry";

// Per-tier insets (pixels), followed by the two terrace elevations (screen y).
type Shoulders = [number, number, number, number];

/** Carve whole bays from the GL scene's private projection. The city and
 * its conservative firework bounds remain shared with the Canvas fallback. */
export function sculptSkyline(city: City, theme: ThemeId, geom: SceneGeom, clearTopRows?: ReadonlyMap<string, number>) {
  const shapes = new Map<string, Shoulders>();
  // The authored skyline already fixes the setbacks and text-bearing rows.
  if (city.blueprint || theme === "minimal-noir") return shapes;
  const towers = city.buildings.filter(b => b.isDisplay);
  if (!towers.length) return shapes;
  const anchor = Math.min(...towers.map(b => b.height));
  const last = towers.at(-1)!;
  const start = towers[0]!.x, end = last.x + last.width;
  let hero = 0;
  for (const [i, b] of city.buildings.entries()) {
    if (b.harborRoof || b.winterRoof) continue;
    const r = geom.buildingRects.get(b.id)!;
    const pitch = b.windowHeight + b.windowGapY;
    const bay = b.windowWidth + b.windowGapX;
    const rows = b.windowRows;
    // Ease the flanks down towards the waterfront. Very thin plots hit
    // their own slenderness limit before the neighbourhood height limit.
    const x = b.x + b.width / 2;
    const distance = Math.max(0, (start - x) / Math.max(1, start), (x - end) / Math.max(1, city.worldWidth - end));
    const rise = b.decoRoof?.rise ?? b.neonRoof?.rise ?? b.moonlitRoof?.rise ?? b.antennaHeight;
    const variation = mulberry32(city.seed + "|profile|" + b.id)();
    const cap = Math.max(85, Math.min(anchor * (0.78 + variation * 0.16 - 0.35 * distance), b.width * 4.8) - rise);
    // Stagger the ends of a long, level message wall by a few floors.
    // Leave the inner peak, twin pairs and all occupied rows in place.
    const outer = towers.length >= 3 && (b === towers[0] || b === last);
    const spare = Math.max(0, (clearTopRows?.get(b.id) ?? 0) - 1);
    const trim = outer && b.height < anchor * 1.08
      ? Math.min(Math.floor(spare / 2), Math.round((b === last ? 0.09 : 0.04) * rows)) : 0;
    const skip = b.isDisplay ? trim : Math.max(0, Math.floor((b.height - cap) / pitch));
    if (skip) {
      r.top = Math.round(geom.horizon - (b.height - skip * pitch) * geom.scaleY);
      r.h = geom.horizon - r.top;
    }

    // Alternate a paired setback, a single offset wing and a sloping
    // shoulder. Twins mirror each other across their shared street.
    const index = b.isDisplay ? hero++ : i;
    const twins = city.layout === "twin-towers" && b.isDisplay;
    const style = twins ? 1 : (index + Math.abs(Math.trunc(city.seed)) % 4) % 4;
    const slope = style === 2 && (b.isDisplay || !!b.neonRoof || !!b.moonlitRoof);
    const available = b.isDisplay ? spare - skip : rows - skip - 6;
    const fraction = b.isDisplay ? [0.15, 0.22, 0.18, 0.10][style]! : 0.22 + variation * 0.14;
    const depth = Math.min(available, Math.round((rows - skip) * fraction));
    const tiers = depth >= 4 && style < 2 && b.windowCols >= 9 ? 2 : 1;
    const offset = style === 1 || style === 3 || b.windowCols < 7;
    const cut = Math.round(b.windowCols * (style === 3 ? 0.18 : offset ? 0.29 : 0.17) / tiers);
    const left = offset && index % 2 ? 0 : cut;
    const right = offset && !(index % 2) ? 0 : cut;
    const tall = b.height - skip * pitch >= 145 && variation > 0.24;
    const sculpt = (b.isDisplay || tall) && depth >= 2 && b.windowCols - (left + right) * tiers >= 4 && b.neonRoof?.kind !== "cantilever";
    if (!skip && !sculpt) continue;
    const mid = tiers === 2 ? Math.ceil(depth * 0.45) : 0;
    if (sculpt) {
      const y = (row: number) => geom.horizon - (b.height - MARGIN_Y - row * pitch + b.windowGapY / 2) * geom.scaleY;
      shapes.set(b.id, [left * bay * geom.scaleX, right * bay * geom.scaleX, slope ? r.top : mid ? y(skip + mid) : r.top - 1, y(skip + depth)]);
    }
    const shape = shapes.get(b.id);
    for (const w of b.windows) {
      const row = w.row - skip;
      const steps = !sculpt || row >= depth ? 0 : row < mid ? 2 : 1;
      const key = `${b.id}:${w.row}:${w.col}`;
      if (row < 0) geom.winGeom.delete(key);
      else if (steps && slope && shape) {
        // Test the widest cut at the upper edge of the snapped pane.
        const pane = geom.winGeom.get(key)!;
        const t = Math.min(1, (shape[3] - pane.y) / (shape[3] - r.top));
        if (pane.x < r.x + shape[0] * t + 1 || pane.x + pane.w > r.x + r.w - shape[1] * t - 1)
          geom.winGeom.delete(key);
      } else if (w.col < left * steps || w.col >= b.windowCols - right * steps) {
        geom.winGeom.delete(key);
      }
    }
  }
  return shapes;
}
