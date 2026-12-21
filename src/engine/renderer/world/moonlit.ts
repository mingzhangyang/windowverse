// U26f · 月落长阶: the crowns of the hillside towers. They reuse the
// tapered-box kinds 13 (slate) and 15 (metal): the vertex shader pulls a
// box's top towards its centre by grid.xy, which makes a pyramid or a
// chamfer from one instance. The 2D painter's outlines are the model
// (moonlitArchitecturePainter.ts), measured from the cornice up.
import type { MoonlitRoof } from "../../city/moonlitArchitecture";

const SLATE = 13, METAL = 15;

export function moonlitBuilding(batch: number[], x: number, h: number, z: number,
  w: number, d: number, roof: MoonlitRoof): void {
  function part(cx: number, base: number, width: number, height: number, depth: number,
    kind: number, taperX = 0, taperZ = 0) {
    batch.push(cx, base + height / 2, z, kind, width, height, depth, 0,
      taperX, taperZ, 0, 0, 0, 0, 0, 0);
  }
  // The cornice (world.ts) is 1.6 high; the crown stands on it.
  const base = h + 1.6, rise = roof.rise - 1.6;
  if (rise <= 0) return;
  if (roof.kind === "needle") {
    // A shoulder at 35% of the crown, then a point; the last fifth is a mast.
    part(x, base, w * .84, rise * .35, d * .84, SLATE, .55, .55);
    part(x, base + rise * .35, w * .38, rise * .47, d * .38, SLATE, 1, 1);
    part(x, base + rise * .82, 1.2, rise * .18, 1.2, METAL);
  } else if (roof.kind === "chamfer") {
    // Vertical to about half height, then both sides lean in to a flat top.
    part(x, base, w * .88, rise * .48, d * .8, SLATE);
    part(x, base + rise * .48, w * .88, rise * .52, d * .8, SLATE, .59, .5);
    part(x, base + rise - .8, w * .36, .8, d * .4, METAL);
  } else {
    // A low block inset from both sides.
    part(x, base, w * .6, rise, d * .6, SLATE);
    part(x, base + rise - .8, w * .62, .8, d * .62, METAL);
  }
}
