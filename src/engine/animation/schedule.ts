// Deterministic scene schedule (spec §6/§7). Scenes are segmented into
// playback segments by mode; every segment gets explicit enter/hold/exit
// durations on a single show-time axis. The frame state at time t is a pure
// function of this schedule — no wall clock anywhere.
import { segmentGraphemes } from "../glyph/glyph";
import { aspectRatioValue, type PlaybackMode, type Scene, type ShowConfig } from "../config/showConfig";
import { getPreset } from "./presets";
import { CityGenerator, GOLD_LAYOUT, NOIR_LAYOUT, NEON_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, WINTER_LAYOUT, isBlueprintLayout, resolveLayout } from "../city/city";
import { cityFromBlueprint } from "../city/cityFromBlueprint";
import { MINIMAL_NOIR_V1 } from "../city/minimalNoirBlueprint";
import { NEON_FUTURE_V1 } from "../city/neonFutureBlueprint";
import { HARBOR_LIGHTS_V1 } from "../city/harborLightsBlueprint";
import { MOONLIT_CITY_V1 } from "../city/moonlitCityBlueprint";
import { WINTER_LETTER_V1 } from "../city/winterLetterBlueprint";
import { MIDNIGHT_GOLD_V1 } from "../city/midnightGoldBlueprint";
import { windowScale } from "../city/windowGrid";
import type { TextRun } from "../city/textComposition";
import { facadeColumns, widestDisplayBuilding, type ScrollDirection } from "../mapping/scroll";
import { staticGlyphsFit } from "../mapping/staticCapacity";
import type { AnimationTriple } from "./effects";
import { ENTER_IDS, EXIT_IDS, HOLD_IDS, MAX_PLAYBACK_SPEED } from "./effects";
import { FIREWORK_PAGE_DWELL_MS, maxFireworkPages } from "../renderer/fireworks";
import { MAX_FACADE_WORD_LETTERS, SCROLL_LATIN_NOMINAL, latinScrollPlan, longestFacadeWord, longestLatinWord, tokenizeLatin, type TextToken } from "../glyph/latinWords";

/**
 * Split one scene's text into playback segments for a mode (§6):
 * - per-char: grapheme clusters (never UTF-16 code units)
 * - per-word: by the user's segment separator when present in the text,
 *   else by whitespace (EN words), else graphemes (ZH without markers)
 * - per-line: by newline, then by separator when provided
 * - whole / scroll: the scene stays intact
 */
export function segmentSceneText(text: string, mode: PlaybackMode, separator?: string): string[] {
  const sep = separator && separator.length > 0 ? separator : undefined;
  switch (mode) {
    case "per-char":
      return segmentGraphemes(text);
    case "per-word": {
      if (sep && text.includes(sep)) return text.split(sep).filter((s) => s.length > 0);
      if (/\s/.test(text)) return text.split(/\s+/).filter((s) => s.length > 0);
      return segmentGraphemes(text);
    }
    case "per-line": {
      let lines = text.split(/\r?\n/);
      if (sep) lines = lines.flatMap((l) => l.split(sep));
      return lines.filter((s) => s.length > 0);
    }
    default:
      return [text];
  }
}

/** One playback unit of a scene (U7): `glyph` units are lit grapheme by
 *  grapheme on whole-glyph cells as before; a `word` is a Latin word of at
 *  most MAX_FACADE_WORD_LETTERS letters lit whole across display buildings;
 *  a `firework` is a longer Latin word written in the sky. */
export interface SceneUnit {
  text: string;
  kind: "glyph" | "word" | "firework";
}

/**
 * Typed playback units of a scene. With `latinUnits` "word" (U7), in
 * per-char and per-word modes Latin words become one word/firework unit and
 * whitespace is a separator rather than a blank unit; CJK, emoji and
 * symbols keep per-grapheme units (per-char) or their segment (per-word).
 * Without it — every config made before U7 — this is exactly
 * segmentSceneText with every unit a glyph unit.
 */
