// Editor state layer (M4, spec §10/§13). DOM-free by design: the flat
// EditorState is what the controls show, ShowConfig is what the engine eats,
// and every conversion between them lives here as pure functions so the
// mapping is unit-tested without a DOM. The DOM wiring in main.ts stays thin:
// controls -> EditorState -> configFromState -> engine, and back via
// stateFromConfig when a draft or share link supplies the initial config.
//
// Invalid states are impossible by construction: selects only offer valid
// ids, numeric fields are clamped into the schema ranges here, and text is
// validated with user-facing Chinese messages before anything reaches the
// engine (the running show is never torn down by a bad edit).

import { isBlueprintLayout } from "../engine/city/city";
import { t, getLang, type Lang } from "./i18n";
import {
  aspectRatioValue,
  createDefaultShowConfig,
  validateShowConfig,
  LIMITS,
  type PlaybackMode,
  type ShowConfig,
  type ThemeId,
} from "../engine/config/showConfig";
import { segmentGraphemes } from "../engine/glyph/glyph";
import { getPreset } from "../engine/animation/presets";
import { tokenizeLatin } from "../engine/glyph/latinWords";

/** True when the text has at least one Latin word (letters or digits). */
export function hasLatinWords(text: string): boolean {
  return tokenizeLatin(text).some((t) => t.kind === "latin");
}

export type QualityChoice = "auto" | "high" | "medium" | "low";

export interface EditorState {
  text: string;
  sender: string;
  theme: ThemeId;
  preset: string;
  enter: string;
  hold: string;
  exit: string;
  enterMs: number;
  holdMs: number;
  exitMs: number;
  mode: PlaybackMode;
  speed: number;
  loop: boolean;
  lowMotion: boolean;
  segmentSeparator: string;
  scrollDirection: string;
  layout: string;
  seed: number;
  buildingCount: number;
  weatherKind: string;
  weatherIntensity: number;
  cameraMode: string;
  aspectRatio: string;
  quality: QualityChoice;
  /** explicit text color (#rrggbb); null = follow the theme */
  textColor: string | null;
  /** U18d: glyph matrix (字形精细度); windows shrink as it grows */
  matrixSize: number;
}

/** Glyph detail choices offered by the editor (U18d). */
export const MATRIX_CHOICES: readonly number[] = [16, 24, 32];

/** Letter/line spacing scaled from one matrix to another, so the gap
 *  between glyphs keeps its on-screen width (16 → 24: 2 → 3 cells). */
export function scaleSpacing(spacing: number, from: number, to: number): number {
  return Math.round(spacing * Math.max(16, to) / Math.max(16, from));
}

export const ASPECT_PRESETS: readonly { id: string; label: string; ratio: number }[] = [
  { id: "16:9", label: "16:9 横屏", ratio: 16 / 9 },
  { id: "9:16", label: "9:16 竖屏", ratio: 9 / 16 },
  { id: "1:1", label: "1:1 方形", ratio: 1 },
  { id: "4:5", label: "4:5 竖幅", ratio: 4 / 5 },
];

/** The landing also uses a frame that is not a preset (composer.ts). */
export const aspectValue = aspectRatioValue;

export function isAspectId(id: string): boolean {
  return ASPECT_PRESETS.some((a) => a.id === id);
}

/** Grapheme-aware text statistics for the editor's character counter. */
export function textStats(text: string): { graphemes: number; codeUnits: number } {
  return { graphemes: segmentGraphemes(text).length, codeUnits: text.length };
}

const clampNum = (v: number, min: number, max: number, fallback: number): number =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const clampInt = (v: number, min: number, max: number, fallback: number): number =>
  Math.round(clampNum(v, min, max, fallback));
const clampPhase = (v: number, fallback: number): number => clampInt(v, 1, LIMITS.phaseMs, fallback);

export type ConfigFromStateResult =
  | { ok: true; config: ShowConfig }
  | { ok: false; errors: string[]; detail?: string[] };

/**
 * Build a validated ShowConfig from editor state. `base` is the last applied
 * config: when the text and playback mode are unchanged its scenes are kept
 * (per-scene data from a share link survives unrelated edits). An explicit
 * classic hold edit replaces per-scene dwell overrides with the global hold; a
 * text edit — or a mode change over single-grapheme scenes — regroups the
 * text into one scene and lets the schedule segment it, exactly like the
 * M2/M3 harness did.
 */
