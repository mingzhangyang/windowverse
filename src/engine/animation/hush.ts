// U8 · "The city holds its breath": while a unit is lit, the ambient
// windows ease down so the letter stands out; they ease back as it leaves.
// Closed-form in show time (seek, export and poster are exact).
import type { Schedule, ScheduleAt } from "./schedule";
import { MAX_FLASH_HZ, MAX_PLAYBACK_SPEED } from "./effects";

/** Time for the city to hush at the start of a unit. */
export const HUSH_IN_MS = 300;
/** Between two units the city only half exhales, so a word-by-word show
 *  breathes gently instead of flashing the whole skyline between words. */
export const HUSH_BETWEEN = 0.5;

const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Hush level 0..1 at a schedule position (0 = normal city, 1 = fully hushed).
 * `hasPrevious`: a unit lit immediately before this one (the city is still
 * half hushed when this one enters). `hasNext`: a unit follows directly
 * (this one's exit only half relaxes the city).
 */
export function hushLevelAt(at: ScheduleAt, hasPrevious: boolean, hasNext: boolean): number {
  if (at.phase === "done") return 0;
  const seg = at.segment;
  const relaxed = hasNext ? 1 - HUSH_BETWEEN : 0;
  if (seg.kind === "scroll") {
    // One continuous hold: hush in at the start, relax over the last 300 ms.
    const dur = Math.max(1, seg.endMs - seg.startMs);
    const local = at.segmentProgress * dur;
    const start = hasPrevious ? 1 - HUSH_BETWEEN : 0;
    const inK = start + (1 - start) * ease(local / Math.min(HUSH_IN_MS, dur / 2));
    const outK = 1 - (1 - relaxed) * ease((local - (dur - Math.min(HUSH_IN_MS, dur / 2))) / Math.min(HUSH_IN_MS, dur / 2));
    return Math.min(inK, outK);
  }
  if (at.phase === "enter") {
    const start = hasPrevious ? 1 - HUSH_BETWEEN : 0;
    const local = at.progress * seg.enterMs;
    const span = Math.max(1, Math.min(HUSH_IN_MS, seg.enterMs || HUSH_IN_MS));
    return start + (1 - start) * ease(local / span);
  }
  if (at.phase === "hold") return 1;
  // exit: relax with the text fading out
  return 1 - (1 - relaxed) * ease(at.progress);
}

/** Ceiling for the hushed ambient scale, relative to the lit text: the
 *  mean brightness of the unit's text windows × lighting.brightness. Lit
 *  ambient windows average ~0.48 × scale, so at most 0.62 × text keeps
 *  glyph windows ≥3× the other windows even through a breathing hold dip,
 *  at the maximum ambient setting, and for faint antialiased glyphs (♡). */
export const HUSH_CEILING = 0.62;

/**
 * Ambient scale at a hush level. Fully hushed, ambient windows drop to the
 * theme's `hush` fraction (`ART_DIRECTION.hush`), and never above
 * HUSH_CEILING × `textLevel`; level 0 leaves the scale untouched.
 */
export function hushedAmbientScale(scale: number, level: number, hush: number, textLevel: number): number {
  const k = Math.min(1, Math.max(0, level));
  if (k === 0) return scale;
  const target = Math.min(scale * hush, HUSH_CEILING * textLevel);
  return scale + (Math.min(scale, target) - scale) * k;
}

/** One city-wide pulse per segment. Reserve its minimum real-time period
 * at the maximum transport speed, even if speed changes mid-show. */
export function canPulseHush(schedule: Schedule): boolean {
  return schedule.segments.every(seg =>
    (seg.endMs - seg.startMs) / MAX_PLAYBACK_SPEED >= 1000 / MAX_FLASH_HZ);
}

/** Interpolate actual scales, not just hush levels. Both sides of a unit
 * boundary use the same half-exhale from the brighter of the two targets.
 * Undefined neighbors are the initial/final resting city. */
export function hushScaleAt(at: ScheduleAt, scale: number, target: number,
  previousTarget?: number, nextTarget?: number): number {
  if (at.phase === "done") return scale;
  const entering = at.phase === "enter" || (at.segment.kind === "scroll" && at.segmentProgress < 0.5);
  const neighbor = entering ? previousTarget : nextTarget;
  const boundaryLevel = neighbor === undefined ? 0 : 1 - HUSH_BETWEEN;
  const boundary = neighbor === undefined ? scale
    : scale + (Math.max(target, neighbor) - scale) * boundaryLevel;
  const level = hushLevelAt(at, previousTarget !== undefined, nextTarget !== undefined);
  return boundary + (target - boundary) * ((level - boundaryLevel) / (1 - boundaryLevel));
}

/** Mean of the brightness values that light a window (> 0.01). */
export function meanLit(values: Iterable<number>, fallback: number): number {
  let sum = 0;
  let n = 0;
  for (const v of values) if (v > 0.01) { sum += v; n++; }
  return n ? sum / n : fallback;
}