export function segmentSceneUnits(
  text: string,
  mode: PlaybackMode,
  separator?: string,
  latinUnits?: string,
): SceneUnit[] {
  const glyphs = (list: string[]): SceneUnit[] => list.map((t) => ({ text: t, kind: "glyph" }));
  if (latinUnits !== "word" || (mode !== "per-char" && mode !== "per-word")) {
    return glyphs(segmentSceneText(text, mode, separator));
  }
  const wordUnit = (t: TextToken): SceneUnit => ({
    text: t.text,
    kind: t.letters > MAX_FACADE_WORD_LETTERS ? "firework" : "word",
  });
  if (mode === "per-char") {
    const out: SceneUnit[] = [];
    for (const t of tokenizeLatin(text)) {
      if (t.kind === "space") continue;
      out.push(t.kind === "latin" ? wordUnit(t) : { text: t.text, kind: "glyph" });
    }
    return out;
  }
  // per-word: the user's separator, else whitespace, decides the segments;
  // text with neither is tokenized directly (graphemes + Latin words).
  const sep = separator && separator.length > 0 ? separator : undefined;
  const segments = sep && text.includes(sep)
    ? text.split(sep)
    : /\s/.test(text) ? text.split(/\s+/) : null;
  const out: SceneUnit[] = [];
  if (!segments) {
    for (const t of tokenizeLatin(text)) {
      if (t.kind === "space") continue;
      out.push(t.kind === "latin" ? wordUnit(t) : { text: t.text, kind: "glyph" });
    }
    return out;
  }
  for (const seg of segments) {
    if (!seg.length) continue;
    const tokens = tokenizeLatin(seg);
    if (!tokens.some((t) => t.kind === "latin")) { out.push({ text: seg, kind: "glyph" }); continue; }
    // Mixed segment: Latin words stand alone, the runs between them stay
    // together as one glyph segment (whitespace inside a custom-separator
    // segment is a separator too).
    let run = "";
    const flush = () => { if (run.trim().length) out.push({ text: run.trim(), kind: "glyph" }); run = ""; };
    for (const t of tokens) {
      if (t.kind === "latin") { flush(); out.push(wordUnit(t)); }
      else if (t.kind === "space") flush();
      else run += t.text;
    }
    flush();
  }
  return out;
}

export interface SegmentTiming {
  enterMs: number;
  holdMs: number;
  exitMs: number;
}

export interface ScheduleSegment extends SegmentTiming {
  index: number;
  sceneIndex: number;
  text: string;
  kind: "unit" | "scroll";
  startMs: number;
  endMs: number;
}

export interface Schedule {
  segments: ScheduleSegment[];
  totalMs: number;
  loop: boolean;
}

/** Lay out segments back-to-back on the show-time axis. Pure. */
export function buildSchedule(
  items: ({ sceneIndex: number; text: string; kind: "unit" | "scroll" } & SegmentTiming)[],
  loop: boolean,
): Schedule {
  const segments: ScheduleSegment[] = [];
  let t = 0;
  items.forEach((it, i) => {
    const dur = it.enterMs + it.holdMs + it.exitMs;
    segments.push({ ...it, index: i, startMs: t, endMs: t + dur });
    t += dur;
  });
  return { segments, totalMs: t, loop };
}

export type SchedulePhase = "enter" | "hold" | "exit" | "done";
/** A short final exit must never turn into a city-wide flash at 4x. */
export function hasCityResponse(cfg: ShowConfig, schedule: Schedule, index: number): boolean {
  return cfg.finale === "city" && index === schedule.segments.length - 1 &&
    schedule.segments[index]!.exitMs >= 400 * MAX_PLAYBACK_SPEED;
}

export interface ScheduleAt {
  segment: ScheduleSegment;
  phase: SchedulePhase;
  /** progress within the current phase, 0..1 */
  progress: number;
  /** progress within the whole segment, 0..1 */
  segmentProgress: number;
}

