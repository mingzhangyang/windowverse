// Animator: the single place where animation effects meet frames (§7).
// It transforms a static MapResult into an animated one for a given
// (phase, progress) and hands it to the renderer's pure computeFrame —
// so animated frames inherit ambient life, text-over-ambient priority and
// determinism for free. Frame state is a pure function of (loaded show,
// show-time): same inputs, same lit map, after any seek path.
import type { City } from "../city/city";
import type { MapResult } from "../mapping/mapper";
import { computeFrame, type BustleOpts, type FrameResult } from "../renderer/renderer";
import {
  ENTER_EFFECTS,
  EXIT_EFFECTS,
  HOLD_EFFECTS,
  clamp01,
  easeInOut,
  windowRand,
  type AnimationTriple,
  type WindowContext,
} from "./effects";
import type { SchedulePhase } from "./schedule";

/**
 * Build the WindowContext of every placement in a map. Glyph space is the
 * map's own logical facade space: columns counted across display buildings
 * in order (gap-preserving, as in the mapper), rows as placed.
 */
export function buildContexts(city: City, map: MapResult, seed: number): Map<string, WindowContext> {
  const display = city.buildings.filter((b) => b.isDisplay);
  const buildingOrder = new Map(display.map((b, i) => [b.id, i]));
  const colBase = new Map<string, number>();
  let acc = 0;
  for (const b of display) { colBase.set(b.id, acc); acc += b.windowCols; }
  const totalCols = Math.max(1, acc);
  const totalRows = Math.max(1, ...map.placements.map((p) => p.row + 1), 1);
  const maxGx = Math.max(1, totalCols - 1);
  const maxGy = Math.max(1, totalRows - 1);
  const out = new Map<string, WindowContext>();
  for (const p of map.placements) {
    const key = `${p.buildingId}:${p.row}:${p.col}`;
    const gx = (colBase.get(p.buildingId) ?? 0) + p.col;
    const gy = p.row;
    const nx = gx / maxGx;
    const ny = gy / maxGy;
    const dx = nx - 0.5;
    const dy = ny - 0.5;
    const bIdx = buildingOrder.get(p.buildingId) ?? 0;
    out.set(key, {
      key,
      buildingId: p.buildingId,
      buildingIndex: bIdx,
      buildingNorm: display.length > 1 ? bIdx / (display.length - 1) : 0,
      row: p.row,
      col: p.col,
      gx,
      gy,
      nx,
      ny,
      dist: clamp01(Math.sqrt(dx * dx + dy * dy) / Math.SQRT1_2),
      order: (gy * totalCols + gx) / Math.max(1, totalRows * totalCols - 1),
      rand: windowRand(seed, key),
      lit: p.brightness,
    });
  }
  return out;
}

export interface MorphAnalysis {
  shared: number;
  onlyA: number;
  onlyB: number;
  /** facade keys lit in both maps — these windows never turn off (§7.3) */
  sharedKeys: Set<string>;
}

const LIT_THRESHOLD = 0.1;
/** Facade-level morph analysis: windows are identified by building:row:col. */
export function analyzeMorph(a: MapResult, b: MapResult): MorphAnalysis {
  const keysA = new Map<string, number>();
  for (const p of a.placements) if (p.brightness > LIT_THRESHOLD) keysA.set(`${p.buildingId}:${p.row}:${p.col}`, p.brightness);
  const keysB = new Map<string, number>();
  for (const p of b.placements) if (p.brightness > LIT_THRESHOLD) keysB.set(`${p.buildingId}:${p.row}:${p.col}`, p.brightness);
  const sharedKeys = new Set<string>();
  for (const k of keysA.keys()) if (keysB.has(k)) sharedKeys.add(k);
  return {
    shared: sharedKeys.size,
    onlyA: keysA.size - sharedKeys.size,
    onlyB: keysB.size - sharedKeys.size,
    sharedKeys,
  };
}

/**
 * Morph transition (§7.3): windows lit in both glyphs stay lit at full
 * strength for the whole transition; only the symmetric difference
 * animates (A-only fades out, B-only fades in).
 */
export function morphPlacements(a: MapResult, b: MapResult, progress: number): MapResult["placements"] {
  const { sharedKeys } = analyzeMorph(a, b);
  const out = new Map<string, { buildingId: string; row: number; col: number; brightness: number }>();
  const fadeOut = 1 - easeInOut(progress);
  const fadeIn = easeInOut(progress);
  for (const p of a.placements) {
    const key = `${p.buildingId}:${p.row}:${p.col}`;
    const m = sharedKeys.has(key) ? 1 : fadeOut;
    if (m > 0) out.set(key, { ...p, brightness: p.brightness * m });
  }
  for (const p of b.placements) {
    const key = `${p.buildingId}:${p.row}:${p.col}`;
    if (sharedKeys.has(key)) {
      const prev = out.get(key);
      const from = prev?.brightness ?? p.brightness;
      const peak = Math.max(from, p.brightness);
      const brightness = progress <= 0.5
        ? from + (peak - from) * easeInOut(progress * 2)
        : peak + (p.brightness - peak) * easeInOut((progress - 0.5) * 2);
      out.set(key, { ...p, brightness });
    } else if (fadeIn > 0) {
      // A faint antialiased window may exist in both maps without being
      // a shared strong stroke. Blend both contributions, not just B.
      const brightness = (out.get(key)?.brightness ?? 0) + p.brightness * fadeIn;
      out.set(key, { ...p, brightness });
    }
  }
  return [...out.values()];
}

