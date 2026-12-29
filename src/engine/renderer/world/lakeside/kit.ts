// 月落长阶 as a stone town by a mountain lake: its own chunk, loaded by the
// world stage with the city (`?materials=0` keeps it out). See docs/LAKESIDE.md.
import type { City } from "../../../city/city";
import { furnisher, light, type Rooms } from "../keepsakes/kit";
import { LOOK_SLOTS, lookFromTheme, type LookSlot } from "../look";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { buildLakeside, type LakesideWorld } from "./build";
import { solidFS, solidVS } from "./shaders";
import { finish, sky } from "./skyShaders";
import { TERRACE } from "./terrace";
import { shoreFS } from "./townShaders";

export { PIXEL_MATRIX } from "../strokes/pixelGlyphs";
const { pixelGlyphs, furnish } = furnisher("shan", "paper");
export { pixelGlyphs };

/** Tangents to the moon from the camera's axis: over the lowest roof. */
const MOON = { x: .196, y: .2125 };

export const lakeside: Skin = {
  shaders: { sky, finish, solidVS, solidFS, shoreFS },
  look(theme) {
    const look = lookFromTheme(theme), len = Math.hypot(MOON.x, MOON.y, 1);
    const set = (slot: LookSlot, r: number, g: number, b: number) => look.palette.set([r, g, b], LOOK_SLOTS.indexOf(slot) * 3);
    set("accent", 1, .5, .16);
    set("cool", .3, .56, 1);
    set("skyTop", .0016, .0095, .029);
    set("skyUpper", .0024, .0135, .041);
    set("skyHorizon", .021, .056, .13);
    set("hazeTone", .02, .042, .09);
    set("waterDeep", .0027, .0155, .0385);
    look.moon.set([MOON.x / len, MOON.y / len, -1 / len]);
    return { ...look, moonHalo: .26, moonPhase: 1.02, stars: 1.25 };
  },
  base: (aspect) => aspect > 1.4 ? .7 : aspect > .9 ? .72 : .69,
  uniforms(gl, loc, world, ms) {
    light(gl, loc, world, ms);
    const { cx, focus, flues, homes, hush } = world as LakesideWorld;
    gl.uniform1f(loc("focus"), focus ?? -1);
    gl.uniform1f(loc("hush"), hush);
    gl.uniform2fv(loc("homes"), homes);
    gl.uniform3fv(loc("flues"), flues);
    // A narrow frame draws the ends of the terrace in towards the bench.
    gl.uniform2f(loc("stage"), cx, Math.min(1, .17 + .83 * reach(gl.drawingBufferWidth / gl.drawingBufferHeight) / TERRACE));
  },
};
/** Half of what a frame shape shows of the balustrade, in units. */
const reach = (aspect: number) => aspect > 1.4 ? TERRACE : aspect > .9 ? 135 : 129;

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null, rooms?: Rooms): World {
  const world = buildLakeside(city, units, pane);
  return furnish({ ...world, skin: lakeside }, pane, rooms, city.seed);
}