/** Look up (segment, phase, progress) at show-time t. Pure + deterministic. */
export function scheduleAt(schedule: Schedule, timeMs: number): ScheduleAt {
  const segs = schedule.segments;
  if (!segs.length) throw new Error("empty schedule");
  let t = timeMs;
  if (schedule.loop && schedule.totalMs > 0) {
    t = ((timeMs % schedule.totalMs) + schedule.totalMs) % schedule.totalMs;
  }
  if (t >= schedule.totalMs) {
    const last = segs[segs.length - 1]!;
    return { segment: last, phase: "done", progress: 1, segmentProgress: 1 };
  }
  // linear scan is fine: schedules are capped at LIMITS.scenes segments
  let seg = segs[segs.length - 1]!;
  for (const s of segs) {
    if (t < s.endMs) { seg = s; break; }
  }
  const local = t - seg.startMs;
  const segDur = Math.max(1, seg.endMs - seg.startMs);
  if (seg.kind === "scroll") {
    // A scroll segment is one continuous hold: progress drives the strip.
    // Only a letter's city finale adds an exit, after the strip has left.
    if (local < seg.holdMs || !seg.exitMs) {
      return { segment: seg, phase: "hold", progress: seg.holdMs ? Math.min(1, local / seg.holdMs) : 1, segmentProgress: local / segDur };
    }
    return { segment: seg, phase: "exit", progress: (local - seg.holdMs) / seg.exitMs, segmentProgress: local / segDur };
  }
  if (local < seg.enterMs) {
    return { segment: seg, phase: "enter", progress: seg.enterMs ? local / seg.enterMs : 1, segmentProgress: local / segDur };
  }
  if (local < seg.enterMs + seg.holdMs) {
    const p = seg.holdMs ? (local - seg.enterMs) / seg.holdMs : 1;
    return { segment: seg, phase: "hold", progress: p, segmentProgress: local / segDur };
  }
  const p = seg.exitMs ? (local - seg.enterMs - seg.holdMs) / seg.exitMs : 1;
  return { segment: seg, phase: "exit", progress: p, segmentProgress: local / segDur };
}

/** Base timing for one static segment: preset timing scale applied to the
 * configured phase durations; a scene's own durationMs overrides hold. */
export function segmentTiming(config: ShowConfig, scene: Scene | undefined): SegmentTiming {
  const preset = getPreset(config.playback.preset);
  const s = preset.timingScale;
  return {
    enterMs: Math.round(config.playback.enterMs * s),
    holdMs: Math.round((scene?.durationMs ?? config.playback.holdMs) * s),
    exitMs: Math.round(config.playback.exitMs * s),
  };
}

/** The last scroll of a show with a city finale keeps its exit, so the
 * city can answer once the line has driven off. Every other scroll has none. */
export function scrollExitMs(cfg: ShowConfig, sceneIndex: number): number {
  if (cfg.finale !== "city" || sceneIndex !== cfg.scenes.length - 1) return 0;
  return segmentTiming(cfg, cfg.scenes[sceneIndex]).exitMs;
}

/** Reserve enough show-time for every possible page at MAX_PLAYBACK_SPEED,
 * even if speed changes during playback. The bound depends only on
 * grapheme count, not rasterization or whether a word fits the facade. */
export function latinWordTiming(timing: SegmentTiming, text: string): SegmentTiming {
  const pages = maxFireworkPages(segmentGraphemes(text).length);
  if (pages <= 1) return timing;
  const total = timing.enterMs + timing.holdMs + timing.exitMs;
  const extra = Math.max(0, pages * FIREWORK_PAGE_DWELL_MS * MAX_PLAYBACK_SPEED - total);
  return { ...timing, holdMs: timing.holdMs + extra };
}

