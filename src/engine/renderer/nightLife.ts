// U19a · Night life on the far shore. Night photographs of real harbour
// cities (Hong Kong from the Peak, Pittsburgh's Point, Baltimore's Inner
// Harbor) share one signature the scene lacked: a bright, continuous string
// of street lamps and traffic along the waterline at the foot of the towers,
// each light throwing a long, broken streak down the water. The towers stop
// floating on a dark line and stand in a working city.
//
// Everything here is decorative light, never a window: it does not enter the
// FrameResult, the letter's brightness lead or the text reflection. It is a
// pure function of (seed, frame size, theme, show time), so seeking, frame
// export and recording match the screen. Lamps and their streaks under the
// message towers are quieter, so the mirrored letter stays clean.
import type { Theme } from "../themes/themes";
import { ART_DIRECTION } from "../themes/artDirection";
import { mulberry32 } from "../city/city";
import { waterDepth, waterShift, type WaterMotion } from "./water";
import { createCanvas, type CanvasLike } from "./canvasFactory";

export interface StreetLamp {
  x: number;
  rgb: string;
  /** peak alpha of the lamp head */
  alpha: number;
  /** 0..1 length of its water streak */
  streak: number;
  phase: number;
}
export interface TrafficCar {
  /** 0: headlights travelling right; 1: tail lights travelling left */
  lane: 0 | 1;
  offset: number;
  /** px per second */
  speed: number;
  alpha: number;
}
export interface NightLifePlan {
  key: string;
  lamps: StreetLamp[];
  cars: TrafficCar[];
  lampY: number;
  laneY: [number, number];
  dot: number;
  /** horizontal wrap span of the traffic loop */
  span: number;
  ext: number;
  /** screen x-range of the message towers (quieter light there) */
  keep: { min: number; max: number } | null;
  street: number;
  oldTown: boolean;
}

const SODIUM = "255,178,92";
const WARM_WHITE = "255,222,168";
const LED = "214,232,255";
const HEAD = "246,248,255";
const TAIL = "255,58,46";

/** Lamp colour mix per theme: modern cities mix sodium, warm-white and LED
 *  street lights; the old towns of the oil paintings burn gas-lamp gold. */
function lampColor(theme: Theme, r: number): string {
  const accent = ART_DIRECTION[theme.id].nightLife.accentRgb;
  switch (theme.id) {
    case "painted-night":
    case "starry-night":
      return r < 0.7 ? "255,196,104" : "255,214,140";
    case "minimal-noir":
      return r < 0.7 ? "190,190,190" : "232,232,232";
    case "neon-future":
      return r < 0.36 ? LED : r < 0.62 ? SODIUM : r < 0.8 ? accent : WARM_WHITE;
    case "moonlit-city":
      return r < 0.5 ? LED : r < 0.8 ? WARM_WHITE : SODIUM;
    default:
      return r < 0.55 ? SODIUM : r < 0.82 ? WARM_WHITE : LED;
  }
}

export function nightLifeKey(seed: number, W: number, H: number, horizon: number, theme: Theme, keep: { min: number; max: number } | null): string {
  return `${seed}|${W}x${H}|${horizon.toFixed(1)}|${theme.id}|${keep ? `${keep.min.toFixed(0)}-${keep.max.toFixed(0)}` : "-"}`;
}

/** The far-shore lamps and the traffic on the embankment road. All sizes
 *  are fractions of the frame height, so a cover, a phone and a 4K export
 *  have the same composition. */
