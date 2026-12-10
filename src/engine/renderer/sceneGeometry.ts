import type { Building, City } from "../city/city";
import type { Theme } from "../themes/themes";
import { ART_DIRECTION } from "../themes/artDirection";
import { depthHaze } from "./cinematography";
import { sceneProjection } from "./composition";

/** U12 aerial perspective: haze alpha for one building. Display towers
 *  (nearest, carrying the message) get none; mid-ground towers get more the
 *  farther back they stand (city depth 0.25 = far … 0.55 = near). The value
 *  is an alpha, independent of the frame resolution. */
export function atmosphericHaze(b: Building, theme: Theme): number {
  if (b.isDisplay) return 0;
  return depthHaze(b.depth, ART_DIRECTION[theme.id].atmosphere);
}

/** Panes at least this many backing pixels across are snapped to whole
 *  pixels (rounding error ≤ 12.5%); smaller panes keep exact geometry. */
export const PANE_SNAP_MIN = 4;

export interface ScreenWin {
  x: number; y: number; w: number; h: number;
  /** U12 aerial perspective: ambient light on far towers is seen through
   *  air (1 = display towers, untouched). */
  fade: number;
  /** U19a: a room on a mid-ground tower (not a message tower). */
  room?: boolean;
}
export interface SceneGeom {
  scaleX: number;
  scaleY: number;
  horizon: number;
  /** Common centered lens offset; all world-space X coordinates include it. */
  offsetX: number;
  compact: boolean;
  framing: number;
  winGeom: Map<string, ScreenWin>;
  buildingRects: Map<string, { x: number; top: number; w: number; h: number }>;
  /** U12: haze alpha per building (0 for display towers) */
  haze: Map<string, number>;
  /** U18d: pane size relative to the classic 16-matrix pane. */
  windowScale?: number;
}

export function computeSceneGeometry(city: City, W: number, H: number, theme: Theme): SceneGeom {
    const projection = sceneProjection(city, W, H, theme.water.band);
    const { scaleX, scaleY, horizon, offsetX } = projection;
    const winGeom = new Map<string, ScreenWin>();
    const buildingRects = new Map<string, { x: number; top: number; w: number; h: number }>();
    const haze = new Map<string, number>();
    // Facade clarity: tower edges and panes land on whole backing pixels, so
    // the cached structure and the lit windows stay crisp instead of
    // straddling two pixels at half intensity. Every pane of a tower keeps
    // the same snapped size (a ±1 px pane would read as a ragged letter);
    // only the gaps absorb the rounding. The bottom edge stays on the
    // horizon (it sits under the mist and the waterline). Panes smaller than
    // PANE_SNAP_MIN px keep their exact projection: rounding a 2.7 px pane
    // to 3 would distort dense glyphs and the text extent at small sizes.
    for (const b of city.buildings) {
      const rawX = offsetX + b.x * scaleX;
      const bx = Math.round(rawX);
      const bw = Math.max(1, Math.round(rawX + b.width * scaleX) - bx);
      const top = Math.round(horizon - b.height * scaleY);
      const bh = horizon - top;
      buildingRects.set(b.id, { x: bx, top, w: bw, h: bh });
      const hz = atmosphericHaze(b, theme);
      haze.set(b.id, hz);
      // Far ambient lights lose some of their punch through the air.
      const fade = 1 - hz * 0.9;
      const rawTop = horizon - b.height * scaleY;
      const snapX = b.windowWidth * scaleX >= PANE_SNAP_MIN;
      const snapY = b.windowHeight * scaleY >= PANE_SNAP_MIN;
      for (const win of b.windows) {
        const x = rawX + win.x * scaleX, y = rawTop + win.y * scaleY;
        const w = win.width * scaleX, h = win.height * scaleY;
        winGeom.set(`${b.id}:${win.row}:${win.col}`, {
          x: snapX ? Math.round(x) : x,
          y: snapY ? Math.round(y) : y,
          w: Math.max(1, snapX ? Math.round(w) : w),
          h: Math.max(1, snapY ? Math.round(h) : h),
          fade,
          room: !b.isDisplay,
        });
      }
    }
    return { ...projection, winGeom, buildingRects, haze, windowScale: city.windowScale ?? 1 };
}