/** Scroll speed: facade columns per second at playback speed 1 (§6.5). */
export const SCROLL_COLS_PER_SEC = 9;
/** U18d: a finer matrix has proportionally smaller windows, so the column
 *  rate rises with it and the text travels at the same on-screen speed. */
export function scrollColsPerSec(matrixSize: number): number {
  return SCROLL_COLS_PER_SEC / windowScale(matrixSize);
}
export function scrollDurationMs(stripLen: number, facadeLen: number, colsPerSec = SCROLL_COLS_PER_SEC): number {
  return Math.max(1, Math.round(((stripLen + facadeLen) / colsPerSec) * 1000));
}

/** Minimum facade columns of a display tower in a show with facade words. */
export const WORD_DISPLAY_COLS = 19;
/** WORD_DISPLAY_COLS for a glyph matrix: letters widen with the matrix. */
export function wordDisplayCols(matrixSize: number): number {
  return Math.round(WORD_DISPLAY_COLS / windowScale(matrixSize));
}

/** What the `auto` city layout is chosen from (engine and timeline use
 *  the same context, so both build the same city). */
export function layoutContext(cfg: ShowConfig): { totalGraphemes: number; mode: string; facadeWordLetters: number; skyWords: boolean; minDisplayCols: number } {
  const mode = cfg.playback.mode;
  const words = cfg.playback.latinUnits === "word" && (mode === "per-char" || mode === "per-word");
  return {
    totalGraphemes: cfg.scenes.reduce((n, s) => n + segmentGraphemes(s.text).length, 0),
    mode,
    facadeWordLetters: words ? Math.max(0, ...cfg.scenes.map((s) => longestFacadeWord(s.text))) : 0,
    skyWords: words && cfg.scenes.some((s) => longestLatinWord(s.text) > MAX_FACADE_WORD_LETTERS),
    // Facade words (U7) want two ordinary letters (2 × 8 + 1 columns) on a
    // building: display towers get at least WORD_DISPLAY_COLS columns.
    minDisplayCols: words && cfg.scenes.some((s) => longestFacadeWord(s.text) > 0) ? wordDisplayCols(cfg.typography.matrixSize) : 0,
  };
}

/** First size-matched snapshot wins, exactly as the renderer uses it. */
export function selectGlyphSnapshots(cfg: ShowConfig): Map<string, NonNullable<ShowConfig["glyphSnapshots"]>[number]> {
  const snapshots = new Map<string, NonNullable<ShowConfig["glyphSnapshots"]>[number]>();
  for (const s of cfg.glyphSnapshots ?? []) {
    if (s.size === cfg.typography.matrixSize && !snapshots.has(s.char)) snapshots.set(s.char, s);
  }
  return snapshots;
}

/** U14g: glyph count of every static facade unit, for the compact-stage
 * display run (CityGenerator). Undefined — keep every display tower — for
 * scroll (the facade length is the reading window) and for any show with
 * Latin word or sky-word units (their widths depend on rasterization). */
export function displayDemand(cfg: ShowConfig): number[] | undefined {
  const mode = cfg.playback.mode;
  if (mode === "scroll") return undefined;
  // Count-only planning is conservative only for the glyphs actually drawn.
  // Unused, wrong-size and shadowed snapshots cannot change the city.
  const size = cfg.typography.matrixSize;
  const snapshots = selectGlyphSnapshots(cfg);
  const counts: number[] = [];
  for (const scene of cfg.scenes) {
    for (const unit of segmentSceneUnits(scene.text, mode, cfg.playback.segmentSeparator, cfg.playback.latinUnits)) {
      if (unit.kind !== "glyph") return undefined;
      const graphemes = segmentGraphemes(unit.text);
      if (graphemes.some(g => {
        const s = snapshots.get(g);
        return s !== undefined && (s.width !== size || s.height !== size);
      })) return undefined;
      counts.push(graphemes.length);
    }
  }
  return counts.length ? counts : undefined;
}

