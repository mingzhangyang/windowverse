// 雪岸夜车 in brick, stone and snow: its own chunk, loaded by the world stage
// with the city (`?materials=0` keeps it out). See docs/WINTER.md.
import type { City } from "../../../city/city";
import { hang, light, type Rooms } from "../keepsakes/kit";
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
    light(gl, loc, world);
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
  return { ...world, keepsakes: hang(world, pane, rooms, city.seed, "heart") };
}
