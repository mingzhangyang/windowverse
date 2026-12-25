import type { Theme } from "../themes/themes";

interface WaterProfile { roughness: number; speed: number; decay: number; surface: number; }
export const WATER_PROFILES: Readonly<Record<Theme["id"], WaterProfile>> = {
  "midnight-gold": { roughness: .72, speed: .66, decay: .68, surface: .65 },
  "neon-future": { roughness: 1, speed: .94, decay: .76, surface: .83 },
  "moonlit-city": { roughness: .48, speed: .50, decay: .70, surface: .52 },
  "winter-letter": { roughness: .38, speed: .44, decay: .74, surface: .44 },
  "harbor-lights": { roughness: .91, speed: .79, decay: .65, surface: .90 },
  "minimal-noir": { roughness: .26, speed: .35, decay: .82, surface: .30 },
  "painted-night": { roughness: .64, speed: .40, decay: .70, surface: .78 },
  "starry-night": { roughness: .80, speed: .52, decay: .62, surface: .86 },
};

const WATER_STEPS = 32;
const waterClamp01 = (v: number) => Math.max(0, Math.min(1, v));
export interface WaterMotion { horizon: number; band: number; height: number; profile: WaterProfile; shifts: Float32Array; }

/** A shared water-height field. Frequency falls and amplitude grows toward
 * the viewer; the waves are not aligned to facade columns or screen pixels.
 * A bounded 33-sample table is rebuilt from absolute time, never integrated. */
export function waterMotion(theme: Theme, seedPhase: number, H: number, horizon: number, timeMs: number, forcing = 0): WaterMotion {
  const p = WATER_PROFILES[theme.id], shifts = new Float32Array(WATER_STEPS + 1);
  const rain = waterClamp01(forcing);
  const roughness = p.roughness + (1 - p.roughness) * rain;
  const t = timeMs * .001 * p.speed * (1 + .55 * rain);
  for (let i = 0; i <= WATER_STEPS; i++) {
    const d = i / WATER_STEPS;
    const phase = 10.8 * Math.log1p(4.5 * d);
    const wave = .70 * Math.sin(phase - 1.35 * t + seedPhase)
      + .30 * Math.sin(phase * 1.71 + .83 * t + seedPhase * 1.63);
    shifts[i] = H * .018 * roughness * d * (.32 + .68 * d) * wave;
  }
  return { horizon, band: Math.max(1, H - horizon), height: H, profile: p, shifts };
}
export function waterDepth(m: WaterMotion, y: number): number { return waterClamp01((y - m.horizon) / m.band); }
export function waterShift(m: WaterMotion, y: number): number {
  const v = waterDepth(m, y) * WATER_STEPS, i = Math.min(WATER_STEPS - 1, Math.floor(v));
  return m.shifts[i]! + (m.shifts[i + 1]! - m.shifts[i]!) * (v - i);
}

export interface ReflectionBand { start: number; end: number; dx: number; alpha: number; }
/** One weak undistorted base plus a small bounded number of nonuniform
 * depth bands. Band interiors sample the continuous wave field; registered
 * facade emissions use these exact strip translations.
 * Last band covers the complete reflected source, including camera overscan. */
export function reflectionBands(m: WaterMotion, squash: number, quality: 0 | 1 | 2): ReflectionBand[] {
  const cuts = quality === 0 ? [0,.045,.13,.25,.42,.65,1] : [0,.09,.29,.60,1];
  const extent = Math.max(m.band, m.horizon * squash + 2);
  return cuts.slice(0, -1).map((lo, i) => {
    const hi = cuts[i + 1]!, d = (lo + hi) / 2;
    const start = lo * m.band, end = hi === 1 ? extent : hi * m.band;
    return { start, end, dx: waterShift(m, m.horizon + d * m.band), alpha: .38 * (1 - m.profile.decay * .58 * d) };
  });
}

/** Transport one registered emission through the same clipped strips as the
 * architecture. A contained primitive is painted once; a crossing primitive
 * is replayed only in intersecting strips, retaining its original sampling
 * and alpha. The outer strips extend for halo/overscan, not interior seams.
 * Only a genuinely clipped invocation supplies lo/hi to the painter. */
