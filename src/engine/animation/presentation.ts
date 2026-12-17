// U18a: a one-time cinematic prologue, then the existing letter schedule.
// All times are show-time; looping skips the prologue after the first pass.
export const OPENING_MS = 2400;
/** The bustling city ("灯火通明") holds for CITY_MS, then hushes until HUSH_END_MS. */
export const CITY_MS = 1400;
export const HUSH_END_MS = 2100;
export const CLOSING_MS = 1600;
export type Presentation = boolean | "2";
export const FULL = { piano: 3000, relay: 6000, opening: 10000, closing: 3000 };
export function presentationFor(config?: { camera: { track?: string }; city: { textFit?: string } } | null): Presentation {
  return config?.camera?.track === "2" && config.city.textFit ? "2" : true;
}
export const openingFor = (mode: Presentation) => mode === "2" ? FULL.opening : mode ? OPENING_MS : 0;
const closingFor = (mode: Presentation) => mode === "2" ? FULL.closing : mode ? CLOSING_MS : 0;
export type PresentationPhase = "city" | "hush" | "silence" | "letter" | "return" | "done";
export interface PresentationMoment {
  phase: PresentationPhase;
  contentMs: number;
  positionMs: number;
  cycle: number;
  ambientMix: number; // 0 = normal city; 1 = hushed city
  /** Prologue bustle: 1 = the brightly lit city, 0 = none. During the hush it
   *  falls linearly; each window switches off as it passes its own threshold. */
  bustle: number;
}
const ease = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
export function presentationDuration(content: number, loop: boolean, enabled: Presentation): number {
  return content > 0 ? content + openingFor(enabled) + (loop ? 0 : closingFor(enabled)) : 0;
}
export function presentationAt(time: number, content: number, loop: boolean, enabled: Presentation, reduced = false): PresentationMoment {
  const t = Math.max(0, time);
  const opening = openingFor(enabled);
  const duration = presentationDuration(content, loop, enabled);
  if (content <= 0) return { phase: "done", contentMs: 0, positionMs: 0, cycle: 0, ambientMix: 0, bustle: 0 };
  if (t < opening) {
    if (enabled === "2") {
      const settle = ease((t - opening + 1600) / 1600);
      return { phase: "city", contentMs: 0, positionMs: t, cycle: 0, ambientMix: settle,
        bustle: ease((t - FULL.piano) / 3800) * (1 - settle) };
    }
    const phase = t < CITY_MS ? "city" : t < HUSH_END_MS ? "hush" : "silence";
    const hush = (t - CITY_MS) / (HUSH_END_MS - CITY_MS);
    const ambientMix = reduced ? ease(t / HUSH_END_MS) : ease(hush);
    // Reduced motion fades the extra lights as one gentle ramp (renderer).
    const bustle = reduced ? 1 - ease(hush) : 1 - Math.max(0, Math.min(1, hush));
    return { phase, contentMs: 0, positionMs: t, cycle: 0, ambientMix, bustle };
  }
  const local = t - opening;
  if (loop || local < content) {
    const cycle = loop ? Math.floor(local / content) : 0;
    return { phase: "letter", contentMs: local, positionMs: opening + (loop ? local % content : local), cycle, ambientMix: 1, bustle: 0 };
  }
  const phase = t < duration ? "return" : "done";
  return { phase, contentMs: content, positionMs: Math.min(t, duration), cycle: 0,
    ambientMix: phase === "return" ? 1 - ease((local - content) / closingFor(enabled)) : 0, bustle: 0 };
}
/** Map a scrubber position to the active cycle; only explicit replay reopens it. */
export function presentationSeek(position: number, elapsed: number, content: number, loop: boolean, enabled: Presentation): number {
  const duration = presentationDuration(content, loop, enabled);
  if (!loop || content <= 0) return Math.max(0, Math.min(duration, position));
  const opening = openingFor(enabled);
  const cycle = presentationAt(elapsed, content, loop, enabled).cycle;
  const bounded = Math.max(cycle > 0 ? opening : 0, Math.min(duration - 0.000001, position));
  return cycle * content + bounded;
}
