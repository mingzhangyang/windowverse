// Firework units (U7): a Latin word longer than eight letters is written in
// the sky above the skyline by firework sparks.
//
//   launch  shell rises from the street with a trail          ~0.6 s
//   burst   one flash, radial sparks                           ~0.4 s
//   form    sparks decelerate onto the word's dot targets      ~1.0 s
//   hold    gentle twinkle and droop                           configured hold
//   exit    willow fall and fade                               configured exit
//
// Everything here is closed-form in segment-local time with seeded
// randomness (show seed, unit index, dot index): there is no simulation
// state, so seeking, frame export, posters and recordings are exact.
//
// Coordinates are world units with y measured UP from the ground (the
// waterline), the same space as Building.x/height. The renderer maps x by
// W/worldWidth and y by (0.74·H)/worldHeight; the dot pitch is chosen so a
// dot cell is square on screen for the show's stage aspect.
import type { City } from "../city/city";
import type { BrightnessMatrix } from "../glyph/glyph";
import { MAX_FLASH_HZ, clamp01, easeInOut, easeOutCubic } from "../animation/effects";

/** Full launch+burst+form time when the phases allow it (ms). */
export const FIREWORK_BUILD_MS = 2000;
/** Delay between two successive shells of one split word (> 1/MAX_FLASH_HZ). */
export const FIREWORK_SHELL_DELAY_MS = 450;
/** Spark budget per word (target dots + decorative sparks). */
export const FIREWORK_SPARK_BUDGET = 600;
/** Decorative (non-target) sparks per shell, before the budget cap. */
const EXTRA_SPARKS = 120;
/** Dot pitch limits in world-y units (one window row pitch is 14). */
const MAX_PITCH_Y = 7.5;
const MIN_PITCH_Y = 3.6;
/** Rows between two stacked lines of a split word. */
const LINE_GAP_ROWS = 5;
const MAX_LINES = 4;
const PHASES = { launch: 0.3, burst: 0.2, form: 0.5 } as const;

export interface FireworkDot { x: number; y: number; b: number }
export interface FireworkShell {
  /** street-level launch x */
  launchX: number;
  burstX: number;
  burstY: number;
  dots: FireworkDot[];
  /** decorative sparks that burst and fall but never land */
  extra: number;
  /** burst radius for decorative sparks (world-y units) */
  radius: number;
  /** shell start, ms after the segment start */
  delayMs: number;
}
export interface FireworkBounds { minX: number; maxX: number; minY: number; maxY: number }
export interface FireworkPlan {
  shells: FireworkShell[];
  pitchX: number;
  pitchY: number;
  /** target-dot bounds (world, y up), used by the camera clamp */
  bounds: FireworkBounds;
  /** seeded stream base for this unit */
  key: number;
}

export interface Spark { x: number; y: number; a: number; /** radius in pitch units */ r: number }
export interface FireworkFrame {
  sparks: Spark[];
  /** rising shells and their trails */
  rockets: Spark[];
  /** burst flashes: centre (world), intensity 0..1, radius (world-x units) */
  flashes: { x: number; y: number; a: number; r: number }[];
  pitchX: number;
  pitchY: number;
  bounds: FireworkBounds;
}