export function paintReflectionSlices(
  ctx: Pick<CanvasRenderingContext2D, "save" | "restore" | "beginPath" | "rect" | "clip">,
  bands: readonly ReflectionBand[], horizon: number, width: number,
  y: number, height: number, paint: (dx: number, lo?: number, hi?: number) => void,
): void {
  if (!bands.length) { paint(0); return; }
  const bottom = y + height;
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]!;
    const lo = i === 0 ? Math.min(y - 1, horizon + band.start) : horizon + band.start;
    const hi = i === bands.length - 1 ? Math.max(bottom + 1, horizon + band.end) : horizon + band.end;
    if (bottom <= lo || y >= hi) continue;
    if (y >= lo && bottom <= hi) { paint(band.dx); return; }
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(-width, lo, width * 3, hi - lo);
      ctx.clip();
      paint(band.dx, lo, hi);
    } finally { ctx.restore(); }
  }
}

/** The same transport for one plain rectangle. Cutting it at the band edges
 * covers what clipping it there would, without a clip per ambient window:
 * a busy city has hundreds of them on the seams in every frame. */
export function paintPaneSlices(
  bands: readonly ReflectionBand[], horizon: number, y: number, height: number,
  paint: (dx: number, y: number, height: number) => void,
): void {
  if (!bands.length) { paint(0, y, height); return; }
  const bottom = y + height;
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]!;
    const lo = i === 0 ? y : Math.max(y, horizon + band.start);
    const hi = i === bands.length - 1 ? bottom : Math.min(bottom, horizon + band.end);
    if (hi > lo) paint(band.dx, lo, hi - lo);
  }
}

/** Distance-dependent transparency of the water itself, independent of
 * calibrated emission alpha (the reflection regression contract). */
export function waterVeil(theme: Theme, depth: number): number {
  return WATER_PROFILES[theme.id].decay * Math.pow(waterClamp01(depth), 1.45);
}

/** Irregular specular fragments with perspective spacing; no full-width
 * periodic scanlines. Hash is integer and independent of the city RNG. */
function waterHash(n: number): number {
  let x = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
}
export function paintWaterSurface(ctx: CanvasRenderingContext2D, m: WaterMotion, W: number, seed: number, timeMs: number, raining: boolean, rgb: string, detail: number): void {
  const n = raining ? 16 : 12;
  // Floor at two 8-bit alpha steps: below ~1/255 Skia quantises the fill to zero and
  // low-detail themes (minimal-noir) would paint no surface at all.
  const alpha = Math.max(2 / 255, (raining ? .095 : .07) * detail * m.profile.surface);
  ctx.fillStyle = `rgba(${rgb},${alpha})`;
  for (let i = 0; i < n; i++) {
    const k = seed ^ Math.imul(i + 1, 104729);
    const d = Math.pow((i + .15 + .70 * waterHash(k)) / n, 1.65);
    const width = W * (.012 + .083 * waterHash(k ^ 173)) * (.33 + d * 1.42);
    const y = m.horizon + m.band * d;
    const x = (W - width) * waterHash(k ^ 307) + waterShift(m, y) * .65;
    const drift = Math.sin(timeMs * .00083 * m.profile.speed + waterHash(k ^ 541) * 6.28) * m.band * .008 * d;
    const h = Math.max(.5, m.height * (.00045 + d * .0011));
    ctx.fillRect(x, y + drift, width, h);
  }
}

/** The moon stays fixed in screen space as the shoreline pans. Break its
 * silver path into narrow crests that widen toward the viewer. */
export function paintMoonPath(ctx: CanvasRenderingContext2D, motion: WaterMotion, x: number, radius: number, ms: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#b8dafa";
  const count = Math.max(12, Math.min(60, Math.round(motion.band * 0.32)));
  for (let i = 0; i < count; i++) {
    const z = (i + 0.5 + 0.26 * Math.sin(i * 7.9 + ms * 0.001)) / count;
    const y = motion.horizon + motion.band * z;
    const axis = x + waterShift(motion, y);
    const spread = radius * (0.22 + z * 0.55);
    for (let j = -1; j <= 1; j++) {
      const phase = i * 17.2 + j * 4.7;
      const crest = Math.sin(phase + ms * 0.0016);
      const length = spread * (0.37 + 0.24 * Math.cos(phase * 2.7));
      const dx = spread * (j * 0.56 + 0.34 * Math.sin(phase * 0.74));
      ctx.globalAlpha = (0.14 + 0.12 * crest) * (1 - 0.58 * Math.abs(j)) * Math.sin(Math.PI * z);
      ctx.fillRect(axis + dx - length / 2, y, length, Math.max(0.7, motion.height * (0.001 + z * 0.0016)));
    }
  }
  ctx.restore();
}
