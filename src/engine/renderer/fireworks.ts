// Firework units (U7): a Latin word longer than eight letters is written in
// the sky above the skyline by firework sparks.
//
//   launch  shell rises from the street with a trail          ~0.45 s
//   burst   one flash, radial sparks                           ~0.3 s
//   form    sparks decelerate onto the word's dot targets      ~0.75 s
//   hold    settled dot lattice, gentle scintillation        configured hold
//   exit    the word dims slightly, then willow fall and fade  configured exit
//           (the first 40% keeps the word's shape)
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
export const FIREWORK_BUILD_MS = 1500;
/** Preferred delay between successive shells; compressed for short phases. */
export const FIREWORK_SHELL_DELAY_MS = 450;
/** Hard particle budget per frame, including rockets and willow trails. */
export const FIREWORK_SPARK_BUDGET = 600;
/** Decorative (non-target) sparks per shell, before the budget cap. */
const EXTRA_SPARKS = 120;
/** Dot pitch limits in world-y units (one window row pitch is 14). */
const MAX_PITCH_Y = 7.5;
const MIN_PITCH_Y = 3.6;
/** Rows between two stacked lines of a split word. */
const LINE_GAP_ROWS = 5;
const MAX_LINES = 4;
const ROCKET_TRAIL = 7;
const TARGET_BUDGET = FIREWORK_SPARK_BUDGET - MAX_LINES * ROCKET_TRAIL;
const MAX_PAGE_LETTERS = 24;
const MIN_GLYPH_ROWS = 7;
// A dense rectangular snapshot can be reduced to this square envelope.
// Never split a chunk at or below this capacity.
const MIN_PAGE_CAPACITY = Math.floor(TARGET_BUDGET / (MIN_GLYPH_ROWS ** 2));
/** Minimum wall-clock dwell per page at maximum playback speed. */
export const FIREWORK_PAGE_DWELL_MS = 300;
const MIN_FIT_PITCH = 1.5;

/** Raster-independent upper bound: mirror the planner's chunks and bisection. */
export function maxFireworkPages(graphemeCount: number): number {
  const chunkPages = (n: number): number => n <= MIN_PAGE_CAPACITY ? 1
    : chunkPages(Math.ceil(n / 2)) + chunkPages(Math.floor(n / 2));
  const full = Math.floor(graphemeCount / MAX_PAGE_LETTERS);
  const rest = graphemeCount % MAX_PAGE_LETTERS;
  return Math.max(1, full * chunkPages(MAX_PAGE_LETTERS) + (rest ? chunkPages(rest) : 0));
}
const PHASES = { launch: 0.3, burst: 0.2, form: 0.5 } as const;
/** Share of the exit during which the formed word only dims (by WILLOW_DIM)
 *  before the willow fall begins. */
const WILLOW_DELAY = 0.4;
const WILLOW_DIM = 0.15;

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
  /** Source graphemes represented on this page, in reading order. */
  pageText: string;
  /** Oversized words use bounded, flash-free sequential pages. */
  pages?: FireworkPlan[];
  /** Last resort for a skyline with no open sky: draw in front of roofs. */
  foreground?: boolean;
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
  foreground?: boolean;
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

interface FireworkOptions {
  seed: number; unitIndex: number; aspect: number; waterBand: number; spacing?: number;
  /** The theme's moon (frame fractions), kept clear of the word. */
  moon?: { visible: boolean; x: number; y: number; radius: number };
}

function dotCount(letters: BrightnessMatrix[]): number {
  let count = 0;
  for (const m of letters) for (const row of m) for (const v of row) {
    if (v > 0.05 && ++count > TARGET_BUDGET) return count;
  }
  return count;
}

/** Area-max downsampling retains thin lit strokes and proportional widths. */
function reduceGlyph(m: BrightnessMatrix, sideLimit: number): BrightnessMatrix {
  const h = m.length, w = m[0]?.length ?? 0;
  const side = Math.max(h, w);
  if (side <= sideLimit || !w || !h) return m;
  const rows = Math.max(1, Math.floor(h * sideLimit / side));
  const cols = Math.max(1, Math.floor(w * sideLimit / side));
  return Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => {
    let value = 0;
    for (let sy = Math.floor(y * h / rows); sy < Math.ceil((y + 1) * h / rows); sy++) {
      for (let sx = Math.floor(x * w / cols); sx < Math.ceil((x + 1) * w / cols); sx++) {
        value = Math.max(value, m[sy]![sx]!);
      }
    }
    return value;
  }));
}

