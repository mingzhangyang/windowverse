// One-window strokes for the five blueprint cities as they were before their
// own materials (`?materials=0&strokes=1`): its own chunk, loaded by the world
// stage only when the page asks for it. Buildings, colours and light stay each
// city's own; the message towers get the pixel face, wider windows and dimmer
// rooms beside the writing. See docs/STROKES.md.
import type { City } from "../../../city/city";
import * as shaders from "../shaders";
import type { Skin } from "../skin";
import { buildWorld, stride, type Facade, type World } from "../world";
import { standIn, writtenColumns, type Unit } from "./grid";
import { strokesFS } from "./shaders";

export { pixelGlyphs, PIXEL_MATRIX } from "./pixelGlyphs";

const skin: Skin = { shaders: { ...shaders, solidFS: strokesFS } };
/** Share of a grid cell that is window. The rest stays dark. */
export const paneShare = { x: .8, y: .8 };
const LARGEST = 1.36, SIDE_COLS = 2;

/** How much wider the message windows can be. The authored grid leaves room
 *  for words and moving lines; a page of single characters needs only its
 *  widest glyph and two columns on either side. */
export function widening(city: City, units: readonly Unit[]): number {
  if (!units.length || units.some((u) => u.kind === "scroll")) return 1;
  let scale = LARGEST;
  for (const [id, [a, b]] of writtenColumns(units)) {
    const cols = city.buildings.find((t) => t.id === id)!.windowCols;
    scale = Math.min(scale, cols / (b - a + 1 + 2 * SIDE_COLS));
  }
  return scale < 1.06 ? 1 : scale;
}

/** The part of a tower's authored grid that is built. */
export interface Grid { col: number; cols: number; row: number; rows: number }

/** The city as ../world builds it, its message towers glazed again. Rows
 *  keep their height, so the writing stays level and every roof in place.
 *  `trim`: leaves out windows whose wall a city's own preview needs. */
export function strokeWorld(city: City, units: readonly Unit[] = [], pane: string | null = null, trim?: (id: string, grid: Grid) => Grid): World {
  const world = buildWorld(city), scale = widening(city, units), used = writtenColumns(units);
  const indices = new Map<string, number>(), facades = new Map<string, Facade>(), grids = new Map<string, Grid>();
  let at = 0;
  for (const b of city.buildings) {
    const old = world.facades.get(b.id);
    if (!old) continue;
    // Facades are the only boxes of kinds 1 and 2, in the city's own order.
    while (world.instances[at + 3] !== 1 && world.instances[at + 3] !== 2) at += stride;
    const first = indices.size;
    let f = old, grid: Grid = { col: 0, cols: old.cols, row: 0, rows: old.rows };
    if (b.isDisplay) {
      const pitchX = old.pitchX * scale, paneW = pitchX * paneShare.x, paneH = old.pitchY * paneShare.y;
      const [a, z] = used.get(b.id) ?? [Math.floor(old.cols / 2), Math.floor((old.cols - 1) / 2)];
      let cols = Math.floor(old.cols / scale + 1e-6), col = 0;
      if (scale > 1) {
        // An even margin puts the glyph on the tower's axis.
        if ((cols - (z - a + 1)) % 2) cols--;
        col = Math.max(0, Math.min(old.cols - cols, Math.round((a + z + 1 - cols) / 2)));
      }
      const width = b.width * world.scale;
      // Offsets are to the authored column 0, built or not.
      const ox = (width - (cols - 1) * pitchX - paneW) / 2 - col * pitchX, oy = old.oy - (paneH - old.paneH) / 2;
      grid = { col, cols, row: 0, rows: old.rows };
      if (trim) grid = trim(b.id, grid);
      f = { ...old, pitchX, paneW, paneH, cols: grid.cols, rows: grid.rows, ox, oy };
      world.instances[at + 7] = f.rows;
      world.instances.set([ox + grid.col * pitchX, oy + grid.row * f.pitchY, pitchX, f.pitchY, paneW, paneH, f.cols], at + 8);
    }
    world.instances[at + 15] = first;
    facades.set(b.id, f);
    grids.set(b.id, grid);
    for (let r = 0; r < f.rows; r++) for (let c = 0; c < f.cols; c++) indices.set(`${b.id}:${grid.row + r}:${grid.col + c}`, indices.size);
    at += stride;
  }
  const standIns = standIn(indices, units, pane, grids.get(pane?.split(":")[0] ?? ""));
  return { ...world, skin, standIns, indices, facades };
}

export const dress = (city: City, units: readonly Unit[], pane: string | null, _?: unknown): World => strokeWorld(city, units, pane);