export function configFromState(state: EditorState, base: ShowConfig): ConfigFromStateResult {
  const text = state.text;
  if (text.trim().length === 0) return { ok: false, errors: [t("textEmpty")] };
  if (text.length > LIMITS.textLength) {
    return { ok: false, errors: [t("textTooLong", { max: LIMITS.textLength, count: text.length })] };
  }
  if (/<script|javascript:/i.test(text)) return { ok: false, errors: [t("textUnsafe")] };

  const sameText = text === base.scenes.map((s) => s.text).join("");
  const regroup =
    state.mode !== base.playback.mode &&
    base.scenes.every((s) => Object.keys(s).length === 1 && segmentGraphemes(s.text).length === 1);
  const holdMs = clampPhase(state.holdMs, base.playback.holdMs);
  const scenes = !sameText || regroup ? [{ text }]
    : holdMs !== base.playback.holdMs
      ? base.scenes.map(({ durationMs: _durationMs, ...scene }) => scene)
      : base.scenes;

  const layout = state.layout || base.city.layout;
  const textFit = layout === base.city.layout ? base.city.textFit : isBlueprintLayout(layout) ? "1" : undefined;
  const candidate: ShowConfig = {
    ...base,
    title: sameText ? base.title : text.slice(0, LIMITS.titleLength),
    scenes,
    seed: Number.isFinite(state.seed) ? Math.trunc(state.seed) : base.seed,
    theme: state.theme,
    city: {
      layout, buildingCount: clampInt(state.buildingCount, 1, LIMITS.buildingCount, base.city.buildingCount),
      ...(textFit ? { textFit } : {}),
    },
    weather: { kind: state.weatherKind, intensity: clampNum(state.weatherIntensity, 0, 1, 0) },
    camera: { mode: state.cameraMode, ...(textFit && (layout !== base.city.layout || base.camera.track) ? { track: layout === base.city.layout ? base.camera.track : "2" as const } : {}) },
    typography: typographyFor(state.matrixSize, base),
    aspectRatio: isAspectId(state.aspectRatio) ? state.aspectRatio : "16:9",
    playback: {
      ...base.playback,
      mode: state.mode,
      preset: state.preset,
      enter: state.enter,
      hold: state.hold,
      exit: state.exit,
      enterMs: clampPhase(state.enterMs, base.playback.enterMs),
      holdMs,
      exitMs: clampPhase(state.exitMs, base.playback.exitMs),
      speed: clampNum(state.speed, 0.25, 4, 1),
      loop: state.loop,
      lowMotion: state.lowMotion,
      segmentSeparator: state.segmentSeparator.slice(0, 4),
      scrollDirection: state.scrollDirection,
    },
  };
  // U7: a new or edited message lights English words whole (fireworks
  // past eight letters). Unchanged text keeps what the show had, so an
  // older letter-by-letter link replays the same after unrelated edits.
  if (!sameText) {
    if (hasLatinWords(text)) candidate.playback.latinUnits = "word";
    else delete candidate.playback.latinUnits;
  }
  if (state.sender.trim()) candidate.sender = state.sender.trim();
  else delete candidate.sender;
  if (state.textColor) candidate.textColor = state.textColor;
  else delete candidate.textColor;
  // Glyph snapshots (M5) were rasterized for the shared text; once the text
  // changes they no longer describe the show, so edits drop them (the
  // recipient-side determinism guarantee applies to unmodified shares).
  if (!sameText) delete candidate.glyphSnapshots;
  // Snapshots are rasterized at one matrix size; another size ignores them.
  if (candidate.typography.matrixSize !== base.typography.matrixSize) delete candidate.glyphSnapshots;

  const result = validateShowConfig(candidate);
  if (!result.ok) {
    return { ok: false, errors: [t("settingsInvalid")], detail: result.errors };
  }
  return { ok: true, config: result.config };
}

