import type { Building, City } from "../city/city";
import type { Theme } from "../themes/themes";
import { ART_DIRECTION } from "../themes/artDirection";

/** U12 aerial perspective: haze alpha for one building. Display towers
 *  (nearest, carrying the message) get none; mid-ground towers get more the
 *  farther back they stand (city depth 0.25 = far … 0.55 = near). The value
 *  is an alpha, independent of the frame resolution. */
export function atmosphericHaze(b: Building, theme: Theme): number {
  if (b.isDisplay) return 0;
  const far = Math.max(0, Math.min(1, (0.6 - b.depth) / 0.35));
  return ART_DIRECTION[theme.id].atmosphere * (0.45 + 0.55 * far);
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
  winGeom: Map<string, ScreenWin>;
  buildingRects: Map<string, { x: number; top: number; w: number; h: number }>;
  /** U12: haze alpha per building (0 for display towers) */
  haze: Map<string, number>;
}

export function computeSceneGeometry(city: City, W: number, H: number, theme: Theme): SceneGeom {
    const horizon = H * (1 - theme.water.band);
    const scaleX = W / city.worldWidth;
    const scaleY = (H * 0.74) / city.worldHeight;
    const winGeom = new Map<string, ScreenWin>();
    const buildingRects = new Map<string, { x: number; top: number; w: number; h: number }>();
    const haze = new Map<string, number>();
    for (const b of city.buildings) {
      const bx = b.x * scaleX;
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
    return { scaleX, scaleY, horizon, winGeom, buildingRects, haze };
}
