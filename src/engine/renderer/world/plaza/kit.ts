// 霓虹天轨 across a square in the rain (`?materials=1`): its own chunk, loaded
// by the world stage only when the page asks for it. See docs/NEON.md.
import type { City } from "../../../city/city";
import { LOOK_SLOTS, lookFromTheme, type LookSlot } from "../look";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { buildPlaza, type PlazaWorld } from "./build";
import { cityFS } from "./cityShaders";
import { solidFS, solidVS } from "./shaders";
import { finish, sky } from "./skyShaders";

export { pixelGlyphs, PIXEL_MATRIX } from "../strokes/pixelGlyphs";

export const plaza: Skin = {
  shaders: { sky, finish, solidVS, solidFS, shoreFS: cityFS },
  look(theme) {
    const look = lookFromTheme(theme);
    const set = (slot: LookSlot, r: number, g: number, b: number) => look.palette.set([r, g, b], LOOK_SLOTS.indexOf(slot) * 3);
    set("accent", 1, .16, .6);
    set("cool", .2, .5, 1);
    set("skyTop", .0022, .0026, .0145);
    set("skyUpper", .0072, .0066, .0315);
    set("skyHorizon", .019, .0155, .066);
    set("hazeTone", .0165, .0105, .042);
    set("waterDeep", .0032, .0036, .0105);
    return { ...look, moonHalo: 0, stars: .4 };
  },
  base: (aspect) => aspect > 1.4 ? .69 : aspect > .9 ? .71 : .7,
  uniforms(gl, loc, world) {
    const { cx, focus, hush } = world as PlazaWorld;
    gl.uniform1f(loc("focus"), focus ?? -1);
    gl.uniform1f(loc("hush"), hush);
    gl.uniform1f(loc("middle"), cx);
  },
};

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null): World {
  return { ...buildPlaza(city, units, pane), skin: plaza };
}