/** Inverse mapping: a config (defaults, draft, share link) -> editor state. */
export function stateFromConfig(cfg: ShowConfig): EditorState {
  const preset = getPreset(cfg.playback.preset);
  return {
    sender: cfg.sender ?? "",
    text: cfg.scenes.map((s) => s.text).join(""),
    theme: cfg.theme,
    preset: cfg.playback.preset ?? preset.id,
    enter: cfg.playback.enter ?? preset.enter,
    hold: cfg.playback.hold ?? preset.hold,
    exit: cfg.playback.exit ?? preset.exit,
    enterMs: cfg.playback.enterMs,
    holdMs: cfg.playback.holdMs,
    exitMs: cfg.playback.exitMs,
    mode: cfg.playback.mode,
    speed: cfg.playback.speed ?? 1,
    loop: cfg.playback.loop,
    lowMotion: cfg.playback.lowMotion ?? false,
    segmentSeparator: cfg.playback.segmentSeparator ?? "",
    scrollDirection: cfg.playback.scrollDirection ?? "rtl",
    layout: cfg.city.layout,
    seed: cfg.seed,
    buildingCount: cfg.city.buildingCount,
    weatherKind: cfg.weather.kind,
    weatherIntensity: cfg.weather.intensity,
    // Both pull-out spellings behave identically; keep the canonical one so
    // the select never renders empty (M3 harness note).
    cameraMode: cfg.camera.mode === "pull-out" ? "slow-zoom-out" : cfg.camera.mode,
    aspectRatio: isAspectId(cfg.aspectRatio) ? cfg.aspectRatio : "16:9",
    quality: "auto",
    textColor: cfg.textColor ?? null,
    matrixSize: cfg.typography.matrixSize,
  };
}

/** Typography for a chosen matrix: unchanged when the size is, otherwise
 *  the spacings scale with it. Unknown sizes keep the base. */
function typographyFor(matrixSize: number, base: ShowConfig): ShowConfig["typography"] {
  const from = base.typography.matrixSize;
  if (matrixSize === from || !MATRIX_CHOICES.includes(matrixSize)) return base.typography;
  return {
    matrixSize,
    letterSpacing: scaleSpacing(base.typography.letterSpacing, from, matrixSize),
    lineSpacing: scaleSpacing(base.typography.lineSpacing, from, matrixSize),
  };
}

export function defaultEditorState(): EditorState {
  return stateFromConfig(createDefaultShowConfig());
}

/**
 * The show a new visitor starts with (and 「恢复默认」/ Reset returns to),
 * in their interface language. Both start with one pass; English
 * lights "Miss you ♡" word by word (U7): "Miss", "you" and "♡" are three
 * units, each word lit whole across neighbouring display buildings with
 * no letter cut by a street (see docs/ANIMATION.md).
 * Share-link encoding is unaffected: it diffs against the engine default.
 */
export function starterShowConfig(lang: Lang = getLang()): ShowConfig {
  const cfg = createDefaultShowConfig();
  // Only new letters stop at the signature. Never change the codec base,
  // the engine default or an explicit setting from a link or draft.
  cfg.playback.loop = false;
  if (lang !== "en") return cfg;
  const text = "Miss you ♡";
  return { ...cfg, title: text, scenes: [{ text }], playback: { ...cfg.playback, latinUnits: "word" } };
}

export function starterEditorState(lang: Lang = getLang()): EditorState {
  return stateFromConfig(starterShowConfig(lang));
}

// ---------------------------------------------------------------------------
// Draft autosave (§10): the editor state (not the config) is what persists —
// it also carries UI-only choices like quality. Versioned key; a corrupt or
// schema-invalid draft parses to null and the caller falls back to defaults.
// ---------------------------------------------------------------------------

export const DRAFT_KEY = "skyletter.draft.v1";
/** Draft key used before the WindowVerse → SkyLetter rename; read once and migrated. */
export const LEGACY_DRAFT_KEY = "windowverse.draft.v1";
export const DRAFT_VERSION = 1;

export function serializeDraft(state: EditorState): string {
  return JSON.stringify({ version: DRAFT_VERSION, savedAt: Date.now(), state });
}

const STRING_KEYS = [
  "text", "sender", "preset", "enter", "hold", "exit", "segmentSeparator", "scrollDirection",
  "layout", "weatherKind", "cameraMode", "aspectRatio",
] as const;
const NUMBER_KEYS = ["enterMs", "holdMs", "exitMs", "speed", "seed", "buildingCount", "weatherIntensity"] as const;
const BOOLEAN_KEYS = ["loop", "lowMotion"] as const;
const THEME_IDS: readonly string[] = [
  "midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night",
];
const MODE_IDS: readonly string[] = ["per-char", "whole", "per-word", "per-line", "scroll"];
const QUALITY_IDS: readonly string[] = ["auto", "high", "medium", "low"];

