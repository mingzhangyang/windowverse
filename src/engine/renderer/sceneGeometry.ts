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

export interface ScreenWin {
  x: number; y: number; w: number; h: number;
  /** U12 aerial perspective: ambient light on far towers is seen through
   *  air (1 = display towers, untouched). */
  fade: number;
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
}

export function computeSceneGeometry(city: City, W: number, H: number, theme: Theme): SceneGeom {
    const projection = sceneProjection(city, W, H, theme.water.band);
    const { scaleX, scaleY, horizon, offsetX } = projection;
    const winGeom = new Map<string, ScreenWin>();
    const buildingRects = new Map<string, { x: number; top: number; w: number; h: number }>();
    const haze = new Map<string, number>();
    for (const b of city.buildings) {
      const bx = offsetX + b.x * scaleX;
      const bw = b.width * scaleX;
      const bh = b.height * scaleY;
      const top = horizon - bh;
      buildingRects.set(b.id, { x: bx, top, w: bw, h: bh });
      const hz = atmosphericHaze(b, theme);
      haze.set(b.id, hz);
      // Far ambient lights lose some of their punch through the air.
      const fade = 1 - hz * 0.9;
      for (const win of b.windows) {
        winGeom.set(`${b.id}:${win.row}:${win.col}`, {
          x: bx + win.x * scaleX,
          y: top + win.y * scaleY,
          w: Math.max(1, win.width * scaleX),
          h: Math.max(1, win.height * scaleY),
          fade,
        });
      }
    }
    return { ...projection, winGeom, buildingRects, haze };
}
