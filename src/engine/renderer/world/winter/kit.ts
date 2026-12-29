// 雪岸夜车 in brick, stone and snow: its own chunk, loaded by the world stage
// with the city (`?materials=0` keeps it out). See docs/WINTER.md.
import type { City } from "../../../city/city";
import { furnisher, light, type Rooms } from "../keepsakes/kit";
import * as shaders from "../shaders";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { buildWinter, type WinterWorld } from "./build";
import { brickFS, riverFS, smokeSky, townFS, turnedVS } from "./shaders";

export { PIXEL_MATRIX } from "../strokes/pixelGlyphs";
const { pixelGlyphs, furnish } = furnisher("heart", "lightbox");
export { pixelGlyphs };

export const snowbound: Skin = {
  shaders: { ...shaders, solidVS: turnedVS, solidFS: brickFS, shoreFS: townFS, sky: smokeSky, finish: riverFS },
  uniforms(gl, loc, world, ms) {
    light(gl, loc, world, ms);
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

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null, rooms?: Rooms): World {
  const world = snowboundWorld(city, units, pane);
  return furnish(world, pane, rooms, city.seed);
}
