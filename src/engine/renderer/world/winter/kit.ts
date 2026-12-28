// 雪岸夜车 in brick, stone and snow (`?materials=1`): its own chunk, loaded by
// the world stage only when the page asks for it. See docs/WINTER.md.
import type { City } from "../../../city/city";
import * as shaders from "../shaders";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { buildWinter, type WinterWorld } from "./build";
import { brickFS, riverFS, smokeSky, townFS, turnedVS } from "./shaders";

export { pixelGlyphs, PIXEL_MATRIX } from "../strokes/pixelGlyphs";

export const snowbound: Skin = {
  shaders: { ...shaders, solidVS: turnedVS, solidFS: brickFS, shoreFS: townFS, sky: smokeSky, finish: riverFS },
  uniforms(gl, loc, world) {
    gl.uniform1f(loc("focus"), world.focus ?? -1);
    gl.uniform3fv(loc("flues"), (world as WinterWorld).flues);
    gl.uniform2fv(loc("script"), (world as WinterWorld).script);
    gl.uniform1f(loc("middle"), world.cx);
    // The height of a pixel, for limbs that must not vanish.
    gl.uniform1f(loc("texel"), 2 / gl.drawingBufferHeight);
  },
};

/** `units` and `pane`: the pages the towers must carry and the window the
 *  camera starts from. */
export function snowboundWorld(city: City, units: readonly Unit[] = [], pane: string | null = null): World {
  return { ...buildWinter(city, units, pane), skin: snowbound };
}

export { snowboundWorld as dress };