/** Plan bounded pages before allocating any target-dot arrays. Typical words
 * keep their original glyphs; dense or oversized words are downsampled and
 * then split at glyph boundaries within maxFireworkPages(). */
export function planFirework(
  city: City, letters: BrightnessMatrix[], letterTexts: string[], opts: FireworkOptions,
): FireworkPlan {
  const pages: FireworkPlan[] = [];
  const tallestRoof = city.buildings.reduce((h, b) => Math.max(h, (b.fireworkRoofEnvelope ?? (b.height + b.antennaHeight))), 0);
  const crowdedSky = skyTopWorld(city, opts.waterBand) * 0.95 - tallestRoof < 10 + (MIN_GLYPH_ROWS + 1) * MIN_FIT_PITCH;
  const addPage = (glyphs: BrightnessMatrix[], texts: string[]) => {
    const pageOpts = { ...opts, unitIndex: opts.unitIndex + pages.length };
    const tryPage = (matrices: BrightnessMatrix[]) => dotCount(matrices) <= TARGET_BUDGET
      ? planFireworkPage(city, matrices, texts, pageOpts) : null;
    let page = tryPage(glyphs);
    if (!page) {
      const side = Math.max(1, ...glyphs.map((m) => Math.max(m.length, m[0]?.length ?? 0)));
      // Only downsample when necessary; retain aspect ratio even for
      // rectangular snapshots accepted by ShowConfig.
      for (let r = Math.min(side - 1, 16); r >= MIN_GLYPH_ROWS && !page; r--) {
        page = tryPage(glyphs.map((m) => reduceGlyph(m, r)));
      }
    }
    if (!page && (crowdedSky || glyphs.length <= MIN_PAGE_CAPACITY)) {
      // At the guaranteed capacity, even dense glyphs fit the dot budget
      // after reduction. Use the foreground if the sky cannot fit them,
      // rather than exceeding the schedule's raster-independent page bound.
      const reduced = glyphs.map((m) => reduceGlyph(m, MIN_GLYPH_ROWS));
      if (dotCount(reduced) <= TARGET_BUDGET) page = planFireworkPage(city, reduced, texts, pageOpts, true);
    }
    if (page) { pages.push(page); return; }
    if (glyphs.length > MIN_PAGE_CAPACITY) {
      const mid = Math.ceil(glyphs.length / 2);
      addPage(glyphs.slice(0, mid), texts.slice(0, mid));
      addPage(glyphs.slice(mid), texts.slice(mid));
      return;
    }
    // A positive stage always fits the reduced, budgeted foreground
    // candidate above. Fail explicitly if that invariant is ever broken.
    throw new Error("invalid bounded firework page");
  };
  for (let i = 0; i < letters.length; i += MAX_PAGE_LETTERS) {
    addPage(letters.slice(i, i + MAX_PAGE_LETTERS), letterTexts.slice(i, i + MAX_PAGE_LETTERS));
  }
  if (!pages.length) addPage([[]], []);
  const first = pages[0]!;
  return pages.length === 1 ? first : { ...first, pages };
}