const blueprints = {
  [NOIR_LAYOUT]: MINIMAL_NOIR_V1,
  [NEON_LAYOUT]: NEON_FUTURE_V1,
  [HARBOR_LAYOUT]: HARBOR_LIGHTS_V1,
  [GOLD_LAYOUT]: MIDNIGHT_GOLD_V1,
  [WINTER_LAYOUT]: WINTER_LETTER_V1,
  [MOON_LAYOUT]: MOONLIT_CITY_V1,
};

/** A font-independent envelope keeps the editor, director and recipient
 * on the same composition. Use declared dimensions for rectangular masks and
 * the scroll planner's nominal widths for proportional Latin. */
function textRuns(cfg: ShowConfig, direction?: ScrollDirection): TextRun[] {
  const { matrixSize: size, letterSpacing } = cfg.typography;
  const { mode, latinUnits, segmentSeparator } = cfg.playback;
  const snapshots = selectGlyphSnapshots(cfg);
  const glyph = (g: string, proportional = false) => {
    const snapshot = snapshots.get(g);
    const width = snapshot?.width ?? size;
    return { width: proportional ? Math.min(width, Math.round(size * SCROLL_LATIN_NOMINAL)) : width,
      height: snapshot?.height ?? size, ink: !/^\s+$/u.test(g),
      dense: /[\p{Script=Han}\p{Script=Hangul}\p{Extended_Pictographic}]/u.test(g) };
  };
  return cfg.scenes.flatMap(scene => {
    if ((direction === "rtl" || direction === "ltr") && latinUnits === "word") {
      return [{ kind: "glyph", glyphs: latinScrollPlan(scene.text, size, letterSpacing).glyphs.map(({ g, trim }) => glyph(g, trim)) } as const];
    }
    return segmentSceneUnits(scene.text, mode, segmentSeparator, latinUnits).map(unit => ({
      kind: unit.kind,
      glyphs: segmentGraphemes(unit.text).map(g => glyph(g, unit.kind === "word")),
    }));
  });
}

/** Preview, export, director and validation must agree on the available panes. */
export function cityForShow(cfg: ShowConfig) {
  const aspect = aspectRatioValue(cfg.aspectRatio);
  const { matrixSize, letterSpacing } = cfg.typography;
  const blueprint = isBlueprintLayout(cfg.city.layout) ? blueprints[cfg.city.layout] : undefined;
  if (blueprint && cfg.theme === blueprint.theme) {
    const direction = cfg.playback.mode === "scroll" ? (cfg.playback.scrollDirection ?? "rtl") as ScrollDirection : undefined;
    const text = cfg.city.textFit === "1" ? {
      runs: textRuns(cfg, direction), direction, spacing: letterSpacing, glow: cfg.lighting.glow,
    } : undefined;
    return cityFromBlueprint(blueprint, { seed: cfg.seed, aspect, matrixSize, text }).city;
  }
  const ctx = layoutContext(cfg);
  return new CityGenerator().generate(
    cfg.seed, cfg.city.buildingCount, resolveLayout(cfg.city.layout, ctx), matrixSize, aspect,
    { minDisplayCols: ctx.minDisplayCols, theme: cfg.theme, displayDemand: displayDemand(cfg), letterSpacing, skyWords: ctx.skyWords },
  );
}

/** Exact schedule duration without glyph rasterization (both glyph sources
 * produce square matrices of the configured size). */
export function effectiveTimelineMs(cfg: ShowConfig): number {
  return planSchedule(cfg).totalMs;
}

/** The director needs the same fallback boundaries as validation, before
 * fonts or a canvas are available. All times here exclude the prologue. */
