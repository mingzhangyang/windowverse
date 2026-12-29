import type { City } from "../../../city/city";
import { furnisher, light, type Rooms } from "../keepsakes/kit";
import { LOOK_SLOTS, lookFromTheme, type LookSlot } from "../look";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import type { World } from "../world";
import { boatAt, buildPort } from "./build";
import { sky, finish } from "./seaShaders";
import { solidVS, solidFS, shoreFS } from "./shaders";

export { PIXEL_MATRIX } from "../strokes/pixelGlyphs";
const { pixelGlyphs, furnish } = furnisher("year", "slate");
export { pixelGlyphs };

export const port: Skin = {
  shaders: { sky, finish, solidVS, solidFS, shoreFS },
  look(theme) {
    const look = lookFromTheme(theme);
    const set = (slot: LookSlot, r: number, g: number, b: number) => look.palette.set([r, g, b], LOOK_SLOTS.indexOf(slot) * 3);
    set("accent", 1, .48, .094);
    set("cool", .18, .56, 1);
    set("skyUpper", .0006, .0074, .0155);
    set("skyTop", .0006, .002, .007);
    set("skyHorizon", .013, .046, .07);
    set("hazeTone", .02, .048, .066);
    set("waterDeep", .001, .0074, .0132);
    return { ...look, moonHalo: look.moonHalo * .53, moonPhase: 0, stars: look.stars * 2 };
  },
  uniforms(gl, loc, world, ms) {
    light(gl, loc, world, ms);
    gl.uniform2f(loc("skiff"), ...boatAt(world.cx));
    gl.uniform1f(loc("focus"), world.focus ?? -1);
  },
};

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null, rooms?: Rooms): World {
  const world = buildPort(city, units, pane);
  return furnish({ ...world, skin: port }, pane, rooms, city.seed);
}
