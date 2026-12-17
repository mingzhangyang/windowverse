import { CITY_MS, FULL, presentationFor } from "../engine/animation/presentation";
import { hasCityResponse, resolveTriple, type Schedule } from "../engine/animation/schedule";
import type { ShowConfig, ThemeId } from "../engine/config/showConfig";
import type { Mood } from "../letter/document";
import type { ShowPerformance } from "../letter/director";
import { segmentGraphemes } from "../engine/glyph/glyph";
import { getTheme } from "../engine/themes/themes";

/** Root pitch (Hz) of each theme's pentatonic scale and the bed's character. */
export const THEME_TONES: Record<ThemeId, { root: number; minor: boolean; bed: number; noise: number }> = {
  "midnight-gold": { root: 293.66, minor: false, bed: 0.05, noise: 0.012 }, // D
  "neon-future": { root: 220.0, minor: true, bed: 0.05, noise: 0.018 }, // A minor
  "moonlit-city": { root: 329.63, minor: false, bed: 0.045, noise: 0.01 }, // E
  "winter-letter": { root: 392.0, minor: false, bed: 0.04, noise: 0.014 }, // G
  "harbor-lights": { root: 261.63, minor: false, bed: 0.05, noise: 0.02 }, // C, more water
  "minimal-noir": { root: 246.94, minor: true, bed: 0.035, noise: 0.008 }, // B minor
  "painted-night": { root: 349.23, minor: false, bed: 0.045, noise: 0.016 }, // F, soft rain bed
  "starry-night": { root: 311.13, minor: false, bed: 0.05, noise: 0.012 }, // E-flat, a wider night
};

const MAJOR = [0, 2, 4, 7, 9];
const MINOR = [0, 3, 5, 7, 10];
/** A gentle, repeating contour over the scale (degree indices, 0..9). */
const CONTOUR = [0, 2, 4, 3, 5, 4, 7, 6, 2, 4, 3, 1];

/** Frequency (Hz) of the note for unit `index` in `themeId`. Deterministic. */
export function noteFrequency(index: number, themeId: string | undefined, firework = false): number {
  const tone = THEME_TONES[getTheme(themeId).id];
  const scale = tone.minor ? MINOR : MAJOR;
  const step = CONTOUR[((index % CONTOUR.length) + CONTOUR.length) % CONTOUR.length]!;
  const semis = scale[step % 5]! + 12 * Math.floor(step / 5) - (firework ? 12 : 0);
  return tone.root * Math.pow(2, semis / 12);
}

export type Track = "ambient" | "city" | "lights" | "music";
export interface Voice {
  atMs: number;
  track: Exclude<Track, "ambient">;
  hz: number;
  wave: OscillatorType;
  level: number;
  lengthMs: number;
}

const styles: Record<Mood, { beat: number; wave: OscillatorType; step: number; sustain: number }> = {
  longing:   { beat: 1000, wave: "sine",     step: 1, sustain: 1.8 },
  love:      { beat: 720,  wave: "triangle", step: 2, sustain: 1.6 },
  birthday:  { beat: 360,  wave: "triangle", step: 3, sustain: 0.9 },
  goodnight: { beat: 1250, wave: "sine",     step: 1, sustain: 2.1 },
  gratitude: { beat: 640,  wave: "triangle", step: 1, sustain: 1.3 },
  memorial:  { beat: 1600, wave: "sine",     step: -1, sustain: 1.5 },
};

// Indices into the theme contour. Leave air between the outer voices
// for goodnight and memorial, and answer the birthday melody higher.
const cadence: Record<Mood, number[]> = {
  longing: [0, 1, 3, 4], love: [0, 2, 3, 4], birthday: [0, 3, 4, 7],
  goodnight: [0, 3, 4], gratitude: [0, 1, 3], memorial: [0, 3, 4],
};

