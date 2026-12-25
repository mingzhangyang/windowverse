import type { AnimationTriple } from "../engine/animation/effects";
import { presentationFor, openingFor, presentationAt, presentationDuration } from "../engine/animation/presentation";
import { hasCityResponse, planSchedule, resolveTriple, scheduleAt, type Schedule, type SegmentTiming } from "../engine/animation/schedule";
import { aspectRatioValue, LIMITS, validateShowConfig, type Scene, type ShowConfig } from "../engine/config/showConfig";
import { segmentGraphemes } from "../engine/glyph/glyph";
import { tokenizeLatin } from "../engine/glyph/latinWords";
import type { CameraMode } from "../engine/renderer/camera";
import { resolveWeather } from "../engine/renderer/weather";
import { getTheme } from "../engine/themes/themes";
import { letterConfig, type Letter, type Mood } from "./document";

interface Style extends AnimationTriple, SegmentTiming { camera: CameraMode }

const styles: Record<Mood, Style> = {
  longing: { camera: "push-in", enter: "sunrise", hold: "breathe", exit: "fade", enterMs: 1400, holdMs: 2500, exitMs: 900 },
  love: { camera: "slow-zoom-out", enter: "starfall", hold: "heartbeat", exit: "fade", enterMs: 1000, holdMs: 2200, exitMs: 1800 },
  birthday: { camera: "rise", enter: "domino", hold: "twinkle", exit: "ripple-contract", enterMs: 550, holdMs: 1100, exitMs: 450 },
  goodnight: { camera: "slow-zoom-out", enter: "fade-in", hold: "breathe", exit: "fade", enterMs: 950, holdMs: 2100, exitMs: 2000 },
  gratitude: { camera: "pan", enter: "city-relay", hold: "building-wave", exit: "fade", enterMs: 1600, holdMs: 1900, exitMs: 800 },
  memorial: { camera: "fixed", enter: "fade-in", hold: "static", exit: "fade", enterMs: 1800, holdMs: 4200, exitMs: 1600 },
};

interface Span { startMs: number; endMs: number }
export interface Shot extends Span {
  paragraphId: string;
  emphasis: boolean;
  holdAtMs: number;
  exitAtMs: number;
}

export interface ShowPerformance {
  mood: Mood;
  config: ShowConfig;
  schedule: Schedule;
  durationMs: number;
  body: Span;
  shots: Shot[];
  tracks: {
    camera: Span & { mode: string };
    lighting: (Span & AnimationTriple & { cityResponse: boolean })[];
    typography: (Span & { text: string; paragraphId: string; emphasis: boolean })[];
    atmosphere: Span & ReturnType<typeof resolveWeather>;
    audio: { atMs: number; cue: "opening" | "paragraph" | "emphasis" | "return"; paragraphId?: string }[];
  };
}

/** Balance pages within a paragraph, keeping grapheme clusters intact.
 * The reader still shows the original paragraph boundaries. */
function pagesFor(letter: Letter, columns: number) {
  return letter.paragraphs.flatMap(paragraph => {
    const glyphs = segmentGraphemes(paragraph.text);
    const count = Math.ceil(glyphs.length / columns);
    return Array.from({ length: count }, (_, i) => {
      const start = Math.ceil(i * glyphs.length / count);
      const end = Math.ceil((i + 1) * glyphs.length / count);
      return { paragraph, text: glyphs.slice(start, end).join(""), length: end - start, last: i === count - 1 };
    });
  });
}

const LATIN_LETTER = /\p{Script=Latin}/u;
const LETTER = /\p{L}/u;

/** True when the letter has Latin words and no letters of another script
 * (CJK and the like). Digits, punctuation and emoji do not decide it. */
export function isLatinLetter(letter: Letter): boolean {
  let latin = false;
  for (const paragraph of letter.paragraphs) {
    for (const token of tokenizeLatin(paragraph.text)) {
      if (token.kind === "latin") latin ||= LATIN_LETTER.test(token.text);
      else if (token.kind === "glyph" && LETTER.test(token.text)) return false;
    }
  }
  return latin;
}

/** Can the city show each of these lines at once, on one screen? Asks the
 * planner, so the answer holds for the engine, the preview and the recipient. */
function fitsWhole(base: ShowConfig, lines: string[]): boolean {
  return planSchedule({ ...base, scenes: lines.map(text => ({ text })),
    playback: { ...base.playback, mode: "whole" } }).segments.length === lines.length;
}