export interface AnimatedFrameArgs {
  writingCount?: number;
  map: MapResult;
  /** next segment's map — required for the morph exit */
  nextMap?: MapResult | null;
  phase: SchedulePhase;
  progress: number;
  timeMs: number;
  triple: AnimationTriple;
  seed: number;
  reducedMotion?: boolean;
  ambientScale?: number;
  textColor?: string;
  /** theme ambient palette (§9): remaps seeded ambient window colors */
  ambientPalette?: readonly string[];
  /** U18a prologue: the bustling city's extra lights */
  bustle?: BustleOpts;
  /** U19a: after-hours suites kept lit on the mid-ground towers */
  cityLights?: BustleOpts;
}

/**
 * Compute the animated frame for one segment at (phase, progress).
 * Pure: no clocks, no RNG state — per-window randomness comes from the
 * seeded windowRand in each context.
 */
export function computeAnimatedFrame(city: City, args: AnimatedFrameArgs): FrameResult {
  const { map, phase, progress, timeMs, triple, seed } = args;
  const reduced = args.reducedMotion ?? false;
  let placements: MapResult["placements"];
  let colorByKey: Map<string, string> | null = null;

  if (phase === "exit" && triple.exit === "morph" && args.nextMap) {
    placements = morphPlacements(map, args.nextMap, progress);
  } else if (phase === "done") {
    placements = [];
  } else {
    const ctxs = buildContexts(city, map, seed);
    const fn: (ctx: WindowContext, p: number, t: number) => { m: number; color?: string } =
      phase === "enter" ? ENTER_EFFECTS[triple.enter]
      : phase === "hold" ? HOLD_EFFECTS[triple.hold]
      : EXIT_EFFECTS[triple.exit];
    placements = [];
    colorByKey = new Map();
    // U18d: motion in cells covers the same world distance on finer panes.
    const cells = 1 / (city.windowScale ?? 1);
    for (const p of map.placements) {
      const key = `${p.buildingId}:${p.row}:${p.col}`;
      const ctx = ctxs.get(key)!;
      const local = args.writingCount
        ? clamp01(progress * args.writingCount - (p.glyph ?? 0)) : progress;
      const out = fn(ctx, local, timeMs);
      let m = out.m;
      // Reduced motion: damp hold oscillation amplitude (§7).
      if (reduced && phase === "hold") m = 1 - (1 - m) * 0.35;
      let row = p.row;
      let col = p.col;
      if (phase === "exit" && !reduced) {
        if (triple.exit === "gravity-fall") {
          // Brightness migrates downward: the lit pattern sinks by whole
          // rows (quadratic in progress) and fades as it falls (§7.3).
          const drop = Math.floor(progress * progress * 6 * cells);
          row += drop;
          const b = city.buildings.find((x) => x.id === p.buildingId);
          if (b && row >= b.windowRows) continue;
        } else if (triple.exit === "particle-disintegrate") {
          // Seeded scatter: each window drifts by a deterministic offset
          // that grows with progress while it fades.
          const r2 = windowRand(seed ^ 0x9e3779b9, key);
          row += Math.round((ctx.rand - 0.5) * progress * 4 * cells);
          col += Math.round((r2 - 0.5) * progress * 4 * cells);
          const b = city.buildings.find((x) => x.id === p.buildingId);
          if (!b || row < 0 || row >= b.windowRows || col < 0 || col >= b.windowCols) continue;
        }
      }
      const brightness = p.brightness * m;
      if (brightness <= 0.01) continue;
      placements.push({ buildingId: p.buildingId, row, col, brightness });
      if (out.color) colorByKey.set(`${p.buildingId}:${row}:${col}`, out.color);
    }
  }

  const frame = computeFrame(
    city,
    { placements, fallback: map.fallback, reason: map.reason, usedCols: map.usedCols, usedRows: map.usedRows },
    1,
    timeMs,
    { ambientScale: args.ambientScale, textColor: args.textColor, ambientPalette: args.ambientPalette, bustle: args.bustle, cityLights: args.cityLights },
  );
  if (colorByKey && colorByKey.size) {
    for (const [key, fw] of frame.lit) {
      if (!fw.isText) continue;
      const c = colorByKey.get(key);
      if (c) frame.lit.set(key, { ...fw, color: c });
    }
  }
  return frame;
}