function hash(n: number): number {
  let x = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
/** Seeded random in [0,1) for (unit key, shell, spark, channel). */
const rnd = (key: number, shell: number, i: number, ch: number) =>
  hash((key ^ Math.imul(shell + 1, 0x27d4eb2d) ^ Math.imul(i + 1, 0x165667b1) ^ Math.imul(ch + 1, 0x9e3779b9)) >>> 0);

/** World-y of the top edge of the visible frame (the renderer shows
 *  horizon/scaleY world units of sky above the waterline). */
export function skyTopWorld(city: City, waterBand: number): number {
  return (city.worldHeight * (1 - waterBand)) / 0.74;
}

/** Split letters into `n` consecutive chunks of roughly equal width,
 *  preferring a split right after a hyphen. */
function splitLetters(widths: number[], texts: string[], n: number): number[][] {
  if (n <= 1) return [widths.map((_, i) => i)];
  const total = widths.reduce((s, w) => s + w, 0);
  const groups: number[][] = [];
  let i = 0;
  for (let g = 0; g < n; g++) {
    const remaining = n - g;
    if (remaining === 1) { groups.push(widths.slice(i).map((_, k) => i + k)); break; }
    const target = total * ((g + 1) / n);
    let acc = widths.slice(0, i).reduce((s, w) => s + w, 0);
    const group: number[] = [];
    while (i < widths.length - (remaining - 1)) {
      const next = acc + widths[i]!;
      if (group.length && Math.abs(next - target) > Math.abs(acc - target)) break;
      group.push(i); acc = next; i++;
      if (texts[i - 1] === "-" && Math.abs(acc - target) < total / n / 3) break;
    }
    groups.push(group);
  }
  return groups.filter((g) => g.length);
}

/** Join letter matrices with one column between them. */
function joinLetters(letters: BrightnessMatrix[], spacing: number): BrightnessMatrix {
  const rows = Math.max(0, ...letters.map((m) => m.length));
  const cols = letters.reduce((s, m) => s + (m[0]?.length ?? 0), 0) + spacing * Math.max(0, letters.length - 1);
  const out: BrightnessMatrix = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  let x = 0;
  for (const m of letters) {
    const w = m[0]?.length ?? 0;
    for (let y = 0; y < m.length; y++) for (let k = 0; k < w; k++) out[y]![x + k] = m[y]![k]!;
    x += w + spacing;
  }
  return out;
}

/**
 * Lay a word out in the sky. `letters` are the word's trimmed glyph
 * matrices (one per grapheme, same row count); `letterTexts` the graphemes.
 * The word is centred over the display buildings, above everything it
 * covers; a word too wide for the sky first gets a smaller dot pitch, then
 * splits into up to four stacked lines, each its own successive shell.
 */
export function planFirework(
  city: City,
  letters: BrightnessMatrix[],
  letterTexts: string[],
  opts: {
    seed: number; unitIndex: number; aspect: number; waterBand: number; spacing?: number;
    /** the theme's moon (frame fractions), kept clear of the word */
    moon?: { visible: boolean; x: number; y: number; radius: number };
  },
): FireworkPlan {
  const spacing = opts.spacing ?? 1;
  const key = (Math.imul(opts.seed | 0, 0x2c1b3c6d) ^ Math.imul(opts.unitIndex + 1, 0x297a2d39)) >>> 0;
  const rows = Math.max(1, ...letters.map((m) => m.length));
  const widths = letters.map((m) => m[0]?.length ?? 0);
  // pitchX / pitchY so that a dot cell is square on screen.
  const k = (0.74 * city.worldWidth) / (city.worldHeight * Math.max(0.2, opts.aspect));
  const skyTop = skyTopWorld(city, opts.waterBand);
  const top = skyTop * 0.95;
  const aspect = Math.max(0.2, opts.aspect);
  // Moon disc (+ some halo) in world units, as an obstacle box.
  const moon = opts.moon?.visible ? {
    x: opts.moon.x * city.worldWidth,
    y: (city.worldHeight * (1 - opts.waterBand - opts.moon.y)) / 0.74,
    rx: ((0.03 * opts.moon.radius * city.worldWidth) / aspect) * 2.6,
    ry: ((0.03 * opts.moon.radius * city.worldHeight) / 0.74) * 2.6,
  } : null;
  const display = city.buildings.filter((b) => b.isDisplay);
  const centre = display.length
    ? (display[0]!.x + display[display.length - 1]!.x + display[display.length - 1]!.width) / 2
    : city.worldWidth / 2;
  const roofAt = (from: number, to: number) => {
    let h = 0;
    for (const b of city.buildings) {
      if (b.x + b.width < from || b.x > to) continue;
      h = Math.max(h, b.height + b.antennaHeight);
    }
    return h;
  };
  const usableW = city.worldWidth * 0.92;

  type Candidate = { groups: number[][]; pitchY: number; cx: number; bottom: number; moon: boolean };
  const place = (groups: number[][], shift: number, range?: [number, number]): Candidate => {
    const lineCols = groups.map((g) => g.reduce((sum, i) => sum + widths[i]!, 0) + spacing * Math.max(0, g.length - 1));
    const maxCols = Math.max(1, ...lineCols);
    const totalRows = rows * groups.length + LINE_GAP_ROWS * (groups.length - 1);
    const margin = city.worldWidth * 0.04;
    const [lo, hi] = range ?? [margin, city.worldWidth - margin];
    let py = Math.min(MAX_PITCH_Y, (hi - lo) / (maxCols * k));
    let cx = range ? (lo + hi) / 2 : centre + shift * city.worldWidth;
    let bottom = 0;
    let half = 0;
    for (let it = 0; it < 3; it++) {
      half = (maxCols * py * k) / 2;
      cx = Math.min(hi - half, Math.max(lo + half, cx));
      bottom = roofAt(cx - half, cx + half) + 10;
      py = Math.min(py, ((top - bottom) * 0.92) / totalRows);
    }
    const h = totalRows * py;
    const y0 = bottom + Math.max(0, (top - bottom - h) / 2);
    const hitsMoon = !!moon && Math.abs(moon.x - cx) < half + moon.rx && moon.y + moon.ry > y0 && moon.y - moon.ry < y0 + h;
    return { groups, pitchY: py, cx, bottom, moon: hitsMoon };
  };
  // Every layout (1–4 lines × positions) is scored: a larger dot pitch
  // reads better; one line and the centre over the towers are preferred.
  // Keeping the moon clear beats a slightly larger word (down to 80% of the
  // minimum pitch); a pitch below MIN_PITCH_Y only wins when nothing else
  // reaches it.
  let best: Candidate | null = null;
  let bestScore = -Infinity;
  for (let n = 1; n <= Math.min(MAX_LINES, letters.length); n++) {
    const groups = splitLetters(widths, letterTexts, n);
    const ranges: ([number, number] | undefined)[] = [undefined, undefined, undefined, undefined, undefined, undefined, undefined];
    if (moon) {
      const margin = city.worldWidth * 0.04;
      ranges.push([margin, moon.x - moon.rx], [moon.x + moon.rx, city.worldWidth - margin]);
    }
    const shifts = [0, -0.12, 0.12, -0.24, 0.24, -0.34, 0.34, 0, 0];
    for (let ci = 0; ci < ranges.length; ci++) {
      const range = ranges[ci];
      if (range && range[1] - range[0] < city.worldWidth * 0.2) continue;
      const c = place(groups, shifts[ci]!, range);
      const score = c.pitchY * (c.moon ? 0.7 : 1) * (shifts[ci] === 0 && !range ? 1 : 0.88) * Math.pow(0.8, n - 1)
        + (!c.moon && c.pitchY >= MIN_PITCH_Y * 0.8 ? 2000 : c.pitchY >= MIN_PITCH_Y ? 1000 : 0);
      if (score > bestScore) { bestScore = score; best = c; }
    }
  }
  const { groups, cx, bottom } = best!;
  const pitchY = Math.max(1.5, best!.pitchY);
  const pitchX = pitchY * k;
  const totalRows = rows * groups.length + LINE_GAP_ROWS * (groups.length - 1);
  // Vertically: centred in the free sky, a little above the middle.
  const blockTop = bottom + Math.max(0, (top - bottom - totalRows * pitchY) / 2) + totalRows * pitchY;
  const shells: FireworkShell[] = [];
  const allDots: FireworkDot[] = [];
  groups.forEach((g, line) => {
    const m = joinLetters(g.map((i) => letters[i]!), spacing);
    const cols = m[0]?.length ?? 0;
    const x0 = cx - (cols * pitchX) / 2 + pitchX / 2;
    const y0 = blockTop - line * (rows + LINE_GAP_ROWS) * pitchY - pitchY / 2;
    const dots: FireworkDot[] = [];
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < cols; x++) {
        const v = m[y]![x]!;
        if (v <= 0.05) continue;
        dots.push({ x: x0 + x * pitchX, y: y0 - y * pitchY, b: Math.min(1, v) });
      }
    }
    const lineTop = y0;
    const lineBottom = y0 - (rows - 1) * pitchY;
    const burstX = cx + (rnd(key, line, 0, 7) - 0.5) * cols * pitchX * 0.2;
    const burstY = (lineTop + lineBottom) / 2;
    // Burst radius in world-y units (x offsets are scaled by pitchX/pitchY
    // so the burst is round on screen).
    // ...and kept inside the frame top.
    const radius = Math.min(Math.max(cols, rows * 2) * pitchY * 0.42, Math.max(rows * pitchY, (skyTop - burstY) * 0.92));
    shells.push({
      launchX: burstX + (rnd(key, line, 0, 8) - 0.5) * pitchX * 6,
      burstX, burstY, dots, extra: EXTRA_SPARKS, radius, delayMs: 0,
    });
    allDots.push(...dots);
  });
  // Budget: decorative sparks shrink first; target dots are the word.
  const dotsTotal = allDots.length;
  const extraEach = Math.max(24, Math.floor(Math.max(0, FIREWORK_SPARK_BUDGET - dotsTotal) / shells.length));
  for (const s of shells) s.extra = Math.min(EXTRA_SPARKS, extraEach);
  const xs = allDots.map((d) => d.x);
  const ys = allDots.map((d) => d.y);
  const bounds = allDots.length
    ? { minX: Math.min(...xs) - pitchX, maxX: Math.max(...xs) + pitchX, minY: Math.min(...ys) - pitchY, maxY: Math.max(...ys) + pitchY }
    : { minX: cx, maxX: cx, minY: bottom, maxY: bottom };
  return { shells, pitchX, pitchY, bounds, key };
}