export function directLetter(letter: Letter): ShowPerformance {
  const { skyLetter, ...base } = letterConfig(letter);
  const mode = presentationFor(base);
  const opening = openingFor(mode);
  const style = { ...styles[skyLetter.mood] };
  // An all-Latin letter rides in like a train: one continuous strip per
  // paragraph, letters packed by word, instead of short facade pages that
  // treat every letter as a Chinese character and split words apart.
  // Director "2" lets every letter ride in this way. Director "3" keeps that
  // for a line too long for the city, such as 圣诞快乐！ on four towers, which
  // director "1" split across two pages with a dark gap between. A letter
  // whose every paragraph fits lights up whole again, paced by its mood.
  let pages = pagesFor(letter, LIMITS.textLength);
  const paged = letter.directorVersion === "1";
  const rides = isLatinLetter(letter) || letter.directorVersion === "2" ||
    (!paged && !fitsWhole(base, pages.map(page => page.text)));
  // Try shorter lines before accepting the engine's per-character fallback.
  // Keep paragraph identity and obey the existing 32-scene budget.
  const maxColumns = rides || !paged ? 0 : aspectRatioValue(letter.aspectRatio) < 1 ? 3 : 5;
  for (let columns = maxColumns; columns >= 1; columns--) {
    const candidate = pagesFor(letter, columns);
    if (candidate.length > LIMITS.scenes) break;
    pages = candidate;
    if (fitsWhole(base, pages.map(page => page.text))) break;
  }
  if (mode === "2" && letter.mood === "longing" && !rides) {
    // Keep the long breath for a single line. Split screens need a second reading pause.
    if (pages.length === 1 && pages[0]!.length <= 5)
      Object.assign(style, { enterMs: 5000, holdMs: 4000, exitMs: 4000 });
    else if (pages.length === 2)
      Object.assign(style, { enterMs: 2500, holdMs: 2600, exitMs: 1400 });
  }
  if (mode === "2" && !rides && pages.length <= 2) {
    // Give short messages room for the mood's gesture, without multiplying
    // the slower timings across a long letter.
    switch (letter.mood) {
      case "love": Object.assign(style, { enterMs: 1800, holdMs: 3200, exitMs: 2400 }); break;
      case "birthday": Object.assign(style, { enterMs: 720, holdMs: 1800, exitMs: 720 }); break;
      case "goodnight": Object.assign(style, { enterMs: 2500, holdMs: 3200, exitMs: 3750 }); break;
      case "gratitude": Object.assign(style, { enterMs: 2560, holdMs: 2560, exitMs: 1280 }); break;
      case "memorial": Object.assign(style, { enterMs: 3200, holdMs: 4800, exitMs: 3200 }); break;
    }
  }
  const scenes: Scene[] = pages.map(({ paragraph, text, length, last }) => {
    const pause = last && paragraph.emphasis ? 1200 : 0;
    const readable = Math.max(style.holdMs, 600 + 280 * length) + pause;
    return {
      text, durationMs: paragraph.durationMs ?? letter.overrides?.holdMs ?? readable,
      enter: paragraph.enter, hold: paragraph.hold, exit: paragraph.exit,
    };
  });
  const { camera, ...timing } = style;
  const lens = { ...letter.camera };
  if (lens.mode === "auto" && (!(letter.textFit && lens.track) ||
      (mode === "2" && letter.mood === "memorial"))) lens.mode = camera;
  const config: ShowConfig = {
    ...base, scenes, camera: lens,
    playback: rides
      ? { ...base.playback, mode: "scroll", scrollDirection: "rtl", latinUnits: "word", ...timing, ...letter.overrides }
      : { ...base.playback, mode: "whole", ...timing, ...letter.overrides },
    ...(letter.mood === "love" ? { finale: "city" as const } : {}),
  };
  const valid = validateShowConfig(config);
  if (!valid.ok) throw new Error(valid.errors.join("; "));
  const schedule = planSchedule(config);
  const durationMs = presentationDuration(schedule.totalMs, schedule.loop, mode);
  const body = { startMs: opening, endMs: opening + schedule.totalMs };
  const shots = schedule.segments.map(seg => {
    const paragraph = pages[seg.sceneIndex]!.paragraph;
    const startMs = opening + seg.startMs;
    const holdAtMs = startMs + seg.enterMs;
    return { paragraphId: paragraph.id, emphasis: !!paragraph.emphasis,
      startMs, holdAtMs, exitAtMs: holdAtMs + seg.holdMs, endMs: opening + seg.endMs };
  });
  const audio: ShowPerformance["tracks"]["audio"] = [{ atMs: 0, cue: "opening" }];
  for (const [i, shot] of shots.entries()) {
    if (shot.paragraphId !== shots[i - 1]?.paragraphId) audio.push({
      atMs: shot.startMs, cue: shot.emphasis ? "emphasis" : "paragraph", paragraphId: shot.paragraphId,
    });
  }
  if (!schedule.loop) audio.push({ atMs: body.endMs, cue: "return" });
  const tracks = {
    camera: { ...body, mode: config.camera.mode },
    atmosphere: { startMs: 0, endMs: durationMs, ...resolveWeather(config.weather, getTheme(config.theme).weather) },
    lighting: shots.map(({ startMs, endMs }, i) => ({
      startMs, endMs, ...resolveTriple(config, scenes[schedule.segments[i]!.sceneIndex]),
      cityResponse: hasCityResponse(config, schedule, i),
    })),
    typography: shots.map(({ startMs, endMs, paragraphId, emphasis }, i) => ({
      startMs, endMs, paragraphId, emphasis, text: schedule.segments[i]!.text,
    })),
    audio,
  };
  return { mood: letter.mood, config, schedule, body, durationMs, shots, tracks };
}

/** Track positions use first-pass coordinates. Only the body repeats. */
export function performanceAt(show: ShowPerformance, elapsedMs: number) {
  const { schedule, tracks } = show;
  const moment = presentationAt(elapsedMs, schedule.totalMs, schedule.loop, presentationFor(show.config), show.config.playback.lowMotion);
  const at = moment.phase === "letter" ? scheduleAt(schedule, moment.contentMs) : null;
  const index = at?.segment.index;
  // Return the current cue, not only an exact timestamp hit. A consumer
  // can key on (cycle, atMs) even when frames straddle a cue or a seek.
  let audio = tracks.audio[0]!;
  for (const cue of tracks.audio) {
    if (cue.atMs > moment.positionMs) break;
    audio = cue;
  }
  return {
    moment, at, camera: tracks.camera, atmosphere: tracks.atmosphere,
    lighting: index === undefined ? null : tracks.lighting[index],
    typography: index === undefined ? null : tracks.typography[index],
    audio: moment.phase === "done" ? null : audio,
  };
}
