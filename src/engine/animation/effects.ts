// Unified animation effects (spec §7). ONE interface for every effect —
// an effect is a pure function (windowContext, phaseProgress, timeMs) ->
// { m, color? } where `m` multiplies the window's glyph brightness.
// No per-effect render logic exists anywhere else; the animator (animator.ts)
// is the single consumer.
//
// Threshold model: enter/exit effects assign each window a start delay in
// [0, 0.78] derived from its context (height, column, random, radial
// distance, reading order, building). Local progress is then eased, which
// makes every threshold effect monotonic in phase progress by construction.
//
// Flash safety (§7): the only time-driven hold oscillation is twinkle at
// a period safe even at 4x; progress-driven holds are guarded against
// their effective wall-clock duration by safeHoldEffect.

export interface WindowContext {
  /** facade key `${buildingId}:${row}:${col}` */
  key: string;
  buildingId: string;
  /** index of the building among the unit's display buildings, 0-based */
  buildingIndex: number;
  /** buildingIndex normalized to 0..1 (0 when there is a single building) */
  buildingNorm: number;
  row: number;
  col: number;
  /** glyph-space coords: logical facade column / row of this window */
  gx: number;
  gy: number;
  /** glyph-space normalized coords, 0..1; nx left->right, ny top->bottom */
  nx: number;
  ny: number;
  /** radial distance from the glyph-space center, 0..1 (0 = center) */
  dist: number;
  /** reading-order position 0..1 (row-major over glyph space) */
  order: number;
  /** seeded per-window random in [0,1), stable for a given show seed */
  rand: number;
  /** the glyph brightness (0..1) this window carries before effects */
  lit: number;
}

export interface EffectOutput {
  m: number;
  color?: string;
}
export type EffectFn = (ctx: WindowContext, progress: number, timeMs: number) => EffectOutput;

export const MAX_FLASH_HZ = 3;
export const MAX_PLAYBACK_SPEED = 4;
export const TWINKLE_PERIOD_MS = 1500;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number): number =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

/** Deterministic per-window random from show seed + facade key. */
export function windowRand(seed: number, key: string): number {
  let h = (seed * 2654435761) >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const reveal = (delay: number, span: number): EffectFn =>
  (_ctx, p) => ({ m: easeOutCubic(clamp01((p - delay) / span)) });

// ---------------------------------------------------------------------------
// Enter effects (§7.1). `current` propagates along glyph reading order —
// true stroke order is font data we do not ship, so reading order is the
// documented approximation of 笔画传播.
// ---------------------------------------------------------------------------
export const ENTER_EFFECTS = {
  "fade-in": reveal(0, 0.55),
  "city-awakens": (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - (1 - ctx.ny) * 0.75) / 0.22)),
  }),
  sunrise: (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - (1 - ctx.ny) * 0.55) / 0.42)),
  }),
  "radar-scan": (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.nx * 0.78) / 0.12)),
  }),
  "random-converge": (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.rand * 0.78) / 0.2)),
  }),
  domino: (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.nx * 0.78) / 0.18)),
  }),
  ripple: (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.dist * 0.78) / 0.2)),
  }),
  starfall: (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.ny * 0.78) / 0.2)),
  }),
  current: (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.order * 0.78) / 0.18)),
  }),
  "city-relay": (ctx: WindowContext, p: number) => ({
    m: easeOutCubic(clamp01((p - ctx.buildingNorm * 0.78) / 0.2)),
  }),
} satisfies Record<string, EffectFn>;
export type EnterEffectId = keyof typeof ENTER_EFFECTS;

