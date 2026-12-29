// 静夜留白 in a dark lake: its own chunk, loaded by the world stage with the
// city (`?materials=0` keeps it out). See docs/NOIR.md.
import type { City } from "../../../city/city";
import { furnisher, light, type Rooms } from "../keepsakes/kit";
import { cityFraming, DISTANCE, EYE_Y } from "../camera";
import { LOOK_SLOTS, lookFromTheme, type LookSlot } from "../look";
import type { Skin } from "../skin";
import type { Unit } from "../strokes/grid";
import { waterY, type World } from "../world";
import { buildStill } from "./build";
import { shoreFS } from "./landShaders";
import { solidFS, solidVS } from "./shaders";
import { finish, sky } from "./skyShaders";

export { PIXEL_MATRIX } from "../strokes/pixelGlyphs";
const { pixelGlyphs, furnish } = furnisher("yi", "paper");
export { pixelGlyphs };

const wide = (aspect: number) => aspect > 1.24;

/** Where the paper boat floats, in open water clear of the letter's double. It
 *  is placed in the picture, not on the lake, so that every frame shape has it. */
export function mooring(world: World, aspect: number): readonly [x: number, z: number] {
  const { span, base } = cityFraming(world, aspect);
  // Below the doubles in a tall frame; beside them in one that ends too soon.
  const [side, low] = wide(aspect) ? [.565, .60] : aspect > .7 ? [.85, .74] : [.42, .82];
  const down = low * (1 - base) * span / aspect;
  const drop = EYE_Y - waterY, away = 1 / (1 / DISTANCE + down / (drop * DISTANCE));
  return [world.cx - side * span / 2 * away / DISTANCE, world.plane + DISTANCE - away];
}

export const still: Skin = {
  shaders: { sky, finish, solidVS, solidFS, shoreFS },
  look(theme) {
    const look = lookFromTheme(theme);
    const set = (slot: LookSlot, r: number, g: number, b: number) => look.palette.set([r, g, b], LOOK_SLOTS.indexOf(slot) * 3);
    set("skyTop", .0011, .0012, .0014);
    set("skyHorizon", .046, .048, .051);
    set("hazeTone", .02, .021, .022);
    set("waterDeep", .0007, .0008, .001);
    return look;
  },
  base: (aspect) => aspect > 1.4 ? .705 : aspect > .9 ? .715 : aspect > .7 ? .705 : .69,
  uniforms(gl, loc, world, ms) {
    light(gl, loc, world, ms);
    const w = gl.drawingBufferWidth, aspect = w / gl.drawingBufferHeight, narrow = +!wide(aspect);
    gl.uniform1f(loc("focus"), world.focus ?? -1);
    if (narrow) gl.uniform4f(loc("lamp"), .155, .08, .25, .16); else gl.uniform4f(loc("lamp"), .37, .075, .27, .125);
    gl.uniform4f(loc("stage"), world.cx, narrow, 2 / w, ms * .001);
    gl.uniform2f(loc("boat"), ...mooring(world, aspect));
  },
};

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null, rooms?: Rooms): World {
  const world = buildStill(city, units, pane);
  return furnish({ ...world, skin: still }, pane, rooms, city.seed);
}
