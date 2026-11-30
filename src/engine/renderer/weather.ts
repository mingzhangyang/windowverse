// Weather system (spec §8.4). Weather is a DETERMINISTIC PARTICLE FIELD:
// the field is built once from the show seed, and every particle's screen
// position is a pure function of time — there is no accumulated simulation
// state, so seeking to time t always reproduces the same weather (the M2
// determinism contract extends to the sky).
//
// HARD RULE (§8.4): weather serves the mood and must never obscure the
// text. Two structural guarantees enforce this:
//  1. Particles falling over a display building are drawn at
//     DISPLAY_WEATHER_ALPHA of their normal alpha (and every other one is
//     skipped outright) — see CanvasRenderer.drawWeather.
//  2. Fog bands are capped at FOG_MAX_ALPHA and sit mostly behind the
//     buildings; the over-buildings pass is halved again.
// weatherObscuration() exposes the worst-case effective alpha over the
// display region so tests can assert the guarantee numerically.

import { mulberry32 } from "../city/city";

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

export interface WeatherParticle {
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
  x: number;
  y: number;
  /** streak length in px (rain); 0 for snow dots */
  len: number;
  /** dot radius in px (snow); 0 for rain */
  radius: number;
  alpha: number;
}

const mod = (v: number, n: number): number => ((v % n) + n) % n;

/**
 * Screen positions of every particle at timeMs. Pure: same field + same t
 * → identical output; no hidden state.
 */
export function weatherParticlesAt(
  field: WeatherField,
  timeMs: number,
  W: number,
  H: number,
): ParticleScreen[] {
  const t = timeMs / 1000;
  const out: ParticleScreen[] = [];
  if (field.kind === "light-rain" || field.kind === "heavy-rain") {
    const heavy = field.kind === "heavy-rain";
    const slant = 0.1; // x drift per unit of fall (wind)
    for (const p of field.particles) {
      const fallRate = (heavy ? 0.85 : 0.62) + p.speed * 0.45; // heights / sec
      const yy = mod(p.y + t * fallRate, 1.12) - 0.06;
      const xx = mod(p.x + yy * slant + t * 0.012, 1.05) - 0.025;
      out.push({
        x: xx * W,
        y: yy * H,
        len: (9 + p.size * 13) * (heavy ? 1.35 : 1),
        radius: 0,
        alpha: (heavy ? 0.34 : 0.26) * (0.35 + 0.65 * field.intensity),
      });
    }
  } else if (field.kind === "snow") {
    for (const p of field.particles) {
      const fallRate = 0.028 + p.speed * 0.05; // heights / sec — slow drift
      const yy = mod(p.y + t * fallRate, 1.08) - 0.04;
      const xx = mod(p.x + Math.sin(t * 0.5 + p.phase) * 0.012 + t * 0.004, 1.04) - 0.02;
      out.push({
        x: xx * W,
        y: yy * H,
        len: 0,
        radius: 0.9 + p.size * 1.9,
        alpha: (0.45 + p.size * 0.4) * (0.35 + 0.65 * field.intensity),
      });
    }
  }
  return out;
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
 *  config value "auto" (or clear at zero intensity, the pre-M3 default)
 *  defers to the theme's default weather (§9: weather is part of a theme). */
export function resolveWeather(
  cfgWeather: { kind: string; intensity: number },
  themeWeather: { kind: WeatherKind; intensity: number },
): { kind: WeatherKind; intensity: number } {
  if (isWeatherKind(cfgWeather.kind) && !(cfgWeather.kind === "clear" && cfgWeather.intensity === 0)) {
    return { kind: cfgWeather.kind, intensity: cfgWeather.intensity };
  }
  if (cfgWeather.kind === "clear" && cfgWeather.intensity > 0) {
    return { kind: "clear", intensity: cfgWeather.intensity };
  }
  return { ...themeWeather };
}
