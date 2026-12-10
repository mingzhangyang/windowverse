// Weather system (spec §8.4). Weather is a DETERMINISTIC PARTICLE FIELD:
// the field is built once from the show seed, and every particle's screen
// position is a pure function of time — there is no accumulated simulation
// state, so seeking to time t always reproduces the same weather (the M2
// determinism contract extends to the sky).
//
// HARD RULE (§8.4): weather serves the mood and must never obscure the
// text. Two structural guarantees enforce this:
//  1. Particles falling over a display building are drawn at
//     DISPLAY_WEATHER_ALPHA of their normal alpha when their footprint
//     intersects a transformed display facade (rain also skips half).
//  2. Fog bands are capped at FOG_MAX_ALPHA. The halved foreground pass
//     sits over the structures, but before emissive windows/fireworks.
// weatherObscuration() exposes the worst-case effective alpha over the
// display region so tests can assert the guarantee numerically.

import { mulberry32 } from "../city/city";
import type { ThemeId } from "../config/showConfig";
import type { Bounds, CameraTransform } from "./camera";

export type WeatherKind = "clear" | "light-rain" | "heavy-rain" | "snow" | "fog";
export const WEATHER_KINDS: readonly WeatherKind[] = [
  "clear",
  "light-rain",
  "heavy-rain",
  "snow",
  "fog",
];
export function isWeatherKind(v: string): v is WeatherKind {
  return (WEATHER_KINDS as readonly string[]).includes(v);
}

/** Alpha multiplier for weather particles drawn over display buildings. */
export const DISPLAY_WEATHER_ALPHA = 0.35;
/** Hard cap for any single fog band's alpha. */
export const FOG_MAX_ALPHA = 0.16;

export type WeatherDepth = 0 | 1 | 2;
export interface WeatherParticle {
  /** Far, middle, near. Optional for manually constructed test fields. */
  depth?: WeatherDepth | undefined;
  /** normalized start position 0..1 */
  x: number;
  y: number;
  /** per-particle speed jitter 0..1 */
  speed: number;
  /** size jitter 0..1 */
  size: number;
  /** sway phase for snow */
  phase: number;
}

export interface FogBand {
  /** vertical center, fraction of viewport height */
  y: number;
  /** band thickness, fraction of viewport height */
  h: number;
  alpha: number;
  /** horizontal drift speed, fraction of width per second */
  drift: number;
}

export interface WeatherField {
  kind: WeatherKind;
  /** effective intensity 0..1 (config intensity scaled by quality) */
  intensity: number;
  particles: WeatherParticle[];
  fogBands: FogBand[];
}

const BASE_COUNTS: Record<WeatherKind, number> = {
  clear: 0,
  "light-rain": 110,
  "heavy-rain": 260,
  snow: 150,
  fog: 0,
};

/** Quality scaler hook (§14): lower quality levels thin the field out. */
export const QUALITY_COUNT_SCALE: readonly number[] = [1, 0.6, 0.3];

export function buildWeatherField(
  seed: number,
  kind: WeatherKind,
  intensity: number,
  quality: 0 | 1 | 2 = 0,
): WeatherField {
  const inten = Math.min(1, Math.max(0, intensity));
  const rnd = mulberry32(`${seed}|weather|${kind}`);
  const count = Math.round(
    BASE_COUNTS[kind] * (0.25 + 0.75 * inten) * QUALITY_COUNT_SCALE[quality]!,
  );
  const particles: WeatherParticle[] = [];
  for (let i = 0; i < count; i++) {
    particles.push({
      x: rnd(),
      y: rnd(),
      speed: rnd(),
      size: rnd(),
      phase: rnd() * Math.PI * 2,
      depth: (i % 3) as WeatherDepth,
    });
  }
  const fogBands: FogBand[] =
    kind === "fog"
      ? [
          { y: 0.52, h: 0.16, alpha: FOG_MAX_ALPHA * (0.4 + 0.6 * inten), drift: 0.006 },
          { y: 0.7, h: 0.2, alpha: FOG_MAX_ALPHA * 0.8 * (0.4 + 0.6 * inten), drift: -0.004 },
          { y: 0.86, h: 0.18, alpha: FOG_MAX_ALPHA * 0.6 * (0.4 + 0.6 * inten), drift: 0.003 },
        ]
      : [];
  return { kind, intensity: inten, particles, fogBands };
}

export interface ParticleScreen {
  depth?: WeatherDepth | undefined;
  x: number;
  y: number;
  /** streak length in px (rain); 0 for snow dots */
  len: number;
  /** dot radius in px (snow); 0 for rain */
  radius: number;
  alpha: number;
}

const mod = (v: number, n: number): number => ((v % n) + n) % n;

/** Divide the existing particle budget into three optical depths. */
export const WEATHER_DEPTHS = [
  { pace: .52, size: .48, opacity: .43, parallax: .12, stroke: .62 },
  { pace: .78, size: .76, opacity: .72, parallax: .42, stroke: .83 },
  { pace: 1, size: 1, opacity: 1, parallax: .8, stroke: 1 },
] as const;
interface WeatherStyle { pace: number; wind: number; opacity: number; }
export const WEATHER_STYLES: Readonly<Record<ThemeId, WeatherStyle>> = {
  "midnight-gold": { pace: .86, wind: .85, opacity: .91 },
  "neon-future": { pace: 1.10, wind: 1.12, opacity: .98 },
  "moonlit-city": { pace: .72, wind: .7, opacity: .82 },
  "winter-letter": { pace: .80, wind: .82, opacity: .93 },
  "harbor-lights": { pace: 1.04, wind: 1.18, opacity: .94 },
  "minimal-noir": { pace: .75, wind: .75, opacity: .70 },
  "painted-night": { pace: .82, wind: .80, opacity: .90 },
  "starry-night": { pace: .90, wind: 1.05, opacity: .88 },
};