// ---------------------------------------------------------------------------
// Hold effects (§7.2). Driven by hold-phase progress (one cycle per hold)
// except twinkle, whose show-time period remains safe at maximum speed.
// ---------------------------------------------------------------------------
const GOLD_CYCLE = ["#fff3d6", "#ffe9b0", "#ffd166", "#ffb26b", "#ffe9b0"];
function cycleColor(at: number): string {
  const n = GOLD_CYCLE.length - 1;
  const x = clamp01(at) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const hex = (s: string) => [1, 3, 5].map((o) => parseInt(s.slice(o, o + 2), 16));
  const a = hex(GOLD_CYCLE[i]!);
  const b = hex(GOLD_CYCLE[i + 1]!);
  const c = a.map((v, k) => Math.round(v + (b[k]! - v) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export const HOLD_EFFECTS = {
  static: (_ctx: WindowContext, _p: number, _timeMs: number) => ({ m: 1 }),
  breathe: (_ctx: WindowContext, p: number) => ({ m: 0.9 + 0.1 * Math.sin(p * Math.PI * 2) }),
  "gradient-flow": (ctx: WindowContext, p: number) => ({
    m: 0.86 + 0.14 * Math.sin((ctx.nx * 1.5 + ctx.ny * 0.5 - p) * Math.PI * 2),
  }),
  twinkle: (ctx: WindowContext, _p: number, timeMs: number) =>
    ctx.rand > 0.8
      ? { m: 0.72 + 0.28 * Math.sin((timeMs / TWINKLE_PERIOD_MS) * Math.PI * 2 + ctx.rand * Math.PI * 2) }
      : { m: 0.96 },
  heartbeat: (_ctx: WindowContext, p: number, _timeMs: number) => {
    const bump = (c: number, w: number) => Math.exp(-Math.pow((p - c) / w, 2));
    return { m: 0.86 + 0.16 * (bump(0.18, 0.07) + 0.7 * bump(0.38, 0.06)) };
  },
  "color-cycle": (ctx: WindowContext, p: number) => ({
    m: 1,
    color: cycleColor((p + ctx.nx * 0.15) % 1),
  }),
  "stroke-flow": (ctx: WindowContext, p: number) => {
    const d = (ctx.order - p) / 0.045;
    return { m: 0.82 + 0.28 * Math.exp(-(d * d) / 2) };
  },
  "building-wave": (ctx: WindowContext, p: number) => ({
    m: 0.87 + 0.13 * Math.sin((ctx.buildingNorm * 1.2 - p) * Math.PI * 2),
  }),
} satisfies Record<string, EffectFn>;
export type HoldEffectId = keyof typeof HOLD_EFFECTS;

/** Heartbeat pulse centers are 0.20 of the hold apart. Guard their tighter
 * interval as well as the other effects' single-cycle durations. */
export function safeHoldEffect(hold: HoldEffectId, holdMs: number, speed: number): HoldEffectId {
  const realDuration = holdMs / speed;
  const interval = hold === "heartbeat" ? realDuration * 0.20 : realDuration;
  return hold !== "static" && interval < 1000 / MAX_FLASH_HZ ? "static" : hold;
}

// ---------------------------------------------------------------------------
// Exit effects (§7.3). gravity-fall and particle-disintegrate also transform
// placement positions in the animator; morph is computed by the animator
// from two maps (its function here is an identity placeholder so the triple
// stays total).
// ---------------------------------------------------------------------------
export const EXIT_EFFECTS = {
  fade: (_ctx: WindowContext, p: number) => ({ m: 1 - easeInOut(p) }),
  "random-dissolve": (ctx: WindowContext, p: number) => ({
    m: 1 - easeInOut(clamp01((p - ctx.rand * 0.75) / 0.22)),
  }),
  "reverse-scan": (ctx: WindowContext, p: number) => ({
    m: 1 - easeInOut(clamp01((p - (1 - ctx.nx) * 0.75) / 0.2)),
  }),
  "gravity-fall": (_ctx: WindowContext, p: number, _timeMs: number) => ({ m: 1 - p * 0.85 }),
  "ripple-contract": (ctx: WindowContext, p: number) => ({
    m: 1 - easeInOut(clamp01((p - (1 - ctx.dist) * 0.75) / 0.22)),
  }),
  "particle-disintegrate": (ctx: WindowContext, p: number) => ({
    m: 1 - easeInOut(clamp01((p - ctx.rand * 0.55) / 0.3)),
  }),
  "layer-off": (ctx: WindowContext, p: number) => ({
    m: 1 - easeInOut(clamp01((p - ctx.ny * 0.75) / 0.2)),
  }),
  morph: (_ctx: WindowContext, _p: number, _timeMs: number) => ({ m: 1 }),
} satisfies Record<string, EffectFn>;
export type ExitEffectId = keyof typeof EXIT_EFFECTS;

export interface AnimationTriple {
  enter: EnterEffectId;
  hold: HoldEffectId;
  exit: ExitEffectId;
}

export const ENTER_IDS = Object.keys(ENTER_EFFECTS) as EnterEffectId[];
export const HOLD_IDS = Object.keys(HOLD_EFFECTS) as HoldEffectId[];
export const EXIT_IDS = Object.keys(EXIT_EFFECTS) as ExitEffectId[];

// ---------------------------------------------------------------------------
// Reduced motion (§7): converge/disintegrate-class effects swap to
// fade-class; oscillating holds flatten to static/breathe (the animator
// additionally damps hold oscillation amplitude when reduced motion is on).
// ---------------------------------------------------------------------------
const REDUCED_ENTER: Partial<Record<EnterEffectId, EnterEffectId>> = {
  "random-converge": "fade-in",
  "radar-scan": "fade-in",
  domino: "fade-in",
  starfall: "fade-in",
  current: "fade-in",
  "city-relay": "fade-in",
  ripple: "sunrise",
};
const REDUCED_HOLD: Partial<Record<HoldEffectId, HoldEffectId>> = {
  twinkle: "static",
  heartbeat: "breathe",
  "color-cycle": "static",
  "gradient-flow": "breathe",
  "stroke-flow": "breathe",
  "building-wave": "breathe",
};
const REDUCED_EXIT: Partial<Record<ExitEffectId, ExitEffectId>> = {
  "particle-disintegrate": "fade",
  "gravity-fall": "fade",
  "random-dissolve": "fade",
  "reverse-scan": "fade",
  "ripple-contract": "fade",
  "layer-off": "fade",
  morph: "fade",
};
export function sanitizeForReducedMotion(t: AnimationTriple): AnimationTriple {
  return {
    enter: REDUCED_ENTER[t.enter] ?? t.enter,
    hold: REDUCED_HOLD[t.hold] ?? t.hold,
    exit: REDUCED_EXIT[t.exit] ?? t.exit,
  };
}