/** First-pass show milliseconds. Only [opening, bodyEnd) repeats. */
/** `openingMs` is the engine's opening (engine.openingMs), the body's origin. */
export function arrange(config: ShowConfig, schedule: Schedule, fireworks: boolean[], openingMs: number,
  show?: ShowPerformance, reducedMotion = false) {
  const mood = show?.mood ?? "longing";
  const style = styles[mood];
  const root = THEME_TONES[config.theme].root;
  const events: Voice[] = [];
  const mode = presentationFor(config);
  const opening = openingMs;
  const bodyEnd = opening + schedule.totalMs;
  const cues = new Set(show?.tracks.audio.map(c => c.atMs));
  const city = (atMs: number, lengthMs: number, hz: number) => {
    events.push({ atMs, lengthMs, hz, track: "city", wave: "triangle", level: 0.075 });
  };
  if (mode === "2") {
    // Short upper partials leave the first hammer strike alone in the room.
    for (const [ratio, level, lengthMs] of [[1, .13, 3500], [2.001, .044, 1350], [3.008, .018, 480]] as const)
      events.push({ atMs: FULL.piano, hz: root * ratio, level, lengthMs, track: "music", wave: "sine" });
    for (let n = 0; FULL.relay + n * style.beat < opening; n++) {
      events.push({ atMs: FULL.relay + n * style.beat, track: "music", wave: style.wave,
        hz: noteFrequency(n * style.step, config.theme) / 2, level: .085, lengthMs: style.beat * style.sustain });
    }
  } else city(0, CITY_MS, root / 2);
  // Single-pass recording adds a return even for an authored loop.
  city(bodyEnd, mode === "2" ? FULL.closing : 1400, root / 4);
  let seed = config.seed;
  for (const seg of schedule.segments) {
    const i = seg.index;
    const start = opening + seg.startMs;
    const duration = seg.endMs - seg.startMs;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const accent = !!show?.shots[i]?.emphasis;
    const index = i * style.step + (seed % 3) + (accent ? 2 : 0);
    const pitch = (step: number) => noteFrequency(step, config.theme);
    const hz = pitch(index) * (fireworks[i] ? 0.5 : 1);
    const lengthMs = Math.min(duration, style.beat * style.sustain);
    events.push({ atMs: start, track: "lights", hz, wave: style.wave, level: accent ? 0.16 : 0.11, lengthMs });
    // Low motion lights a line's glyphs together (no writingCount): one note.
    if (mode === "2" && !reducedMotion && seg.kind === "unit") {
      const count = segmentGraphemes(seg.text).length;
      if (resolveTriple(config, config.scenes[seg.sceneIndex]).enter === "sunrise" && seg.enterMs / count >= 180) {
        for (let n = 1; n < count; n++)
          events.push({ atMs: start + n * seg.enterMs / count, hz: pitch(index + n), level: .105,
            track: "lights", wave: style.wave, lengthMs });
      }
    }
    if (mode === "2" && i === schedule.segments.length - 1 && !fireworks[i]) {
      const peak = seg.kind === "scroll" ? seg.holdMs / 2 : seg.enterMs;
      for (const degree of cadence[mood])
        events.push({ atMs: start + peak, hz: pitch(degree) / (degree ? 2 : 4),
          level: mood === "goodnight" || mood === "memorial" ? .05 : .088,
          track: "music", wave: style.wave, lengthMs: Math.min(8000, duration - peak) });
    }
    if (fireworks[i] || cues.has(start) || (!show && schedule.segments[i - 1]?.sceneIndex !== seg.sceneIndex)) {
      city(start, Math.min(duration, 950), root / (accent ? 2 : 4));
    }
    if (hasCityResponse(config, schedule, i)) city(start + duration - seg.exitMs, seg.exitMs, root);
    // Leave the attack clear for the light. Accented pages answer an octave higher.
    for (let beat = 1; beat * style.beat < duration; beat++) {
      const offset = beat * style.beat;
      if (mode === "2" && offset >= duration - seg.exitMs) break;
      events.push({ atMs: start + offset, track: "music", wave: style.wave,
        hz: pitch(index + beat * style.step) / (accent ? 2 : 4), level: 0.055,
        lengthMs: Math.min(duration - offset, style.beat * style.sustain) });
    }
  }
  return events.sort((a, b) => a.atMs - b.atMs);
}