/** Layout a single, already budgeted page; reject undersized candidates. */
function planFireworkPage(
  city: City, letters: BrightnessMatrix[], letterTexts: string[], opts: FireworkOptions, foreground = false,
): FireworkPlan | null {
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
      const span = b.fireworkRoofSpan ?? b;
      if (span.x + span.width < from || span.x > to) continue;
      h = Math.max(h, (b.fireworkRoofEnvelope ?? (b.height + b.antennaHeight)));
    }
    return h;
  };
  type Candidate = { groups: number[][]; pitchY: number; cx: number; bottom: number; moon: boolean };
  const place = (groups: number[][], shift: number, range?: [number, number]): Candidate => {
    const lineCols = groups.map((g) => g.reduce((sum, i) => sum + widths[i]!, 0) + spacing * Math.max(0, g.length - 1));
    // One extra cell accounts for the padding in the camera bounds.
    const maxCols = Math.max(1, ...lineCols) + 1;
    const totalRows = rows * groups.length + LINE_GAP_ROWS * (groups.length - 1) + 1;
    const margin = city.worldWidth * 0.04;
    const [lo, hi] = range ?? [margin, city.worldWidth - margin];
    let py = Math.min(MAX_PITCH_Y, (hi - lo) / (maxCols * k));
    let cx = range ? (lo + hi) / 2 : centre + shift * city.worldWidth;
    let bottom = 0;
    let half = 0;
    for (let it = 0; it < 3; it++) {
      half = (maxCols * py * k) / 2;
      cx = Math.min(hi - half, Math.max(lo + half, cx));
      bottom = foreground ? skyTop * 0.5 : roofAt(cx - half, cx + half) + 10;
      py = Math.min(py, ((top - bottom) * 0.92) / totalRows);
      if (py <= 0) break;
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
      if (c.pitchY <= 0) continue;
      const score = c.pitchY * (c.moon ? 0.7 : 1) * (shifts[ci] === 0 && !range ? 1 : 0.88) * Math.pow(0.8, n - 1)
        + (!c.moon && c.pitchY >= MIN_PITCH_Y * 0.8 ? 2000 : c.pitchY >= MIN_PITCH_Y ? 1000 : 0);
      if (score > bestScore) { bestScore = score; best = c; }
    }
  }
  if (!best || (!foreground && best.pitchY < MIN_FIT_PITCH)) return null;
  const { groups, cx, bottom } = best;
  // Never increase a pitch after fitting; paginate instead.
  const pitchY = best.pitchY;
  const pitchX = pitchY * k;
  const totalRows = rows * groups.length + LINE_GAP_ROWS * (groups.length - 1);
  // Vertically: centred in the free sky, a little above the middle.
  const blockTop = bottom + Math.max(0, (top - bottom - totalRows * pitchY) / 2) + totalRows * pitchY;
  const shells: FireworkShell[] = [];
  let dotsTotal = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  groups.forEach((g, line) => {
    const cols = g.reduce((sum, i) => sum + widths[i]!, 0) + spacing * Math.max(0, g.length - 1);
    const x0 = cx - (cols * pitchX) / 2 + pitchX / 2;
    const y0 = blockTop - line * (rows + LINE_GAP_ROWS) * pitchY - pitchY / 2;
    const dots: FireworkDot[] = [];
    for (let y = 0; y < rows; y++) {
      let offset = 0;
      for (const i of g) {
        const m = letters[i]!;
        const width = widths[i]!;
        for (let x = 0; y < m.length && x < width; x++) {
          const v = m[y]![x]!;
          if (v <= 0.05) continue;
          const dx = x0 + (offset + x) * pitchX, dy = y0 - y * pitchY;
          dots.push({ x: dx, y: dy, b: Math.min(1, v) });
          minX = Math.min(minX, dx); maxX = Math.max(maxX, dx);
          minY = Math.min(minY, dy); maxY = Math.max(maxY, dy);
          dotsTotal++;
        }
        offset += width + spacing;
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
  });
  // Reserve capacity for every rocket trail; decorative sparks may be zero.
  const extraEach = Math.floor(Math.max(0, FIREWORK_SPARK_BUDGET - dotsTotal - ROCKET_TRAIL * shells.length) / shells.length);
  for (const s of shells) s.extra = Math.min(EXTRA_SPARKS, extraEach);
  const bounds = dotsTotal
    ? { minX: minX - pitchX, maxX: maxX + pitchX, minY: minY - pitchY, maxY: maxY + pitchY }
    : { minX: cx, maxX: cx, minY: bottom, maxY: bottom };
  return { shells, pitchX, pitchY, bounds, key, pageText: letterTexts.join(""), foreground };
}

export interface FireworkTiming { enterMs: number; holdMs: number; exitMs: number }

/** Launch+burst+form time for a unit: the enter phase, stretched into the
 *  hold (up to 40% of it) so the build can approach FIREWORK_BUILD_MS. Kept
 *  short so that most of the hold shows the finished, readable word.
 *  The schedule separately reserves enough time for potential pages,
 *  identically for facade words and fireworks. */
export function fireworkBuildMs(t: FireworkTiming): number {
  return Math.max(t.enterMs, Math.min(FIREWORK_BUILD_MS, t.enterMs + t.holdMs * 0.4));
}

/** Select a page by absolute segment time, independent of seek history. */
export function fireworkPageIndex(pageCount: number, localMs: number, totalMs: number): number {
  return Math.min(pageCount - 1, Math.max(0, Math.floor(localMs / totalMs * pageCount)));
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
  const total = enterMs + holdMs + exitMs;
  const pageCount = plan.pages?.length ?? 1;
  const paginated = pageCount > 1;
  const fadeInMs = Math.min(enterMs, total / pageCount * 0.25);
  const fadeOutMs = Math.min(exitMs, total / pageCount * 0.25);
  if (plan.pages && localMs >= 0 && localMs < total) {
    // Select a page by absolute segment time, independent of seek history.
    // No repeated fade/burst on page changes; retain the unit's outer fade.
    plan = plan.pages[fireworkPageIndex(pageCount, localMs, total)]!;
  }
  const out: FireworkFrame = { sparks: [], rockets: [], flashes: [], pitchX: plan.pitchX, pitchY: plan.pitchY, bounds: plan.bounds, foreground: plan.foreground };
  if (localMs < 0 || localMs >= total) return out;
  const holdStart = enterMs;
  const exitStart = enterMs + holdMs;
  const n = plan.shells.length;
  const pY = plan.pitchY;
  const pX = plan.pitchX;

  if (opts.reducedMotion || paginated || plan.foreground) {
    // No launch, no flash: the word fades in place and fades out in place.
    const a = paginated
      // Keep every page readable at its midpoint, even for short phases.
      // Fade only the outer edges of the whole word, never each page.
      ? Math.min(1, localMs / fadeInMs, (total - localMs) / fadeOutMs)
      : localMs < holdStart ? easeOutCubic(clamp01(localMs / Math.max(1, enterMs)))
        : localMs < exitStart ? 1
        : 1 - easeInOut(clamp01((localMs - exitStart) / Math.max(1, exitMs)));
    if (a <= 0.005) return out;
    for (const s of plan.shells) for (const d of s.dots) out.sparks.push({ x: d.x, y: d.y, a: a * d.b, r: 1 });
    return out;
  }

  const build = fireworkBuildMs(timing);
  const speed = Math.max(0.25, opts.speed ?? 1);
  // Fit every launch and formation inside build, independently of flash
  // permission. Short segments compress the stagger rather than lose shells.
  const delay = n > 1 ? Math.min(FIREWORK_SHELL_DELAY_MS, (build - Math.min(800, build * 0.5)) / (n - 1)) : 0;
  const shellBuild = build - delay * (n - 1);
  const launchMs = shellBuild * PHASES.launch;
  const burstMs = shellBuild * PHASES.burst;
  const formMs = shellBuild * PHASES.form;
  const minFlashGap = 1000 / MAX_FLASH_HZ * speed;
  // A flash must be at least one wall-clock gap before the segment ends.
  // The next unit (including a loop) cannot start earlier than that end,
  // so even independently evaluated segments obey the same separation.
  const flashOk = (shell: number) => (shell === 0 || delay >= minFlashGap)
    && total - (shell * delay + launchMs) >= minFlashGap;
  let trailBudget = FIREWORK_SPARK_BUDGET - plan.shells.reduce((sum, s) => sum + s.dots.length, 0);

  const exitU = localMs >= exitStart ? clamp01((localMs - exitStart) / Math.max(1, exitMs)) : 0;
  // The word keeps its shape (dimming a little) for the first part of the
  // exit, so it is still readable as it begins to go; then the willow falls.
  const fallU = clamp01((exitU - WILLOW_DELAY) / (1 - WILLOW_DELAY));
  const trailFade = (back: number) => easeInOut(clamp01(fallU / back));

  plan.shells.forEach((s, si) => {
    const t0 = si * delay;
    const t = localMs - t0;
    if (t < 0) return;
    const burstAt = launchMs;
    // --- launch: shell rises with a short trail, decelerating ---
    if (t < burstAt) {
      // The schedule permits sub-millisecond shell phases. Their positive
      // actual duration, not a one-ms floor, defines the endpoint.
      const u = t / launchMs;
      const rise = (q: number) => 1 - (1 - q) * (1 - q);
      const sway = (q: number) => Math.sin(q * Math.PI) * pX * 0.8 * (rnd(plan.key, si, 0, 9) - 0.5);
      for (let k = 0; k < ROCKET_TRAIL; k++) {
        const q = Math.max(0, u - k * 0.035);
        const y = rise(q) * s.burstY;
        const x = s.launchX + (s.burstX - s.launchX) * q + sway(q);
        out.rockets.push({ x, y, a: (k === 0 ? 1 : 0.55 * (1 - k / ROCKET_TRAIL)) * (0.6 + 0.4 * u), r: k === 0 ? 1.25 : 0.8 });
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
    const formEnd = formStart + formMs;
    // Each shell settles on its own clock. Freeze scintillation at exit
    // start so the farewell dims monotonically rather than pulsing.
    const settledMs = Math.max(0, Math.min(tb, exitStart - t0 - burstAt) - formEnd);
    const shimmerDepth = 0.10 * easeInOut(clamp01(settledMs / 350));
    // Exit willow, shared by every spark that reached the sky.
    const willow = (x: number, y: number, i: number): { x: number; y: number; fade: number } => {
      if (exitU <= 0) return { x, y, fade: 1 };
      const fall = Math.max(pY * 6, y * (0.22 + 0.16 * rnd(plan.key, si, i, 5)));
      return {
        x: x + (rnd(plan.key, si, i, 6) - 0.5) * pX * 3 * fallU,
        y: y - fall * fallU * fallU,
        fade: (1 - WILLOW_DIM * Math.min(1, exitU / WILLOW_DELAY)) * Math.pow(1 - fallU, 1.6),
      };
    };
    // --- target sparks: burst out, decelerate onto the dots ---
    s.dots.forEach((d, i) => {
      const r1 = rnd(plan.key, si, i, 1);
      const r2 = rnd(plan.key, si, i, 2);
      let x: number, y: number, a: number;
      if (tb >= formEnd) {
        // A formed word stays registered to its target lattice. Only a
        // restrained, continuous scintillation remains (90–100% of ink).
        x = d.x;
        y = d.y;
        const tw = Math.sin((settledMs / (1700 + 900 * r2)) * Math.PI * 2 + r1 * 6.283);
        a = d.b * (1 - shimmerDepth * (0.5 - 0.5 * tw));
      } else {
        const r3 = rnd(plan.key, si, i, 3);
        const burstA = 0.7 + 0.3 * r3;
        // Burst geometry is needed only while a spark is in flight.
        const ang = r1 * Math.PI * 2;
        const dist = s.radius * Math.sqrt(0.08 + 0.92 * r2);
        const bx = s.burstX + Math.cos(ang) * dist * (pX / pY);
        const by = s.burstY + Math.sin(ang) * dist;
        if (tb < formStart) {
          const u = easeOutCubic(clamp01(tb / burstMs));
          x = s.burstX + (bx - s.burstX) * u;
          y = s.burstY + (by - s.burstY) * u - pY * 0.6 * u * u;
          a = burstA;
        } else {
          const u = clamp01((tb - formStart) / formMs);
          // Settle early, with the original quintic trajectory. Ease the
          // light from burst intensity to the authored gray dot instead
          // of snapping to gray when formation ends.
          const e = 1 - Math.pow(1 - u, 5);
          const bend = Math.sin(u * Math.PI) * (1 - e) * (r3 - 0.5) * pY * 8;
          x = bx + (d.x - bx) * e + bend * (pX / pY) * 0.3;
          y = by - pY * 0.6 + (d.y - (by - pY * 0.6)) * e + bend;
          a = burstA + (d.b - burstA) * easeInOut(u);
        }
      }
      const w = willow(x, y, i);
      out.sparks.push({ x: w.x, y: w.y, a: Math.min(1, a) * w.fade, r: 1 });
      if (fallU > 0 && fallU < 1 && i % 2 === 0) {
        // Grow the streaks out of the falling dot without a brightness
        // jump. Sample both axes of the same earlier willow trajectory.
        const fall = Math.max(pY * 6, y * (0.22 + 0.16 * rnd(plan.key, si, i, 5)));
        const drift = (rnd(plan.key, si, i, 6) - 0.5) * pX * 3;
        for (const back of [0.05, 0.1]) {
          if (trailBudget <= 0) break;
          trailBudget--;
          const ub = Math.max(0, fallU - back);
          out.sparks.push({ x: x + drift * ub, y: y - fall * ub * ub,
            a: Math.min(1, a) * w.fade * (0.4 - back * 2) * trailFade(back), r: 0.6 });
        }
      }
    });
    // --- decorative sparks: burst, fall and fade before the hold ---
    const decoEnd = formEnd;
    if (tb < decoEnd) {
      for (let i = 0; i < s.extra; i++) {
        const r1 = rnd(plan.key, si, i + 100000, 1);
        const r2 = rnd(plan.key, si, i + 100000, 2);
        const ang = r1 * Math.PI * 2;
        const dist = s.radius * (0.85 + 0.45 * r2);
        const u = clamp01(tb / decoEnd);
        const e = easeOutCubic(Math.min(1, tb / (burstMs * 1.6)));
        const x = s.burstX + Math.cos(ang) * dist * (pX / pY) * e;
        const y = s.burstY + Math.sin(ang) * dist * e - pY * 10 * u * u;
        // Decorative sparks yield to the readable word sooner, without
        // changing the plan, burst radius, or particle budget.
        const a = (1 - u) ** 2 * (0.5 + 0.5 * r2);
        if (a > 0.02) out.sparks.push({ x, y, a, r: 0.75 });
      }
    }
  });
  return out;
}
