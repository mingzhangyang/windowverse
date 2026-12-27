// 雪岸夜车 in brick, stone and snow (`?materials=1`): its own chunk, loaded by
// the world stage only when the page asks for it. See docs/WINTER.md.
import type { City } from "../../../city/city";
import * as shaders from "../shaders";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { buildWinter, type WinterWorld } from "./build";
import { brickFS, smokeSky } from "./shaders";

export { pixelGlyphs, PIXEL_MATRIX } from "../strokes/pixelGlyphs";

export const snowbound: Skin = {
  shaders: { ...shaders, solidFS: brickFS, sky: smokeSky },
  uniforms(gl, loc, world) {
    gl.uniform1f(loc("focus"), world.focus ?? -1);
    gl.uniform3fv(loc("flues"), (world as WinterWorld).flues);
  },
};

/** `units` and `pane`: the pages the towers must carry and the window the
 *  camera starts from. */
export function snowboundWorld(city: City, units: readonly Unit[] = [], pane: string | null = null): World {
  return { ...buildWinter(city, units, pane), skin: snowbound };
}

export { snowboundWorld as dress };