export function planNightLife(seed: number, W: number, H: number, horizon: number, theme: Theme,
  keep: { min: number; max: number } | null): NightLifePlan {
  const life = ART_DIRECTION[theme.id].nightLife;
  const key = nightLifeKey(seed, W, H, horizon, theme, keep);
  const rand = mulberry32(`${seed}|u19a-night-life|${theme.id}|${Math.round((W / H) * 100)}`);
  const dot = Math.max(0.9, H * 0.0021);
  const ext = Math.max(40, W * 0.08);
  const lamps: StreetLamp[] = [];
  const cars: TrafficCar[] = [];
  const oldTown = theme.id === "painted-night" || theme.id === "starry-night";
  if (life.street > 0) {
    const spacing = H * (oldTown ? 0.042 : theme.id === "minimal-noir" ? 0.06 : 0.027);
    for (let x = -ext + rand() * spacing; x < W + ext; x += spacing * (0.7 + rand() * 0.6)) {
      lamps.push({
        x,
        rgb: lampColor(theme, rand()),
        alpha: life.street * (0.62 + 0.38 * rand()),
        streak: 0.35 + 0.65 * rand(),
        phase: rand() * Math.PI * 2,
      });
    }
  }
  const span = W + ext * 2;
  if (life.traffic > 0 && !oldTown) {
    const n = Math.max(4, Math.round(span / (H * 0.07)));
    for (let i = 0; i < n; i++) {
      const lane: 0 | 1 = rand() < 0.5 ? 0 : 1;
      cars.push({
        lane,
        offset: rand() * span,
        speed: H * (0.018 + 0.02 * rand()),
        alpha: life.traffic * (0.55 + 0.45 * rand()),
      });
    }
  }
  return {
    key, lamps, cars, dot, span, ext, keep, street: life.street, oldTown,
    lampY: horizon - H * 0.0068,
    laneY: [horizon - H * 0.0026, horizon - H * 0.0016],
  };
}

