// 霓虹天轨 across a square in the rain: its own chunk, loaded by the world stage
// with the city (`?materials=0` keeps it out). See docs/NEON.md.
import type { City } from "../../../city/city";
import { furnisher, light, type Rooms } from "../keepsakes/kit";
import { LOOK_SLOTS, lookFromTheme, type LookSlot } from "../look";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { buildPlaza, type PlazaWorld } from "./build";
import { cityFS } from "./cityShaders";
import { solidFS, solidVS } from "./shaders";
import { finish, sky } from "./skyShaders";
import { DRAWN } from "./square";

export { PIXEL_MATRIX } from "../strokes/pixelGlyphs";
const { pixelGlyphs, furnish } = furnisher("katie", "neon");
export { pixelGlyphs };

export const plaza: Skin = {
  shaders: { sky, finish, solidVS, solidFS, shoreFS: cityFS },
  look(theme) {
    const look = lookFromTheme(theme);
    const set = (slot: LookSlot, r: number, g: number, b: number) => look.palette.set([r, g, b], LOOK_SLOTS.indexOf(slot) * 3);
    set("accent", 1, .16, .6);
    set("cool", .2, .5, 1);
    set("skyTop", .0032, .0038, .0225);
    set("skyUpper", .0098, .0088, .046);
    set("skyHorizon", .03, .022, .1);
    set("hazeTone", .024, .0145, .06);
    set("waterDeep", .0032, .0036, .0105);
    return { ...look, moonHalo: 0, stars: .4 };
  },
  base: (aspect) => aspect > 1.4 ? .69 : aspect > .9 ? .71 : .7,
  uniforms(gl, loc, world, ms) {
    light(gl, loc, world, ms);
    const { cx, focus, hush } = world as PlazaWorld;
    gl.uniform1f(loc("focus"), focus ?? -1);
    gl.uniform1f(loc("hush"), hush);
    gl.uniform1f(loc("middle"), cx);
    // A narrow frame draws the two rows of lanterns in, still clear of the writing.
    gl.uniform2f(loc("stage"), cx, gl.drawingBufferWidth > 1.4 * gl.drawingBufferHeight ? 1 : DRAWN);
  },
};

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null, rooms?: Rooms): World {
  const world = buildPlaza(city, units, pane);
  return furnish({ ...world, skin: plaza }, pane, rooms, city.seed);
}