/** Copy only known, correctly-typed fields over the defaults. */
export function sanitizeState(raw: unknown, defaults = defaultEditorState()): EditorState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out = { ...defaults };
  for (const k of STRING_KEYS) if (typeof src[k] === "string") out[k] = src[k] as string;
  for (const k of NUMBER_KEYS) if (typeof src[k] === "number" && Number.isFinite(src[k])) out[k] = src[k] as number;
  for (const k of BOOLEAN_KEYS) if (typeof src[k] === "boolean") out[k] = src[k] as boolean;
  if (typeof src.theme === "string" && THEME_IDS.includes(src.theme)) out.theme = src.theme as ThemeId;
  if (typeof src.mode === "string" && MODE_IDS.includes(src.mode)) out.mode = src.mode as PlaybackMode;
  if (typeof src.quality === "string" && QUALITY_IDS.includes(src.quality)) out.quality = src.quality as QualityChoice;
  if (typeof src.matrixSize === "number" && MATRIX_CHOICES.includes(src.matrixSize)) out.matrixSize = src.matrixSize;
  if (src.textColor === null) out.textColor = null;
  else if (typeof src.textColor === "string" && /^#[0-9a-fA-F]{6}$/.test(src.textColor)) out.textColor = src.textColor;
  return out;
}

export function parseDraft(raw: string | null | undefined): EditorState | null {
  if (!raw) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object") return null;
  const rec = obj as Record<string, unknown>;
  if (rec.version !== DRAFT_VERSION) return null;
  if (typeof (rec.state as Partial<EditorState> | null)?.text !== "string") return null;
  const state = sanitizeState(rec.state);
  if (!state) return null;
  // The draft must still produce a valid show; otherwise it is unusable.
  return configFromState(state, createDefaultShowConfig()).ok ? state : null;
}

/** Only remove the old key after a successful copy. Never let the first
 * autosave replace an unreadable or newer draft. */
export function restoreEditorDraft(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">) {
  const current = storage.getItem(DRAFT_KEY);
  if (current !== null) {
    const draft = parseDraft(current);
    return { draft, protectedDraft: !draft, canSave: !!draft };
  }
  const legacy = storage.getItem(LEGACY_DRAFT_KEY);
  const draft = parseDraft(legacy);
  if (draft && legacy) {
    try {
      storage.setItem(DRAFT_KEY, legacy);
      storage.removeItem(LEGACY_DRAFT_KEY);
    } catch { /* the original is still available */ }
  }
  return { draft, protectedDraft: legacy !== null && !draft, canSave: true };
}

// ---------------------------------------------------------------------------
// Layout (§13): the stage is the largest box of the chosen aspect that fits
// the available area; the page letterboxes the rest. Pure so it is testable.
// ---------------------------------------------------------------------------

export function stageBox(availW: number, availH: number, aspectId: string): { width: number; height: number } {
  const ratio = aspectValue(aspectId);
  const aw = Math.max(1, Math.floor(availW));
  const ah = Math.max(1, Math.floor(availH));
  let width = aw;
  let height = Math.floor(width / ratio);
  if (height > ah) {
    height = ah;
    width = Math.floor(height * ratio);
  }
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

/** Editor quality choice -> renderer quality level (null = adaptive). */
export function qualityLevel(choice: QualityChoice): 0 | 1 | 2 | null {
  switch (choice) {
    case "high": return 0;
    case "medium": return 1;
    case "low": return 2;
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Initial quality heuristic (§13, M6): an explicit user choice always wins.
// On "auto", constrained environments (coarse pointer, small screen, or a
// save-data signal) START the adaptive scaler one tier lower so the first
// seconds are smooth; the scaler still climbs back if frames are fast.
// Returns null when the scaler should start at its default (high) tier.
// ---------------------------------------------------------------------------

export interface QualityEnv {
  coarsePointer: boolean;
  smallScreen: boolean;
  saveData: boolean;
}

export function initialQualityLevel(choice: QualityChoice, env: QualityEnv): 0 | 1 | 2 | null {
  const pinned = qualityLevel(choice);
  if (pinned !== null) return pinned;
  // Art first (U18c): phones and small screens start at full quality; only
  // an explicit save-data request starts one tier lower.
  return env.saveData ? 1 : null;
}

/** Read the live environment for the heuristic (browser-only signals). */
export function readQualityEnv(): QualityEnv {
  const g = globalThis as any;
  const mq = (q: string): boolean =>
    typeof g.matchMedia === "function" ? g.matchMedia(q).matches : false;
  return {
    coarsePointer: mq("(pointer: coarse)"),
    smallScreen: mq("(max-width: 760px)"),
    saveData: g.navigator?.connection?.saveData === true,
  };
}
