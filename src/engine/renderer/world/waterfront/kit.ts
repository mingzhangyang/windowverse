// The residential waterfront of 鎏金水岸: its own chunk, loaded by the world
// stage only for a letter in that city. See docs/WATERFRONT.md.
import type { City } from "../../../city/city";
import { furnisher, light, type Rooms } from "../keepsakes/kit";
import { LOOK_SLOTS, type LookSlot } from "../look";
import type { Skin } from "../skin";
import { stride, type World } from "../world";
import { buildWaterfront, ferryDepth, ferryOffsetAt, ferryStart } from "./build";
import type { Unit } from "../strokes/grid";
import * as shaders from "./shaders";

export { PIXEL_MATRIX } from "../strokes/pixelGlyphs";
const { pixelGlyphs, furnish } = furnisher("birthday", "paint");
export { pixelGlyphs };

/** Linear light, measured from the reference picture and undone through the
 *  composite's tone curve and vignette. */
const palette: Record<LookSlot, readonly [number, number, number]> = {
  accent: [1, .5, .14],
  cool: [.42, .56, .82],
  wallTone: [.0165, .02, .0285],
  stoneTone: [.084, .064, .058],
  skyTop: [.032, .077, .181],
  skyUpper: [.058, .098, .203],
  skyHorizon: [.07, .104, .192],
  hazeTone: [.0535, .083, .152],
  // No moon in this sky; the slot holds the sunset.
  moonTone: [.36, .185, .225],
  waterDeep: [.0215, .035, .06],
  waterSheen: [.04, .06, .1],
  warmRoom: [1, .46, .12],
};

export const residential: Skin = {
  shaders,
  look: () => ({
    palette: new Float32Array(LOOK_SLOTS.flatMap((k) => palette[k])),
    moon: new Float32Array([0, 0, -1, 0]), moonHalo: 0, moonPhase: 0, stars: 0,
  }),
  // Room for gardens and river below the towers, more of it in tall frames.
  base: (aspect) => aspect >= 1.24 ? .774 : aspect < .75 ? .65 : .71,
  drift: .26,
  uniforms(gl, loc, world, ms) {
    const { cx, focus } = world;
    const offset = ferryOffsetAt(ms);
    light(gl, loc, world, ms);
    gl.uniform1f(loc("ferryOffset"), offset);
    gl.uniform1f(loc("texel"), 2 / gl.drawingBufferHeight);
    gl.uniform1f(loc("focus"), focus ?? -1);
    gl.uniform3f(loc("riverfront"), cx + ferryStart + offset, ferryDepth, cx);
  },
};

/** `units` and `pane`: the pages the towers must carry and the window the
 *  camera starts from. Without them every authored window is built. */
export function residentialWorld(city: City, units: readonly Unit[] = [], pane: string | null = null): World {
  return buildWaterfront(city, residential, stride, units, pane);
}

export function dress(city: City, units: readonly Unit[] = [], pane: string | null = null, rooms?: Rooms): World {
  const world = residentialWorld(city, units, pane);
  return furnish(world, pane, rooms, city.seed);
}
