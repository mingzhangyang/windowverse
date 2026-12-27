// U26f · Colours come from the theme, not the shaders.
//
// The shaders keep art-direction gains (how bright a rim is, how far haze
// reaches); every hue is a uniform computed here from the production Theme
// that cityFromBlueprint returns, including the blueprint's sky and haze
// overrides. Only 午夜鎏金 is reviewed in phase 1, but any theme yields a
// complete palette. Values are linear RGB.
import type { Theme } from "../../themes/themes";

export const LOOK_SLOTS = [
  "accent", "cool", "wallTone", "stoneTone", "skyTop", "skyUpper", "skyHorizon",
  "hazeTone", "moonTone", "waterDeep", "waterSheen", "warmRoom",
] as const;
export type LookSlot = (typeof LOOK_SLOTS)[number];

export interface Look {
  /** LOOK_SLOTS.length linear RGB triplets, for `uniform vec3 look[]`. */
  palette: Float32Array;
  /** Unit direction to the moon and its angular radius (tangent). */
  moon: Float32Array;
  /** Moon halo strength and star visibility, 0–1. */
  moonHalo: number;
  stars: number;
  /** Angle between the sun and the viewer seen from the moon: 0 is full. */
  moonPhase: number;
}

/** Where the moon hangs, as tangents from the fixed camera's axis. One
 *  direction for every frame: above and right of the message towers, inside
 *  the 16:9, 1:1, 9:16 and 4:5 shots of camera.ts. */
const MOON_AT = { x: 0.235, y: 0.325, radius: 0.021 };

export function linear(color: string): [number, number, number] {
  const rgb = color.startsWith("#")
    ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    : color.replace(/[^\d,.]/g, "").split(",").slice(0, 3).map(Number);
  if (rgb.length !== 3 || rgb.some((v) => !(v >= 0 && v <= 255))) throw RangeError(`颜色无效：${color}`);
  return rgb.map((v) => (v / 255) ** 2.2) as [number, number, number];
}
const scale = (c: number[], k: number) => c.map((v) => v * k);
/** Keep the hue, raise saturation: normalise to the brightest channel. */
function hue(c: number[], power: number): number[] {
  const m = Math.max(...c, 1e-6);
  return c.map((v) => (v / m) ** power);
}

export function lookFromTheme(theme: Theme, waterfront = false): Look {
  const warm = theme.ambientPalette.map(linear);
  const mean = [0, 1, 2].map((k) => warm.reduce((s, c) => s + c[k]!, 0) / warm.length);
  const slots: Record<LookSlot, number[]> = {
    accent: hue(linear(theme.glowColor), 1.5),
    cool: hue(linear(theme.materials.glass.glass), 1.6),
    wallTone: scale(linear(theme.materials.glass.bottom), 1.25),
    stoneTone: scale(linear(theme.materials.concrete.bottom), 3),
    skyTop: linear(theme.sky.top),
    skyUpper: linear(theme.sky.upper),
    skyHorizon: linear(theme.sky.horizon),
    hazeTone: scale(linear(theme.haze.rgb), theme.haze.alpha * 2.8),
    moonTone: scale(linear(theme.moon.color), theme.moon.visible ? 2.3 : 0),
    waterDeep: linear(theme.water.bottom),
    waterSheen: scale(linear(theme.water.top), 2),
    warmRoom: scale(hue(mean, 1), 1.15),
  };
  if (waterfront) {
    slots.skyTop = linear("#21335b");
    slots.skyUpper = linear("#3b557c");
    slots.skyHorizon = linear("#747fa1");
    slots.hazeTone = linear("#415d81");
    slots.wallTone = linear("#1c2332");
    slots.stoneTone = linear("#3d393d");
    slots.waterDeep = linear("#14223b");
    slots.waterSheen = linear("#344a66");
    slots.accent = linear("#ffb564");
    slots.warmRoom = linear("#ffb865");
    slots.cool = linear("#829bcd");
  }
  if (theme.id === "winter-letter") {
    // The winter horizon keeps a narrow warm band under diffuse cloud.
    // Use the sky as the source for both aerial perspective and snow light.
    slots.skyTop = scale(slots.skyTop, .47);
    slots.skyUpper = scale(slots.skyUpper, .74);
    slots.skyHorizon = slots.skyHorizon.map((v, i) => v * .3 + slots.skyUpper[i]! * 1.4);
    slots.hazeTone = slots.skyUpper.map((v, i) => v * .86 + slots.hazeTone[i]! * .14);
    slots.cool = hue(linear(theme.sky.upper), 1.09);
    slots.stoneTone = linear(theme.materials.glass.top);
    slots.waterSheen = scale(slots.waterSheen, .54);
  }
  if (theme.id === "harbor-lights") {
    slots.skyUpper = scale(slots.skyUpper, .52);
    slots.skyHorizon = scale(slots.skyHorizon, .64);
    slots.hazeTone = scale(slots.skyHorizon, .33);
    slots.waterSheen = scale(slots.waterSheen, .58);
  }
  if (theme.id === "minimal-noir") {
    // The 2D noir is a grey fog under a black sky: the horizon holds the
    // only light, and the water barely repeats it.
    slots.skyTop = [.002, .002, .0022];
    slots.skyUpper = [.0075, .0075, .0082];
    slots.skyHorizon = [.034, .034, .037];
    slots.hazeTone = [.012, .012, .013];
    slots.waterSheen = scale(slots.waterSheen, .5);
  }
  if (theme.id === "moonlit-city") {
    // Dark glass, as in 2D: the facades catch less of the sky and the
    // river keeps its text reflection rather than a field of glints.
    slots.cool = scale(slots.cool, .72);
    slots.waterSheen = scale(slots.waterSheen, .6);
  }
  // The 2D shot hangs the moon right of the stairs, above their
  // upper courses, inside the portrait frame as well as the wide one.
  const moon = theme.id === "harbor-lights" ? { x: -.235, y: .248 }
    : theme.id === "moonlit-city" ? { x: .215, y: .235 } : MOON_AT;
  const len = Math.hypot(moon.x, moon.y, 1);
  return {
    palette: new Float32Array(LOOK_SLOTS.flatMap((k) => slots[k])),
    moon: new Float32Array([moon.x / len, moon.y / len, -1 / len, !waterfront && theme.moon.visible ? MOON_AT.radius * theme.moon.radius : 0]),
    moonHalo: !waterfront && theme.moon.visible ? theme.moon.haloAlpha / (theme.id === "harbor-lights" ? 1.05 : 0.35) : 0,
    moonPhase: Math.PI * Math.min(1, Math.max(0, theme.moon.phase)),
    stars: waterfront ? 0 : Math.min(1, theme.stars.maxAlpha / 0.75) * (theme.id === "minimal-noir" ? .3 : 1),
  };
}

/** `#define accent look[0]` … for the shader prelude. */
export const lookDefines = LOOK_SLOTS.map((k, i) => `#define ${k} look[${i}]\n`).join("");