export interface FireworkTiming { enterMs: number; holdMs: number; exitMs: number }

/** Launch+burst+form time for a unit: the enter phase, stretched into the
 *  hold (up to half of it) so the build can approach FIREWORK_BUILD_MS.
 *  The unit's total duration is unchanged, so the schedule never depends
 *  on whether a word ended up on the facade or in the sky. */
export function fireworkBuildMs(t: FireworkTiming): number {
  return Math.max(t.enterMs, Math.min(FIREWORK_BUILD_MS, t.enterMs + t.holdMs * 0.5));
}

/**
 * The firework at segment-local time `localMs` (0 = segment start).
 * Pure: same plan + time + flags, same sparks.
 * `speed` is the playback speed: successive flashes closer than
 * 1/MAX_FLASH_HZ of wall-clock time are suppressed.
 */
export function fireworkAt(
  plan: FireworkPlan,
  localMs: number,
  timing: FireworkTiming,
  opts: { reducedMotion?: boolean; speed?: number } = {},
): FireworkFrame {
  const { enterMs, holdMs, exitMs } = timing;
  const out: FireworkFrame = { sparks: [], rockets: [], flashes: [], pitchX: plan.pitchX, pitchY: plan.pitchY, bounds: plan.bounds };
  const total = enterMs + holdMs + exitMs;
  if (localMs < 0 || localMs >= total) return out;
  const holdStart = enterMs;
  const exitStart = enterMs + holdMs;
  const n = plan.shells.length;
  const pY = plan.pitchY;
  const pX = plan.pitchX;

  if (opts.reducedMotion) {
    // No launch, no flash: the word fades in place and fades out in place.
    const a = localMs < holdStart ? easeOutCubic(clamp01(localMs / Math.max(1, enterMs)))
      : localMs < exitStart ? 1
      : 1 - easeInOut(clamp01((localMs - exitStart) / Math.max(1, exitMs)));
    if (a <= 0.005) return out;
    for (const s of plan.shells) for (const d of s.dots) out.sparks.push({ x: d.x, y: d.y, a: a * d.b, r: 1 });
    return out;
  }

  const build = fireworkBuildMs(timing);
  const speed = Math.max(0.25, opts.speed ?? 1);
  let delay = FIREWORK_SHELL_DELAY_MS;
  if (n > 1) delay = Math.max(1000 / MAX_FLASH_HZ * 1.05, Math.min(delay, (build - 800) / (n - 1)));
  const shellBuild = Math.max(1, build - delay * (n - 1));
  const launchMs = shellBuild * PHASES.launch;
  const burstMs = shellBuild * PHASES.burst;
  const formMs = shellBuild * PHASES.form;
  const minFlashGap = 1000 / MAX_FLASH_HZ;
  // Wall-clock flash safety: consecutive shells (and units) must not
  // flash faster than MAX_FLASH_HZ at the current playback speed.
  const flashOk = (shell: number) => (shell === 0 ? total / speed >= minFlashGap : delay / speed >= minFlashGap);

  const exitU = localMs >= exitStart ? clamp01((localMs - exitStart) / Math.max(1, exitMs)) : 0;
  const holdU = localMs >= build ? clamp01((localMs - build) / Math.max(1, exitStart - build)) : 0;
  const droop = pY * 0.45;

  plan.shells.forEach((s, si) => {
    const t0 = si * delay;
    const t = localMs - t0;
    if (t < 0) return;
    const burstAt = launchMs;
    // --- launch: shell rises with a short trail, decelerating ---
    if (t < burstAt) {
      const u = t / Math.max(1, launchMs);
      const rise = (q: number) => 1 - (1 - q) * (1 - q);
      const sway = (q: number) => Math.sin(q * Math.PI) * pX * 0.8 * (rnd(plan.key, si, 0, 9) - 0.5);
      for (let k = 0; k < 7; k++) {
        const q = Math.max(0, u - k * 0.035);
        const y = rise(q) * s.burstY;
        const x = s.launchX + (s.burstX - s.launchX) * q + sway(q);
        out.rockets.push({ x, y, a: (k === 0 ? 1 : 0.55 * (1 - k / 7)) * (0.6 + 0.4 * u), r: k === 0 ? 1.25 : 0.8 });
      }
      return;
    }
    const tb = t - burstAt;
    // --- flash: one decaying flash at the burst ---
    if (tb < burstMs * 1.4 && flashOk(si)) {
      const f = Math.exp(-tb / (burstMs * 0.45));
      if (f > 0.02) out.flashes.push({ x: s.burstX, y: s.burstY, a: f, r: s.radius * 2.2 * (plan.pitchX / plan.pitchY) });
    }
    const formStart = burstMs;
    // Exit willow, shared by every spark that reached the sky.
    const willow = (x: number, y: number, i: number): { x: number; y: number; fade: number } => {
      if (exitU <= 0) return { x, y, fade: 1 };
      const fall = Math.max(pY * 6, y * (0.22 + 0.16 * rnd(plan.key, si, i, 5)));
      return {
        x: x + (rnd(plan.key, si, i, 6) - 0.5) * pX * 3 * exitU,
        y: y - fall * exitU * exitU,
        fade: Math.pow(1 - exitU, 1.6),
      };
    };
    // --- target sparks: burst out, decelerate onto the dots ---
    s.dots.forEach((d, i) => {
      const r1 = rnd(plan.key, si, i, 1);
      const r2 = rnd(plan.key, si, i, 2);
      const r3 = rnd(plan.key, si, i, 3);
      // A round burst first (uniform over a disc), then each spark
      // swings onto its dot.
      const ang = r1 * Math.PI * 2;
      const dist = s.radius * Math.sqrt(0.08 + 0.92 * r2);
      // Burst end point: radial, not yet the target.
      const bx = s.burstX + Math.cos(ang) * dist * (pX / pY);
      const by = s.burstY + Math.sin(ang) * dist;
      let x: number, y: number, a: number;
      if (tb < formStart) {
        const u = easeOutCubic(clamp01(tb / Math.max(1, burstMs)));
        x = s.burstX + (bx - s.burstX) * u;
        y = s.burstY + (by - s.burstY) * u - pY * 0.6 * u * u;
        a = 0.7 + 0.3 * r3;
      } else if (tb < formStart + formMs) {
        const u = clamp01((tb - formStart) / Math.max(1, formMs));
        const e = easeOutCubic(u);
        // A slight arc, so sparks swirl in rather than slide.
        const bend = Math.sin(u * Math.PI) * (r3 - 0.5) * pY * 4;
        x = bx + (d.x - bx) * e + bend * (pX / pY) * 0.3;
        y = by - pY * 0.6 + (d.y - (by - pY * 0.6)) * e + bend;
        a = (0.75 + 0.25 * u) * (0.85 + 0.15 * d.b);
      } else {
        // hold: twinkle (slow, < 1 Hz per spark) and droop
        x = d.x;
        y = d.y - droop * easeInOut(holdU);
        const tw = Math.sin((localMs / (1700 + 900 * r2)) * Math.PI * 2 + r1 * 6.283);
        a = d.b * (0.86 + 0.14 * tw);
      }
      const w = willow(x, y, i);
      out.sparks.push({ x: w.x, y: w.y, a: Math.min(1, a) * w.fade, r: 1 });
      if (exitU > 0 && exitU < 1 && i % 2 === 0) {
        // willow streaks: two fading points above the falling spark
        for (const back of [0.05, 0.1]) {
          const ub = Math.max(0, exitU - back);
          const fall = Math.max(pY * 6, y * (0.22 + 0.16 * rnd(plan.key, si, i, 5)));
          out.sparks.push({ x: w.x, y: y - fall * ub * ub, a: Math.min(1, a) * w.fade * (0.4 - back * 2), r: 0.6 });
        }
      }
    });
    // --- decorative sparks: burst, fall and fade before the hold ---
    const decoEnd = formStart + formMs;
    if (tb < decoEnd) {
      for (let i = 0; i < s.extra; i++) {
        const r1 = rnd(plan.key, si, i + 100000, 1);
        const r2 = rnd(plan.key, si, i + 100000, 2);
        const ang = r1 * Math.PI * 2;
        const dist = s.radius * (0.85 + 0.45 * r2);
        const u = clamp01(tb / Math.max(1, decoEnd));
        const e = easeOutCubic(Math.min(1, tb / Math.max(1, burstMs * 1.6)));
        const x = s.burstX + Math.cos(ang) * dist * (pX / pY) * e;
        const y = s.burstY + Math.sin(ang) * dist * e - pY * 10 * u * u;
        const a = (1 - u) * (0.5 + 0.5 * r2);
        if (a > 0.02) out.sparks.push({ x, y, a, r: 0.75 });
      }
    }
  });
  return out;
}
