// U19b · Light-first prototype — the look of a theme as light, not paint.
//
// The production renderer describes a theme with hundreds of tuned alphas
// (halo 0.38, spill 0.55, reflection 0.42 …) that each compensate for
// another. Here a theme is a handful of physical quantities: how much
// energy a letter pane, a room and a street lamp emit, which colour
// temperatures the city burns, how thick the air is, how rough the water
// is, and one exposure. Everything else (halo, wall spill, reflections,
// streaks, highlight roll-off) follows from those numbers.
import type { Theme } from "../../src/engine/themes/themes";
import { FACADE_DIRECTION } from "../../src/engine/themes/facadeDirection";

export type RGB = [number, number, number];

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function hexLinear(hex: string): RGB {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}
export function tripletLinear(rgb: string): RGB {
  const [r, g, b] = rgb.split(",").map((v) => Number(v.trim()) / 255);
  return [srgbToLinear(r ?? 0), srgbToLinear(g ?? 0), srgbToLinear(b ?? 0)];
}
/** Any CSS colour the engine uses for windows (#hex or rgb()/rgba()). */
export function cssLinear(css: string): RGB {
  if (css.startsWith("#")) return hexLinear(css);
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (m) return tripletLinear(m[1]!.split(",").slice(0, 3).join(","));
  return [1, 0.8, 0.6];
}

/** Black-body colour (Tanner Helland's fit), linear RGB, luminance ≈ 1. */
export function kelvin(k: number): RGB {
  const t = k / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c: RGB = [r, g, b].map((v) => srgbToLinear(Math.min(255, Math.max(0, v)) / 255)) as RGB;
  const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => v / Math.max(1e-4, lum)) as RGB;
}

export interface Look {
  /** One exposure for the whole frame (scene-linear → display). */
  exposure: number;
  /** Radiance of a fully lit letter pane. */
  textEnergy: number;
  /** Radiance of a typical lit room (mid-ground towers). */
  roomEnergy: number;
  /** Street lamps: radiance and the colour temperatures the city burns. */
  lampEnergy: number;
  lampKelvin: number[];
  lampSpacing: number;
  traffic: number;
  /** Moon disc radiance (its halo is the bloom of this energy). */
  moonEnergy: number;
  /** Skylight + moonlight falling on walls (as a fraction of the sky colour). */
  ambient: number;
  /** How strongly emitted light falls back on nearby walls and mullions. */
  spill: number;
  /** Crown floodlights: colour and strength. */
  crown: RGB;
  crownEnergy: number;
  /** Air: how much the far towers fade into the sky. */
  fog: number;
  /** Water: Fresnel scale, roughness (streak length) and ripple size. */
  reflect: number;
  rough: number;
  /** Bloom: how much of the light scatters in the lens and the air. */
  bloom: number;
  /** Grade: shadow tint (toward the sky's hue), vignette, grain. */
  shadowTint: RGB;
  vignette: number;
  grain: number;
}

const BASE: Omit<Look, "crown" | "crownEnergy" | "shadowTint" | "vignette" | "grain"> = {
  exposure: 1,
  textEnergy: 3.4,
  roomEnergy: 1.0,
  lampEnergy: 5,
  lampKelvin: [2000, 2000, 3000, 4200],
  lampSpacing: 0.024,
  traffic: 1,
  moonEnergy: 1.6,
  ambient: 1,
  spill: 1,
  fog: 1,
  reflect: 1,
  rough: 1,
  bloom: 1,
};

const OVERRIDES: Partial<Record<Theme["id"], Partial<Look>>> = {
  "midnight-gold": { lampKelvin: [2000, 2100, 2700, 3000] },
  "neon-future": { lampKelvin: [4500, 6500, 3000, 9000], roomEnergy: 0.8, rough: 1.15 },
  "moonlit-city": { lampKelvin: [3500, 4200, 5000], roomEnergy: 0.6, lampEnergy: 3.5, traffic: 0.6, moonEnergy: 1.9, fog: 1.2 },
  "harbor-lights": { lampKelvin: [2000, 2200, 3000], lampEnergy: 5.5, reflect: 1.2, rough: 1.1 },
  "winter-letter": { lampKelvin: [2700, 3000, 3500], roomEnergy: 0.9, traffic: 0.6 },
  "minimal-noir": { lampKelvin: [4000, 5000], roomEnergy: 0.5, lampEnergy: 2, traffic: 0, bloom: 0.6, lampSpacing: 0.06 },
};

export function lookFor(theme: Theme): Look {
  const fd = FACADE_DIRECTION[theme.id];
  const sky = hexLinear(theme.sky.upper);
  const skyLum = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2];
  return {
    ...BASE,
    crown: tripletLinear(fd.crown.rgb),
    crownEnergy: fd.crown.amount * 2.2,
    shadowTint: sky.map((v) => v / Math.max(1e-4, skyLum)) as RGB,
    vignette: theme.post.vignette,
    grain: theme.post.grain,
    bloom: theme.post.bloom,
    ...OVERRIDES[theme.id],
  };
}