/** Rain affects the same wave field in all reflection/emission passes. */
export function weatherWaveForce(field: WeatherField | null): number {
  return !field ? 0 : (field.kind === "heavy-rain" ? .82 : field.kind === "light-rain" ? .42 : 0) * field.intensity;
}

/** Closed-form particle motion. Far particles are occluded by the city. */
export function weatherParticlesAt(
  field: WeatherField, timeMs: number, W: number, H: number,
  style: WeatherStyle = { pace: 1, wind: 1, opacity: 1 },
  cam: Pick<CameraTransform, "panX" | "panY"> = { panX: 0, panY: 0 },
): ParticleScreen[] {
  const t = timeMs / 1000;
  const out: ParticleScreen[] = [];
  const rain = field.kind === "light-rain" || field.kind === "heavy-rain";
  if (!rain && field.kind !== "snow") return out;
  const heavy = field.kind === "heavy-rain";
  const density = .35 + .65 * field.intensity;
  for (const p of field.particles) {
    // Explicit hand-constructed fields retain the original footprint.
    const legacy = p.depth === undefined;
    const d = WEATHER_DEPTHS[p.depth ?? 2];
    const pace = legacy ? 1 : d.pace * style.pace;
    const wind = legacy ? 1 : style.wind;
    const size = legacy ? 1 : H / 540 * d.size;
    const opacity = legacy ? 1 : d.opacity * style.opacity;
    const shiftX = legacy ? 0 : cam.panX * d.parallax;
    const shiftY = legacy ? 0 : cam.panY * d.parallax;
    if (rain) {
      const fallRate = ((heavy ? .85 : .62) + p.speed * .45) * pace;
      const yy = mod(p.y + t * fallRate + shiftY, 1.12) - .06;
      const xx = mod(p.x + yy * .1 * wind + t * .012 * pace * wind + shiftX, 1.05) - .025;
      out.push({ x: xx * W, y: yy * H, len: (9 + p.size * 13) * (heavy ? 1.35 : 1) * size,
        radius: 0, alpha: (heavy ? .34 : .26) * density * opacity, depth: p.depth });
    } else {
      const fallRate = (.028 + p.speed * .05) * pace;
      const yy = mod(p.y + t * fallRate + shiftY, 1.08) - .04;
      const xx = mod(p.x + Math.sin(t * .5 * pace + p.phase) * .012 * wind + t * .004 * pace * wind + shiftX, 1.04) - .02;
      out.push({ x: xx * W, y: yy * H, len: 0, radius: (.9 + p.size * 1.9) * size,
        alpha: (.45 + p.size * .4) * density * opacity, depth: p.depth });
    }
  }
  return out;
}

/** Stroke width of a rain streak in px (both renderers). */
export function rainStrokeWidth(p: ParticleScreen, H: number): number {
  return p.depth === undefined ? 1 : Math.max(.55, H / 540 * WEATHER_DEPTHS[p.depth].stroke);
}

/** Does a particle's drawn footprint (half-width or radius plus an
 *  antialias fringe) touch one of the transformed message facades? Such
 *  particles are thinned (§8.4 rule 1). Shared by both renderers. */
export function particleOverDisplay(p: ParticleScreen, displayRects: readonly Bounds[], rain: boolean, H: number): boolean {
  const pad = (rain ? rainStrokeWidth(p, H) / 2 : p.radius) + 1;
  const minX = p.x - p.len * .1 - pad, maxX = p.x + pad;
  const minY = p.y - pad, maxY = p.y + p.len + pad;
  return displayRects.some(r => minX <= r.maxX && maxX >= r.minX && minY <= r.maxY && maxY >= r.minY);
}

/**
 * Worst-case effective weather alpha over the display region, given the
 * structural caps. Tests assert this stays low enough that text luminance
 * survives (alpha a over text reduces its contrast by at most ~a against a
 * dark veil; rain/snow particles additionally cover only a tiny fraction
 * of any window at any instant).
 */
export function weatherObscuration(field: WeatherField): number {
  if (field.kind === "fog") {
    const band = Math.max(0, ...field.fogBands.map((b) => b.alpha));
    return band * 0.5; // over-buildings fog pass is halved
  }
  if (field.kind === "clear" || field.particles.length === 0) return 0;
  // Peak single-particle alpha, capped over display buildings.
  const base = field.kind === "snow" ? 0.85 : field.kind === "heavy-rain" ? 0.34 : 0.26;
  return base * DISPLAY_WEATHER_ALPHA;
}

/** Resolve the effective weather: an explicit config weather wins; the
 *  config value "auto" alone defers to the theme's default weather
 *  (§9: weather is part of a theme). Explicit clear wins at any intensity. */
export function resolveWeather(
  cfgWeather: { kind: string; intensity: number },
  themeWeather: { kind: WeatherKind; intensity: number },
): { kind: WeatherKind; intensity: number } {
  if (isWeatherKind(cfgWeather.kind)) {
    return { kind: cfgWeather.kind, intensity: cfgWeather.intensity };
  }
  return { ...themeWeather };
}