export function planSchedule(cfg: ShowConfig): Schedule {
  const mode = cfg.playback.mode;
  const size = cfg.typography.matrixSize;
  const spacing = cfg.typography.letterSpacing;
  const city = mode === "per-char" ? null : cityForShow(cfg);
  const facade = city ? facadeColumns(city) : undefined;
  const wide = city ? widestDisplayBuilding(city) : undefined;
  const display = facade?.buildings ?? [];
  // The metadata suffices to calculate static capacity without rasterizing.
  const snapshots = selectGlyphSnapshots(cfg);
  const items: Parameters<typeof buildSchedule>[0] = [];
  for (const [sceneIndex, scene] of cfg.scenes.entries()) {
    const timing = segmentTiming(cfg, scene);
    const add = (text: string, duration = timing) => items.push({ sceneIndex, text, kind: "unit", ...duration });
    if (mode === "scroll") {
      const horizontal = !["btt", "ttb"].includes(cfg.playback.scrollDirection ?? "rtl");
      const graphemes = segmentGraphemes(scene.text);
      const latin = horizontal && cfg.playback.latinUnits === "word" ? latinScrollPlan(scene.text, size, spacing) : null;
      const across = (g: string) => (horizontal ? snapshots.get(g)?.width : snapshots.get(g)?.height) ?? size;
      const cross = (g: string) => (horizontal ? snapshots.get(g)?.height : snapshots.get(g)?.width) ?? size;
      const stripLen = latin?.nominalCols ?? graphemes.reduce((sum, g) => sum + across(g), 0) +
        Math.max(0, graphemes.length - 1) * (horizontal ? spacing : cfg.typography.lineSpacing);
      const glyphExtent = Math.max(0, ...(latin ? latin.glyphs.map(p => p.g) : graphemes).map(cross));
      const extent = horizontal ? facade!.minRows : (wide?.windowCols ?? 0);
      const length = horizontal ? facade!.totalCols : (wide?.windowRows ?? 0);
      if (glyphExtent > extent) {
        for (const g of segmentGraphemes(scene.text)) add(g);
      } else {
        items.push({ sceneIndex, text: scene.text, kind: "scroll", enterMs: 0,
          holdMs: scrollDurationMs(stripLen, length, scrollColsPerSec(size)), exitMs: scrollExitMs(cfg, sceneIndex) });
      }
      continue;
    }
    for (const unit of segmentSceneUnits(scene.text, mode, cfg.playback.segmentSeparator, cfg.playback.latinUnits)) {
      // Reserve the same conservative page dwell for facade and sky words.
      if (unit.kind !== "glyph") {
        add(unit.text, latinWordTiming(timing, unit.text));
        continue;
      }
      const graphemes = segmentGraphemes(unit.text);
      const count = graphemes.length;
      const width = Math.max(0, ...graphemes.map(g => snapshots.get(g)?.width ?? size));
      const height = Math.max(0, ...graphemes.map(g => snapshots.get(g)?.height ?? size));
      const fits = staticGlyphsFit(display, width, height, spacing, count);
      if (mode !== "per-char" && count > 1 && !fits) {
        for (const g of graphemes) add(g);
      } else add(unit.text);
    }
  }
  return buildSchedule(items, cfg.playback.loop);
}

/**
 * Resolve the effective animation triple for a scene: preset first, then
 * config-level effect ids, then per-scene overrides (§7: the three phases
 * are independently selectable per scene).
 */
export function resolveTriple(config: ShowConfig, scene?: Scene): AnimationTriple {
  const preset = getPreset(config.playback.preset);
  const pb = config.playback as ShowConfig["playback"] & {
    enter?: string; hold?: string; exit?: string;
  };
  const pick = <T extends string>(sceneVal: string | undefined, cfgVal: string | undefined, presetVal: T, valid: readonly string[]): T =>
    (sceneVal && valid.includes(sceneVal) ? sceneVal : cfgVal && valid.includes(cfgVal) ? cfgVal : presetVal) as T;
  return {
    enter: pick(scene?.enter, pb.enter, preset.enter, ENTER_IDS),
    hold: pick(scene?.hold, pb.hold, preset.hold, HOLD_IDS),
    exit: pick(scene?.exit, pb.exit, preset.exit, EXIT_IDS),
  };
}