/** Seeded 0..1 per (lamp, dash): no RNG state, so any frame is exact. */
function fragment(seed: number, i: number): number {
  let x = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const quiet = (plan: NightLifePlan, x: number, k: number) =>
  plan.keep && x > plan.keep.min && x < plan.keep.max ? k : 1;

/** Car x at time t (closed form; wraps around the extended frame). */
export function carX(plan: NightLifePlan, car: TrafficCar, timeMs: number): number {
  const d = car.speed * timeMs / 1000;
  const p = car.lane === 0 ? car.offset + d : car.offset - d;
  return ((p % plan.span) + plan.span) % plan.span - plan.ext;
}

/** The lamp heads and their small halos never move: bake them once per
 *  plan into a thin strip (frame width + overscan, a few pixels tall), so
 *  the frame pays one blit for the whole waterfront. */
export interface LampStrip { canvas: CanvasLike; x0: number; y0: number }
export function paintLampStrip(plan: NightLifePlan, glow: (rgb: string) => unknown): LampStrip | null {
  if (!plan.lamps.length) return null;
  const d = plan.dot;
  const r = d * (plan.oldTown ? 4.2 : 3.4);
  const x0 = Math.floor(-plan.ext - r), y0 = Math.floor(plan.lampY - r - 1);
  const canvas = createCanvas(Math.ceil(plan.span + r * 2 + 2), Math.ceil(r * 2 + 3));
  const c: any = canvas.getContext("2d");
  if (!c) return null;
  if (typeof c.translate === "function") c.translate(-x0, -y0);
  c.globalCompositeOperation = "lighter";
  if (typeof c.drawImage === "function") {
    for (const l of plan.lamps) {
      c.globalAlpha = Math.min(1, l.alpha * 0.34 * quiet(plan, l.x, 0.6));
      c.drawImage(glow(l.rgb), l.x - r, plan.lampY - r, r * 2, r * 2);
    }
  }
  for (const l of plan.lamps) {
    c.globalAlpha = Math.min(1, l.alpha * quiet(plan, l.x, 0.7));
    c.fillStyle = `rgb(${l.rgb})`;
    c.fillRect(l.x - d / 2, plan.lampY - d / 2, d, d);
  }
  return { canvas, x0, y0 };
}

/** Lamp heads (the baked strip) and traffic, in the display layer — the
 *  same parallax as the towers, so they stay at the towers' feet. */
export function drawStreetLife(ctx: any, plan: NightLifePlan, strip: LampStrip | null, timeMs: number, quality: 0 | 1 | 2, level = 1): void {
  if (!strip && !plan.cars.length) return;
  const d = plan.dot;
  const prev = ctx.globalCompositeOperation ?? "source-over";
  ctx.globalCompositeOperation = "lighter";
  if (strip) {
    ctx.globalAlpha = Math.min(1, level);
    ctx.drawImage(strip.canvas, strip.x0, strip.y0);
  }
  if (quality < 2) {
    let style = "";
    for (const car of plan.cars) {
      const x = carX(plan, car, timeMs);
      const y = plan.laneY[car.lane];
      const head = car.lane === 0;
      const a = car.alpha * Math.min(1.2, level) * quiet(plan, x, 0.75);
      const rgb = head ? HEAD : TAIL;
      if (rgb !== style) { style = rgb; ctx.fillStyle = `rgb(${rgb})`; }
      // A short light trail behind the car, then the lamp pair itself.
      ctx.globalAlpha = Math.min(1, a * 0.3);
      const trail = d * 4.5;
      ctx.fillRect(head ? x - trail : x, y - d * 0.3, trail, d * 0.6);
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillRect(x - d * 0.55, y - d * 0.35, d * 0.7, d * 0.7);
      ctx.fillRect(x + d * 0.45, y - d * 0.35, d * 0.7, d * 0.7);
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = prev;
}

/** Each lamp's broken streak down the water: dashes that widen, sway with
 *  the shared wave field and fade with distance. Water layer, additive,
 *  after the reflection pass (behind the near shore). */
export function drawStreetStreaks(ctx: any, plan: NightLifePlan, motion: WaterMotion, squash: number, timeMs: number, H: number, level: number, [left, right]: readonly [number, number, number]): void {
  if (!plan.lamps.length) return;
  const d = plan.dot;
  const horizon = motion.horizon;
  const y0 = horizon + (horizon - plan.lampY) * squash + d * 0.5;
  const reach = Math.min(motion.band * 0.72, H * 0.16);
  const prev = ctx.globalCompositeOperation ?? "source-over";
  ctx.globalCompositeOperation = "lighter";
  let style = "";
  // The shore runs past the stage on both sides: skip dashes out of view.
  const dash = (alpha: number, x: number, y: number, w: number, h: number) => {
    if (x > right || x + w < left) return;
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, y, w, h);
  };
  for (const l of plan.lamps) {
    const len = reach * l.streak;
    const k = quiet(plan, l.x, 0.28) * level;
    if (style !== l.rgb) { style = l.rgb; ctx.fillStyle = `rgb(${l.rgb})`; }
    const seed = Math.round(l.x * 13.7) ^ Math.round(l.phase * 4096);
    // Near the shore the streak is almost unbroken: one rect, not a run of
    // touching dashes (it is the densest part, and every dash is a call).
    const near = len * 0.12;
    {
      const v = waterDepth(motion, y0);
      const crest = Math.sin(timeMs / 520 - y0 / H * 90 + l.phase);
      const w = d * (0.9 + 2.4 * v) * 0.92 * (0.8 + 0.3 * Math.max(0, crest));
      const sway = waterShift(motion, y0) + Math.sin(timeMs / 760 + y0 / H * 59 + l.phase) * d * 0.3;
      dash(Math.min(1, l.alpha * 0.66 * k * 0.93 * (0.68 + 0.32 * crest)), l.x - w / 2 + sway, y0, w, Math.max(0.6, near * 0.94));
    }
    let s = near;
    for (let i = 0; i < 32 && s < len; i++) {
      const y = y0 + s;
      const depth = s / len;
      const v = waterDepth(motion, y);
      // Farther out it breaks into wider, sparser wave crests.
      const frag = fragment(seed, i);
      const step = d * 1.3 * (1.1 + 1.3 * frag + 2.6 * v + 1.4 * depth);
      const fill = 0.34 + 0.42 * frag;
      const crest = Math.sin(timeMs / 520 - y / H * 90 + l.phase + i * 0.7);
      const w = d * (0.9 + 2.4 * v + 1.4 * depth) * (0.7 + 0.45 * frag) * (0.8 + 0.3 * Math.max(0, crest));
      const sway = waterShift(motion, y) + Math.sin(timeMs / 760 + y / H * 59 + l.phase) * d * (0.3 + 1.8 * depth);
      const a = Math.min(1, l.alpha * 0.66 * k * Math.pow(1 - depth, 1.2) * (0.68 + 0.32 * crest));
      // A dash this faint cannot move an 8-bit pixel; skip the draw call.
      if (a >= 1.5 / 255) dash(a, l.x - w / 2 + sway, y, w, Math.max(0.6, step * fill));
      s += step;
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = prev;
}
