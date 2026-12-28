// The default composer directs a Letter. Classic controls map EditorState
// to ShowConfig and mirror their own URL. Both editors use the same stage,
// share sheet and export pipeline.

import { mountStageAmbient, type StageAmbient } from "./app/stageAmbient";
import { Player } from "./app/player";
import { presentationFor } from "./engine/animation/presentation";
import covers from "virtual:skyletter-theme-covers";
import { THEME_MOODS, PRESET_MOODS } from "./app/creativeCopy";
import { isCustomTriple } from "./app/creativeSamples";
import type { wireMotionPreview } from "./app/motionPreview";
import {
  ASPECT_PRESETS,
  DRAFT_KEY,
  aspectValue,
  configFromState,
  starterEditorState,
  starterShowConfig,
  initialQualityLevel,
  restoreEditorDraft,
  qualityLevel,
  readQualityEnv,
  serializeDraft,
  stageBox,
  stateFromConfig,
  textStats,
  type EditorState,
  type QualityChoice,
} from "./app/editorState";
import {
  canvasToBlob,
  downloadBlob,
  exportFileName,
  renderFrameExportCanvas,
  type FrameExportFormat,
  type FrameExportScale,
} from "./app/frameExport";
import { ImageSaver, savesThroughShareSheet, shareFile, videoForPhotos, type RenderedImage, type SaveImageResult } from "./app/saveImage";
import { pickMimeType, ShowRecorder, fileExtensionForMime, RECORD_FPS, recordingBitrate, finalizeRecordingBlob } from "./app/recorder";
import {
  type PlaybackMode,
  type ShowConfig,
  type ThemeId,
} from "./engine/config/showConfig";
import { isBlueprintLayout, isCityLayout } from "./engine/city/city";
import { THEMES, getTheme } from "./engine/themes/themes";
import { ANIMATION_PRESETS, getPreset } from "./engine/animation/presets";
import { ENTER_IDS, EXIT_IDS, HOLD_IDS } from "./engine/animation/effects";
import { encodeShowConfig } from "./sharing/codec/codec";
import { buildLetterLinks, decodeSharedShow } from "./sharing/letter";
import { UnsupportedLetterVersion, type Letter } from "./letter/document";
import { buildShareLinks, parseShareRoute, type ShareLinks } from "./sharing/share";
import { currentLetterDraft, isLetterDraftHash, restoreLetterDraft, saveLetterDraft } from "./app/letterDraft";
import "./app/envelope.css"; // also used by the empty reply editor
import { applyChromeTheme } from "./app/chromeTheme";
import type { ShowPerformance } from "./letter/director";
import { LetterSound } from "./app/sound";
import { CanvasGlyphSource } from "./engine/glyph/glyph";
import { posterHeadline } from "./sharing/posterHeadline";
import type { PosterSizeId } from "./sharing/poster";
import { t, localName, applyLanguage, getLang, setLang } from "./app/i18n";
import { MESSAGES, type MessageKey } from "./app/strings";
import { parseRendererPreference, setRendererPreference } from "./engine/renderer/gl/glSupport";

// The serif title and its large Unicode coverage table are only needed
// for the share sheet and poster, not for the initial editor paint.
// Keep the system serif fallback if a lazy chunk is unavailable.
const loadLetterFont = (text: string): Promise<boolean> => import("./app/letterFont")
  .then(font => font.loadLetterFont(text))
  .catch(() => false);

// The world-space renderer draws blueprint cities, the U19c light-first WebGL2
// renderer the others, where the GPU can. `?renderer=2d` keeps Canvas 2D for
// this page; `?renderer=webgl` and `?renderer=world` insist on their GPU path
// even on a software rasterizer (for testing).
{
  const pref = parseRendererPreference(new URLSearchParams(location.search).get("renderer"));
  if (pref) setRendererPreference(pref);
}

const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => $(id) as HTMLInputElement;
const select = (id: string) => $(id) as HTMLSelectElement;
const canvas = $("stage") as HTMLCanvasElement;
const stageWrap = $("stageWrap");

const effectLabel = (id: string): string => (`fx.${id}` in MESSAGES ? t(`fx.${id}` as MessageKey) : id);
/** A city layout is called what its option is called, in either language. */
const layoutLabel = (id: string): string => select("layout").querySelector(`[value="${id}"]`)?.textContent ?? id;
const PHASE_KEYS: Record<string, MessageKey> = { enter: "phaseEnter", hold: "phaseHold", exit: "phaseExit" };
const ASPECT_KEYS: Record<string, MessageKey> = { "16:9": "aspect169", "9:16": "aspect916", "1:1": "aspect11", "4:5": "aspect45" };
const QUALITY_KEYS: MessageKey[] = ["qualityHigh", "qualityMedium", "qualityLow"];

let composer: ReturnType<typeof import("./app/composer").mountComposer> | undefined;
const classic = new URLSearchParams(location.search).has("classic");
const letterDraft = currentLetterDraft();
let state: EditorState = starterEditorState();
let cfg: ShowConfig = starterShowConfig();
let loaded = false;
let hasLoadedOnce = false;
let loadRevision = 0;
let scrubbing = false;
let motionPreview: ReturnType<typeof wireMotionPreview> | null = null;
// U10: optional sound, off until the Sound button is pressed.
let sound: LetterSound | null = null;

// ---------------------------------------------------------------------------
// Player + status line
// ---------------------------------------------------------------------------

const player = new Player(canvas, {
  onStatus: (s) => {
    const playButton = $("btnPlayPause");
    const playLabel = player.isPlayingIntent ? t("pause") : t("play");
    const playing = String(player.isPlayingIntent);
    if (playButton.textContent !== playLabel) playButton.textContent = playLabel;
    if (playButton.dataset.playing !== playing) playButton.dataset.playing = playing;
    if (playButton.getAttribute("aria-label") !== playLabel) playButton.setAttribute("aria-label", playLabel);
    $("clock").textContent = `${(s.timeMs / 1000).toFixed(1)}s / ${(s.durationMs / 1000).toFixed(1)}s`;
    const unitLine = $("unitLine");
    const lighting = s.unit
      ? t("lighting", { unit: s.unit }) + (s.phase ? ` · ${PHASE_KEYS[s.phase] ? t(PHASE_KEYS[s.phase]!) : s.phase}` : "")
      : "";
    if (unitLine.textContent !== lighting) unitLine.textContent = lighting;
    $("metaLine").textContent =
      t("metaLine", { quality: t(QUALITY_KEYS[s.quality] ?? "qualityHigh"), layout: layoutLabel(s.layout), font: s.font });
    // A facade word that the city cannot hold blooms as a firework (U7):
    // say so in the interface language; other notes stay as they are.
    $("noteLine").textContent = s.skyWords?.length
      ? t("wordsToSky", { words: s.skyWords.join(", ") })
      : s.note;
    if (!scrubbing && s.durationMs > 0) {
      input("seek").value = String(Math.round((s.timeMs / s.durationMs) * 1000));
    }
  },
});

// ---------------------------------------------------------------------------
// DOM <-> state
// ---------------------------------------------------------------------------

function fillOptions(sel: HTMLSelectElement, values: readonly string[], labels?: Map<string, string>): void {
  sel.innerHTML = "";
  for (const v of values) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = labels?.get(v) ?? effectLabel(v);
    sel.appendChild(o);
  }
}

function buildThemeCards(): void {
  const grid = $("themeGrid");
  grid.innerHTML = "";
  for (const t of THEMES) {
    const b = document.createElement("button");
    b.className = "theme-card";
    b.dataset.theme = t.id;
    b.type = "button";
    const cover = document.createElement("span");
    cover.className = "theme-cover-wrap";
    // Honest, decorative fallback if a thumbnail fails to load.
    cover.style.background = `linear-gradient(180deg, ${t.sky.top}, ${t.sky.horizon}, ${t.water.bottom})`;
    const image = document.createElement("img");
    image.width = 384;
    image.height = 216;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => { image.hidden = true; });
    image.src = covers[t.id];
    cover.append(image);
    const copy = document.createElement("span");
    copy.className = "theme-copy";
    const name = document.createElement("span");
    name.className = "theme-name";
    name.textContent = localName(t);
    const mood = document.createElement("span");
    mood.className = "theme-mood";
    mood.textContent = localName(THEME_MOODS[t.id]);
    copy.append(name, mood);
    b.append(cover, copy);
    b.onclick = () => {
      // A theme carries a default animation preset (§9): adopt it and its
      // effect triple, like the M3 harness did.
      state = { ...state, theme: t.id,
        layout: isBlueprintLayout(state.layout) && !isCityLayout(state.layout, t.id) ? "skyline" : state.layout };
      const preset = getPreset(t.preset);
      state = { ...state, preset: preset.id, enter: preset.enter, hold: preset.hold, exit: preset.exit };
      syncDomFromState();
      scheduleApply(60);
    };
    grid.appendChild(b);
  }
}

function buildPresetCards(): void {
  const grid = $("presetGrid");
  grid.replaceChildren();
  for (const p of ANIMATION_PRESETS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "preset-card";
    b.dataset.preset = p.id;
    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = localName(p);
    const mood = document.createElement("span");
    mood.className = "preset-mood";
    const description = PRESET_MOODS[p.id];
    mood.textContent = description ? localName(description) : "";
    b.append(name, mood);
    b.addEventListener("click", () => {
      // One existing state write path, including explicit preset re-selection
      // to restore the default triple after customizing advanced effects.
      select("preset").value = p.id;
      select("preset").dispatchEvent(new Event("change", { bubbles: true }));
    });
    grid.append(b);
  }
}

function syncCreativeChoices(): void {
  for (const card of document.querySelectorAll<HTMLElement>("#presetGrid .preset-card")) {
    const on = card.dataset.preset === state.preset;
    card.classList.toggle("active", on);
    card.setAttribute("aria-pressed", String(on));
  }
  $("presetCustom").hidden = !isCustomTriple(state);
  const scroll = state.mode === "scroll";
  const segmented = state.mode === "per-word" || state.mode === "per-line";
  $("scrollSettings").hidden = !scroll;
  $("separatorSettings").hidden = !segmented;
  $("writeAdvanced").hidden = !scroll && !segmented;
  // U7 word units apply only where text lights unit by unit; scroll (the
  // default), whole and per-line keep the text as written.
  const words = state.mode === "per-char" || state.mode === "per-word";
  $("wordHint").hidden = !words;
  const hints = words ? "textError wordHint" : "textError";
  $("text").setAttribute("aria-describedby", letterDraft ? "draftKind " + hints : hints);
  motionPreview?.sync(state);
}

function buildAspectSeg(): void {
  const seg = $("aspectSeg");
  seg.innerHTML = "";
  for (const a of ASPECT_PRESETS) {
    const b = document.createElement("button");
    b.dataset.aspect = a.id;
    const label = ASPECT_KEYS[a.id] ? t(ASPECT_KEYS[a.id]!) : a.label;
    b.textContent = a.id;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.onclick = () => {
      state = { ...state, aspectRatio: a.id };
      syncDomFromState();
      applyLayout();
      scheduleApply(60); // the city is composed for the aspect: rebuild
    };
    seg.appendChild(b);
  }
}

// Range sliders cannot represent every legal config value (durations run
// to 60s in the schema; sliders span 0.2–4s for sane editing). Track the
// last synced slider position per field: a read only adopts the slider's
// value when the user actually moved it, so an unrelated edit never
// silently clamps an out-of-range value inherited from a share link.
const syncedRange = new Map<string, string>();
function syncRange(id: string, v: number): void {
  input(id).value = String(v);
  syncedRange.set(id, input(id).value);
}
function readRange(id: string, current: number): number {
  const v = input(id).value;
  if (v === syncedRange.get(id)) return current;
  syncedRange.set(id, v);
  const value = Number(v);
  return Number.isFinite(value) ? value : current;
}

/** Read every control into the editor state (single write path). */
function readDomIntoState(): void {
  hideUndo();
  const activeTheme = document.querySelector<HTMLElement>("#themeGrid .theme-card.active")?.dataset.theme;
  const activeAspect = document.querySelector<HTMLElement>("#aspectSeg button.active")?.dataset.aspect;
  state = {
    ...state,
    text: ($("text") as HTMLTextAreaElement).value,
    sender: input("sender").value,
    theme: (activeTheme as ThemeId | undefined) ?? state.theme,
    preset: select("preset").value,
    enter: select("enterFx").value,
    hold: select("holdFx").value,
    exit: select("exitFx").value,
    enterMs: readRange("enterMs", state.enterMs),
    holdMs: readRange("holdMs", state.holdMs),
    exitMs: readRange("exitMs", state.exitMs),
    mode: select("pbMode").value as PlaybackMode,
    speed: Number(select("speed").value) || 1,
    loop: input("loop").checked,
    lowMotion: input("lowMotion").checked,
    segmentSeparator: input("separator").value,
    scrollDirection: select("scrollDir").value,
    layout: select("layout").value,
    matrixSize: Number(select("glyphDetail").value) || state.matrixSize,
    seed: Number(input("seed").value),
    buildingCount: readRange("buildingCount", state.buildingCount),
    weatherKind: select("weatherKind").value,
    weatherIntensity: readRange("weatherIntensity", state.weatherIntensity),
    cameraMode: select("camera").value,
    aspectRatio: activeAspect ?? state.aspectRatio,
    quality: select("quality").value as QualityChoice,
    // textColor is managed by its own handlers (color input / theme reset)
  };
  updateRangeLabels();
  syncCreativeChoices();
}

function fmtMs(ms: number): string {
  return t("seconds", { n: (ms / 1000).toFixed(1) });
}

function updateRangeLabels(): void {
  $("enterMsVal").textContent = fmtMs(Number(input("enterMs").value) || 0);
  $("holdMsVal").textContent = fmtMs(Number(input("holdMs").value) || 0);
  $("exitMsVal").textContent = fmtMs(Number(input("exitMs").value) || 0);
  for (const option of Array.from(select("layout").options)) {
    if (isBlueprintLayout(option.value)) option.hidden = option.disabled = !isCityLayout(option.value, state.theme);
  }
  const fixed = isBlueprintLayout(state.layout);
  input("buildingCount").disabled = fixed;
  $("buildingCountVal").textContent = fixed ? t("fixedSkyline") : t("buildings", { n: input("buildingCount").value });
  $("weatherIntensityVal").textContent = `${Math.round((Number(input("weatherIntensity").value) || 0) * 100)}%`;
}

function updateCharCount(): void {
  const st = textStats(state.text);
  // U6: the count is only useful near the 500 code-unit limit.
  $("charCount").textContent = st.codeUnits >= 450 ? t("charCount", { chars: st.graphemes, units: st.codeUnits }) : "";
}

function syncDomFromState(): void {
  ($("text") as HTMLTextAreaElement).value = state.text;
  input("sender").value = state.sender;
  document.querySelectorAll<HTMLElement>("#themeGrid .theme-card").forEach((el) => {
    const on = el.dataset.theme === state.theme;
    el.classList.toggle("active", on);
    el.setAttribute("aria-pressed", String(on));
  });
  document.querySelectorAll<HTMLElement>("#aspectSeg button").forEach((el) => {
    const on = el.dataset.aspect === state.aspectRatio;
    el.classList.toggle("active", on);
    el.setAttribute("aria-pressed", String(on));
  });
  select("pbMode").value = state.mode;
  select("preset").value = state.preset;
  select("enterFx").value = state.enter;
  select("holdFx").value = state.hold;
  select("exitFx").value = state.exit;
  // Speed is any value in [0.25, 4] in the schema; if the state's speed is
  // not one of the preset options (share link), add it so it survives.
  const speedSel = select("speed");
  if (![...speedSel.options].some((o) => o.value === String(state.speed))) {
    const o = document.createElement("option");
    o.value = String(state.speed);
    o.textContent = `${state.speed}×`;
    speedSel.appendChild(o);
  }
  speedSel.value = String(state.speed);
  syncRange("enterMs", state.enterMs);
  syncRange("holdMs", state.holdMs);
  syncRange("exitMs", state.exitMs);
  input("loop").checked = state.loop;
  input("lowMotion").checked = state.lowMotion;
  input("separator").value = state.segmentSeparator;
  select("scrollDir").value = state.scrollDirection;
  select("layout").value = state.layout;
  select("glyphDetail").value = String(state.matrixSize);
  input("seed").value = String(state.seed);
  syncRange("buildingCount", state.buildingCount);
  select("weatherKind").value = state.weatherKind;
  syncRange("weatherIntensity", state.weatherIntensity);
  select("camera").value = state.cameraMode;
  select("quality").value = state.quality;
  const theme = getTheme(state.theme);
  applyChromeTheme(theme.id);
  input("textColor").value = state.textColor ?? theme.textColor;
  $("textColorNow").textContent = state.textColor
    ? t("colorCustom", { color: state.textColor })
    : t("colorTheme", { theme: localName(theme) });
  updateRangeLabels();
  updateCharCount();
  syncCreativeChoices();
}

// ---------------------------------------------------------------------------
// Applying state: load, persist (draft + URL)
// ---------------------------------------------------------------------------

function showTextError(msg: string): void {
  $("textError").textContent = msg;
  ($("text") as HTMLTextAreaElement).setAttribute("aria-invalid", "true");
}
function clearTextError(): void {
  $("textError").textContent = "";
  ($("text") as HTMLTextAreaElement).removeAttribute("aria-invalid");
}
function showStatus(msg: string): void {
  $("statusLine").textContent = msg;
}

let loadTimer: number | undefined;
function beginLoadingVisual(revision: number): void {
  window.clearTimeout(loadTimer);
  if (!hasLoadedOnce) {
    $("loadingOverlay").classList.remove("hidden");
    return;
  }
  loadTimer = window.setTimeout(() => {
    if (revision === loadRevision) $("loadingOverlay").classList.remove("hidden");
  }, 180);
}
function endLoadingVisual(): void {
  window.clearTimeout(loadTimer);
  $("loadingOverlay").classList.add("hidden");
}

function validatedEditorConfig(base: ShowConfig): ShowConfig | null {
  const r = configFromState(state, base);
  clearTextError();
  showStatus("");
  if (!r.ok) {
    // Text problems use the shared editor feedback, even if Write is hidden;
    // the running show is left untouched either way.
    const textProblem = state.text.trim().length === 0 || state.text.length > 500 || /<script|javascript:/i.test(state.text);
    if (textProblem) showTextError(r.errors[0]!);
    else showStatus(r.errors[0]!);
    return null;
  }
  return r.config;
}

// Leave an unwritten reply on its lit window. No placeholder show is
// loaded, announced, or made available for sharing.
function blankReply(): boolean {
  return letterDraft?.kind === "reply" && !state.text.trim();
}

function syncLetterDraft(): void {
  if (!letterDraft) return;
  const blank = blankReply();
  $("envelope").hidden = !blank;
  $("envelope").classList.toggle("east", letterDraft.base.replyWindow === "east");
  $("transport").hidden = blank;
  ($("btnShare") as HTMLButtonElement).disabled = blank;
  if (blank) {
    canvas.setAttribute("aria-hidden", "true");
    player.pause();
    clearTextError();
    showStatus("");
    $("noteLine").textContent = "";
    endLoadingVisual();
  } else canvas.removeAttribute("aria-hidden");
}

async function applyConfig(intent?: "play" | "replay", base: ShowConfig = cfg): Promise<void> {
  if (blankReply()) return;
  if (letterDraft && !hasLoadedOnce) intent ??= "play";
  const next = validatedEditorConfig(base);
  if (next && letterDraft && !$("envelope").hidden) {
    syncLetterDraft();
    intent ??= "play";
  }
  if (next) await loadAppliedConfig(next, intent);
}

// Restore an applied show independently of the current editor input.
async function loadAppliedConfig(next: ShowConfig, intent?: "play" | "replay", persist = true): Promise<void> {
  if (!composer) sound?.setShow(unchangedSource()?.performance ?? undefined);
  // Speed is a live clock setting, not a structural scene change. Compare
  // with the requested speed so a speed-only reset does not rebuild the city.
  // The signature is metadata and must not restart a running preview.
  const comparable = { ...cfg, sender: next.sender, playback: { ...cfg.playback, speed: next.playback.speed } };
  if (loaded && JSON.stringify(next) === JSON.stringify(comparable)) {
    const speed = next.playback.speed ?? 1;
    if (player.engine.playbackSpeed !== speed) player.setSpeed(speed);
    cfg = next;
    if (intent === "replay") player.replay();
    else if (intent === "play") player.play();
    if (persist) persistSoon();
    return;
  }
  const revision = ++loadRevision;
  loaded = false;
  beginLoadingVisual(revision);
  try {
    const pending = player.load(next, hasLoadedOnce && !intent);
    // Queue intent before awaiting: a later pause or reload wins (M2 flow).
    if (intent) player.play();
    await pending;
    if (revision === loadRevision) {
      cfg = next;
      loaded = true;
      canvas.setAttribute("aria-label", t("stageLabel", { text: next.scenes.map((s) => s.text).join("") }));
      hasLoadedOnce = true;
      endLoadingVisual();
      // #stageError only carries the startup corrupt-link warning; it stays
      // until the user dismisses it (load failures use the status line).
      if (persist) persistSoon();
    }
  } catch (e) {
    if (revision === loadRevision) {
      endLoadingVisual();
      showStatus(t("playFailed", { error: (e as Error).message }));
    }
  }
}

let applyTimer: number | undefined;
// True once the stage shows a show opened from a share link: a language
// switch must then never swap its text for the other language's starter.
let showFromLink = false;
function scheduleApply(delayMs: number): void {
  if (letterDraft) {
    // Save the input before any debounce, including a deliberately blank
    // reply. Back can arrive before validation or font loading completes.
    saveLetterDraft(letterDraft, state);
    if (blankReply()) syncLetterDraft();
  }
  hideUndo();
  window.clearTimeout(applyTimer);
  applyTimer = window.setTimeout(() => void applyConfig(), delayMs);
}

let canSaveDraft = true;
let persistTimer: number | undefined;
let urlSeq = 0;
// The fragment the editor last wrote or processed. If the address bar
// differs, a navigation (a pasted link) happened that the hashchange
// handler has not processed yet, and no stale state may overwrite it.
let knownHash = location.hash;
function persistSoon(): void {
  if (letterDraft) {
    saveLetterDraft(letterDraft, state);
    return; // never mirror into the main draft or expose a private draft URL
  }
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    if (decodingNav || location.hash !== knownHash || unchangedSource()?.letter === null) return;
    try {
      if (canSaveDraft) localStorage.setItem(DRAFT_KEY, serializeDraft(state));
    } catch {
      /* storage unavailable (private mode etc.) — drafts are best-effort */
    }
    void syncUrl();
  }, 350);
}

interface MirrorMark { skyletterMirror: string; fromLink: boolean }
function isMirrorOf(st: unknown, hash: string): st is MirrorMark {
  return !!st && typeof st === "object" && (st as MirrorMark).skyletterMirror === hash;
}

// The classic editor can play directed pages. Keep the author document
// until an actual edit, then use the edited ShowConfig as for a U22 copy.
let original: { hash: string; state: EditorState; letter: Letter | null; performance?: ShowPerformance | null } | undefined;
function unchangedSource() {
  if (!original || location.hash !== original.hash) return;
  const initial = original.state;
  return (Object.keys(initial) as (keyof EditorState)[]).every(k => k === "quality" || initial[k] === state[k])
    ? original : undefined;
}

async function syncUrl(): Promise<void> {
  if (unchangedSource() || decodingNav || location.hash !== knownHash) return;
  const seq = ++urlSeq;
  const r = configFromState(state, cfg);
  if (!r.ok) return;
  try {
    const enc = await encodeShowConfig(r.config);
    if (seq !== urlSeq) return; // a newer edit or navigation superseded this encode
    if (location.hash !== knownHash) return; // an unprocessed navigation wins
    if (decodingNav || unchangedSource()) return; // preserve a link accepted during encoding
    const url = `#c=${encodeURIComponent(enc)}`;
    // Tag the entry so a reload can tell this self-mirrored fragment from a
    // link someone opened (history state survives reloads, not copies).
    const mark: MirrorMark = { skyletterMirror: url, fromLink: showFromLink };
    const st: unknown = history.state;
    if (location.hash !== url || !isMirrorOf(st, url) || st.fromLink !== showFromLink) history.replaceState(mark, "", url);
    knownHash = location.hash;
  } catch {
    /* encoding is best-effort; the show itself is unaffected */
  }
}

// ---------------------------------------------------------------------------
// Layout: stage box from the aspect preset, letterboxed by CSS grid
// ---------------------------------------------------------------------------

let stageAmbient: StageAmbient | null = null;

function applyLayout(): void {
  // Content box: on phones the wrap is padded so the stage clears the sheet.
  const cs = getComputedStyle(stageWrap);
  const availW = stageWrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const availH = stageWrap.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const editing = document.body.classList.contains("editing") && !document.fullscreenElement;
  const { bottom, right } = editing && composer ? composer.insets() : { bottom: 0, right: 0 };
  const box = stageBox(availW - right, availH - bottom, state.aspectRatio);
  if (composer) {
    canvas.style.marginBottom = bottom + "px";
    canvas.style.marginRight = right + "px";
    // Fill the landing backdrop only. Keep the entire authored frame in view while editing.
    const scale = editing || !composer.blank ? 1 : Math.max(availW / box.width, availH / box.height);
    canvas.style.transform = `scale(${scale})`;
    // Draw the landing for its displayed size, not the untransformed box.
    player.cover = scale > 1 ? { scale, viewW: availW, viewH: availH } : null;
  }
  canvas.style.width = `${box.width}px`;
  canvas.style.height = `${box.height}px`;
  player.aspectRatio = aspectValue(state.aspectRatio);
  player.fit();
  stageAmbient?.sync();
}

// ---------------------------------------------------------------------------
// Transport, fullscreen, immersive
// ---------------------------------------------------------------------------

function togglePlay(): void {
  if (player.isPlayingIntent) {
    player.pause();
    $("btnPlayPause").textContent = t("play");
    $("btnPlayPause").dataset.playing = "false";
    $("btnPlayPause").setAttribute("aria-label", t("play"));
  } else {
    void applyConfig("play");
  }
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else void stageWrap.requestFullscreen?.().catch(() => {});
}

let idleTimer: number | undefined;
function armIdle(): void {
  document.body.classList.remove("idle");
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    if (document.body.classList.contains("immersive") || document.fullscreenElement) {
      document.body.classList.add("idle");
    }
  }, 2500);
}

function toggleImmersive(): void {
  ($("editorOptions") as HTMLDetailsElement).open = false;
  const on = document.body.classList.toggle("immersive");
  $("btnImmersive").setAttribute("aria-pressed", String(on));
  $("btnExitImmersive").hidden = !on;
  (on ? $("btnExitImmersive") : $("btnImmersive")).focus();
  armIdle();
}

function showStageError(msg: string): void {
  const el = $("stageError");
  el.textContent = msg;
  el.hidden = false;
}
function hideStageError(): void {
  const el = $("stageError");
  const hadFocus = document.activeElement === el;
  el.hidden = true;
  if (hadFocus) $("btnPlayPause").focus(); // never strand keyboard focus on <body>
}

// ---------------------------------------------------------------------------
// Share sheet (M5, §11): link variants, QR, system share, poster export.
// Links carry serialized glyph snapshots when they fit the length guard;
// the omission notice in the sheet is part of the contract (never silent).
// ---------------------------------------------------------------------------

let shareLinks: ShareLinks | null = null;
let shareRevision = 0;
let shareCopyRevision = 0;
let shareReturnFocus: HTMLElement | null = null;
const imageSaver = new ImageSaver();

function isCurrentShare(revision: number): boolean {
  return revision === shareRevision && !$("shareSheet").hidden;
}

function setShareActionsReady(ready: boolean): void {
  for (const id of ["shareVariantLetter", "shareVariantPlay", "shareVariantEdit", "shareLinkText", "shareCopy", "shareNative", "posterSize", "sharePoster", "exportScale", "exportFormat", "shareFrame"]) {
    ($(id) as HTMLButtonElement | HTMLInputElement | HTMLSelectElement).disabled = !ready;
  }
  if (ready && $("shareArtwork").hidden) ($("sharePoster") as HTMLButtonElement).disabled = true;
  setRecordUi();
}

function clearShareArtwork(): void {
  const artwork = $("shareArtwork") as HTMLCanvasElement;
  artwork.hidden = true;
  artwork.width = artwork.height = 1;
  $("shareLetter").hidden = true;
  $("shareLetterTitle").textContent = "";
  $("shareArtworkNote").hidden = true;
  const preview = $("sharePreview") as HTMLAnchorElement;
  preview.hidden = true;
  preview.removeAttribute("href");
}

function captureShareArtwork(links: ShareLinks): void {
  const artwork = $("shareArtwork") as HTMLCanvasElement;
  $("shareLetterTitle").textContent = posterHeadline(links.config.scenes.map(s => s.text).join(""));
  void loadLetterFont($("shareLetterTitle").textContent ?? "");
  const preview = $("sharePreview") as HTMLAnchorElement;
  preview.hidden = false;
  $("shareLetter").hidden = false;
  try {
    if (!canvas.width || !canvas.height) throw new Error("Stage is empty");
    // One fixed pixel capture for both thumbnail and poster.
    artwork.width = canvas.width;
    artwork.height = canvas.height;
    const ctx = artwork.getContext("2d");
    if (!ctx) throw new Error("No canvas context");
    ctx.drawImage(canvas, 0, 0);
    artwork.hidden = false;
  } catch {
    artwork.width = artwork.height = 1;
    artwork.hidden = true;
    $("shareArtworkNote").hidden = false;
  }
}

function clearShareData(): void {
  imageSaver.reset();
  recorded = null;
  shareLinks = null;
  clearShareArtwork();
  setShareActionsReady(false);
  setShareVariant("letter");
  $("shareSnapshotNote").hidden = true;
  $("qrBlock").hidden = true;
  $("qrToggle").hidden = true;
  $("shareSheet").classList.remove("native-first");
  $("qrUnavailable").hidden = true;
  $("shareNative").hidden = true;
  const qr = $("shareQr") as HTMLCanvasElement;
  qr.width = qr.height = 1;
  $("shareStatus").textContent = "";
}
const shareVariants = {
  letter: { id: "shareVariantLetter", hint: "shareLetterHint", url: "letterUrl" },
  play: { id: "shareVariantPlay", hint: "sharePlayHint", url: "playUrl" },
  edit: { id: "shareVariantEdit", hint: "shareEditHint", url: "editorUrl" },
} as const;
type ShareVariant = keyof typeof shareVariants;
let shareVariant: ShareVariant = "letter";

function currentShareUrl(): string {
  return shareLinks?.[shareVariants[shareVariant].url] ?? "";
}

// Copy feedback belongs to one variant and one copy attempt, not merely
// one open sheet. A pending clipboard operation cannot be cancelled, but
// its completion must not publish stale feedback or steal focus.
function resetShareCopyFeedback(): number {
  const revision = ++shareCopyRevision;
  const fallback = input("shareUrlFallback");
  fallback.hidden = true;
  fallback.value = "";
  $("shareStatus").textContent = "";
  return revision;
}

function setShareVariant(v: ShareVariant): void {
  resetShareCopyFeedback();
  shareVariant = v;
  for (const [key, { id }] of Object.entries(shareVariants)) {
    $(id).classList.toggle("active", key === v);
    $(id).setAttribute("aria-pressed", String(key === v));
  }
  input("shareLinkText").value = currentShareUrl();
  $("shareVariantHint").textContent = t(shareVariants[v].hint);
  if (shareLinks) {
    const preview = $("sharePreview") as HTMLAnchorElement;
    preview.href = v === "play" ? shareLinks.playUrl : shareLinks.letterUrl;
  }
}

function classicShareConfig() {
  const result = configFromState(state, cfg);
  if (result.ok) return result.config;
  showStatus(result.errors[0]!);
  return null;
}

async function openShareSheet(): Promise<void> {
  if (!$("shareSheet").hidden) return;
  const sourceLetter = composer?.letter ?? unchangedSource()?.letter;
  const show = composer?.performanceForDraft();
  const config = composer ? show?.config : classicShareConfig();
  if (!config) return;
  const revision = ++shareRevision;
  clearShareData();
  shareReturnFocus = document.activeElement instanceof HTMLElement && $("app").contains(document.activeElement)
    ? document.activeElement : $("btnShare");
  $("shareStatus").textContent = t("shareGenerating");
  // Reset before exposing the control. Link generation must preserve the user’s choice.
  input("recordAudio").checked = false;
  $("shareSheet").hidden = false;
  $("shareSheet").querySelector<HTMLElement>(".sheetCard")!.scrollTop = 0;
  $("app").inert = true;
  $("shareClose").focus();
  // Flush debounced edits so the poster frame and the link describe the same show.
  window.clearTimeout(applyTimer);
  try {
    if (!loaded || JSON.stringify(config) !== JSON.stringify(cfg)) {
      if (composer) await previewComposition(config, false, show ?? undefined);
      else await applyConfig();
    }
    if (!isCurrentShare(revision)) return;
    if (!loaded || JSON.stringify(config) !== JSON.stringify(cfg)) throw new Error(t("shareNotLoaded"));
    // The link carries the glyphs the stage actually drew (so recipients,
    // the poster and frame exports match it), minus those drawn from the
    // loaded bundled font, which every device draws the same way.
    const args = [location.origin, location.pathname, new CanvasGlyphSource({}), (g: string) => player.engine.drawnGlyph(g)] as const;
    const links = sourceLetter ? await buildLetterLinks(sourceLetter, ...args) : await buildShareLinks(config, ...args);
    if (!isCurrentShare(revision)) return;
    shareLinks = links;
  } catch (e) {
    if (!isCurrentShare(revision)) return;
    closeShareSheet();
    showStatus(t("shareFailed", { error: (e as Error).message }));
    return;
  }
  $("shareStatus").textContent = "";
  $("shareSnapshotNote").hidden = !shareLinks.snapshotOmitted;
  input("shareUrlFallback").hidden = true;
  setShareVariant("letter");
  captureShareArtwork(shareLinks);
  const canNativeShare = typeof navigator.share === "function";
  $("shareNative").hidden = !canNativeShare;
  // U6: on touch devices the phone that would scan the QR is this one, and
  // the system share sheet is the natural way to send.
  $("shareSheet").classList.toggle("native-first", canNativeShare && coarsePointer());
  setShareActionsReady(true);
  // Recording (§14): honestly unavailable where the platform lacks
  // MediaRecorder/captureStream (older Safari) — note instead of a
  // dead button; image/poster export remains available there.
  $("recordNote").hidden = recordSupported;
  // Both printed and on-screen QR codes always deliver a letter.
  const qrCanvas = $("shareQr") as unknown as HTMLCanvasElement;
  try {
    // QR generation is only needed once the share sheet is opened.
    const { encodeQr, drawQr } = await import("./sharing/qr/qr");
    if (!isCurrentShare(revision)) return;
    const qr = encodeQr(shareLinks.letterUrl);
    // Fit whole CSS pixels per module (including the quiet zone) at DPR 1.
    // A 2x backing store also preserves sharp modules on high-DPR displays.
    const modules = qr.size + 8;
    const cssScale = Math.max(1, Math.floor(196 / modules));
    const scale = cssScale * 2;
    const dim = modules * scale;
    qrCanvas.width = dim;
    qrCanvas.height = dim;
    qrCanvas.style.width = `${modules * cssScale}px`;
    const ctx = qrCanvas.getContext("2d")!;
    drawQr(ctx, qr, 0, 0, scale);
    $("qrBlock").hidden = false;
    $("qrUnavailable").hidden = true;
  } catch {
    if (!isCurrentShare(revision)) return;
    $("qrBlock").hidden = true;
    $("qrUnavailable").hidden = false;
  }
  if (!$("qrBlock").hidden && coarsePointer()) {
    $("qrBlock").hidden = true;
    setQrToggle(false);
    $("qrToggle").hidden = false;
  }
}

function coarsePointer(): boolean {
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

function setQrToggle(open: boolean): void {
  const btn = $("qrToggle");
  btn.setAttribute("aria-expanded", String(open));
  btn.textContent = t(open ? "qrHide" : "qrShow");
}

function closeShareSheet(): void {
  ++shareRevision;
  if (recorder) {
    recorder.cancel();
    stopRecordTimer();
    recorder = null;
    restoreRecordingPlayback();
  }
  clearShareData();
  $("shareSheet").hidden = true;
  $("app").inert = false;
  shareReturnFocus?.focus();
  shareReturnFocus = null;
}

async function copyShareLink(): Promise<void> {
  const revision = shareRevision;
  const url = currentShareUrl();
  if (!url || !isCurrentShare(revision)) return;
  const copyRevision = resetShareCopyFeedback();
  const isCurrentCopy = () => isCurrentShare(revision) && copyRevision === shareCopyRevision;
  const fallback = input("shareUrlFallback");
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(url);
    if (!isCurrentCopy()) return;
    $("shareStatus").textContent = t("copied");
  } catch {
    if (!isCurrentCopy()) return;
    $("shareStatus").textContent = t("copyManual");
    fallback.value = url;
    fallback.hidden = false;
    fallback.focus();
    fallback.select();
  }
}

async function nativeShare(): Promise<void> {
  if (!shareLinks || !isCurrentShare(shareRevision) || typeof navigator.share !== "function") return;
  try {
    await navigator.share({
      title: t("brand"),
      text: t("tagline"),
      url: currentShareUrl(),
    });
  } catch {
    /* user dismissed the share dialog — nothing to report */
  }
}

/** Report how an image save ended, unless another tap or sheet owns the status. */
function reportImageSave(result: SaveImageResult, revision: number, saved: MessageKey, ready: MessageKey): void {
  if (result === "ignored" || !isCurrentShare(revision)) return;
  $("shareStatus").textContent = result === "saved" ? t(saved) : result === "needsTap" ? t(ready) : "";
}

async function savePoster(): Promise<void> {
  const revision = shareRevision;
  const links = shareLinks;
  if (!links || !isCurrentShare(revision)) return;
  const artwork = $("shareArtwork") as HTMLCanvasElement;
  if (artwork.hidden) { $("shareStatus").textContent = t("posterFailed"); return; }
  const sizeId = select("posterSize").value as PosterSizeId;
  try {
    const result = await imageSaver.save(`poster:${revision}:${sizeId}`,
      () => renderSharePoster(links, artwork, sizeId, revision));
    reportImageSave(result, revision, "posterSaved", "posterReady");
  } catch {
    if (isCurrentShare(revision)) $("shareStatus").textContent = t("posterFailed");
  }
}

/** Null when the sheet closed or moved on to another show meanwhile. */
async function renderSharePoster(
  links: ShareLinks, artwork: HTMLCanvasElement, sizeId: PosterSizeId, revision: number,
): Promise<RenderedImage | null> {
  const shareConfig = links.config;
  const poster = document.createElement("canvas");
  try {
    const [{ POSTER_SIZES, drawPoster }, { encodeQr }] = await Promise.all([
      import("./sharing/poster"), import("./sharing/qr/qr"),
    ]);
    if (!isCurrentShare(revision)) return null;
    const size = POSTER_SIZES[sizeId] ?? POSTER_SIZES["4:5"];
    poster.width = size.width;
    poster.height = size.height;
    const ctx = poster.getContext("2d");
    if (!ctx) throw new Error("No canvas context");
    const theme = getTheme(shareConfig.theme);
    const headline = posterHeadline(shareConfig.scenes.map(s => s.text).join(""));
    await loadLetterFont(headline + (shareConfig.sender ?? ""));
    if (!isCurrentShare(revision)) return null;
    let qr = null;
    try { qr = encodeQr(links.letterUrl); } catch { /* oversized URL */ }
    drawPoster(ctx, {
      frame: artwork, width: size.width, height: size.height,
      text: headline, sender: shareConfig.sender,
      bgTop: theme.sky.top, bgBottom: theme.sky.bottom,
      accent: shareConfig.textColor ?? theme.textColor, qr,
      siteLabel: new URL(links.letterUrl).host,
    });
    const blob = await canvasToBlob(poster, "png");
    return isCurrentShare(revision) ? { blob, name: `skyletter-poster-${sizeId.replace(":", "x")}.png` } : null;
  } finally {
    poster.width = poster.height = 1;
  }
}

// ---------------------------------------------------------------------------
// Export (M6, §14): current-frame image (offscreen deterministic render,
// never a DOM screenshot) and live-show video recording (MediaRecorder).
// ---------------------------------------------------------------------------

async function saveFrameImage(): Promise<void> {
  const revision = shareRevision;
  if (!shareLinks || !isCurrentShare(revision)) return;
  const shareConfig = shareLinks.config;
  const scale = Number(select("exportScale").value) as FrameExportScale;
  const format = select("exportFormat").value as FrameExportFormat;
  try {
    // The key leaves out the time on purpose: the show plays on, and a second
    // tap must save the frame that the first one chose.
    const result = await imageSaver.save(`frame:${revision}:${scale}:${format}`, async () => {
      $("shareStatus").textContent = t("frameExporting");
      const off = await renderFrameExportCanvas(
        shareConfig,
        player.engine.elapsedMs,
        canvas.width,
        canvas.height,
        scale === 2 ? 2 : 1,
        { quality: player.engine.quality.level, reducedMotion: player.engine.reducedMotion,
          presentation: player.engine.presentation, singlePass: player.engine.singlePass },
      );
      const blob = await canvasToBlob(off as unknown as HTMLCanvasElement, format);
      return isCurrentShare(revision) ? { blob, name: exportFileName(state.text, shareConfig.theme, format) } : null;
    });
    reportImageSave(result, revision, "frameSaved", "frameReady");
  } catch {
    if (!isCurrentShare(revision)) return;
    $("shareStatus").textContent = t("frameFailed");
  }
}

const recordSupported =
  typeof (globalThis as any).MediaRecorder !== "undefined" &&
  typeof (canvas as any).captureStream === "function";
let recorder: ShowRecorder | null = null;
/** A finished video waiting for its own tap (iPhone, iPad). It stays until the
 *  sheet closes or another recording starts: redoing it takes a whole show. */
let recorded: { file: File; silent: boolean } | null = null;
let recordTimer: number | undefined;

function setRecordUi(): void {
  const active = recorder !== null; // includes replay preparation and finalization
  ($("shareRecord") as HTMLButtonElement).disabled = !recordSupported || active || !shareLinks;
  input("recordAudio").disabled = !recordSupported || active;
  $("recordCancel").hidden = !active;
  $("recordSave").hidden = active || !recorded;
  ($("recordSave") as HTMLButtonElement).disabled = false;
  if (!active) $("recordProgress").textContent = "";
}

function stopRecordTimer(): void {
  window.clearInterval(recordTimer);
  recordTimer = undefined;
}

function isCurrentRecording(session: ShowRecorder, revision: number): boolean {
  return recorder === session && isCurrentShare(revision);
}

function restoreRecordingPlayback(): void {
  sound?.releaseCapture();
  if (!player.engine.singlePass) return;
  player.pause();
  player.engine.singlePass = false;
  player.engine.seek(0);
  player.emitStatus();
}

function finishRecordingUi(session: ShowRecorder, revision: number, msg: string): void {
  if (!isCurrentRecording(session, revision)) return;
  stopRecordTimer();
  recorder = null;
  restoreRecordingPlayback();
  setRecordUi();
  $("shareStatus").textContent = msg;
}

/** Recording ends long after its tap, so the share sheet needs a new one.
 *  Nothing may be awaited before shareFile. */
async function saveRecording(): Promise<void> {
  const video = recorded;
  const btn = $("recordSave") as HTMLButtonElement;
  if (!video || btn.disabled) return;
  btn.disabled = true;
  imageSaver.reset(); // an image still rendering must not ask for a second sheet
  const result = await shareFile(navigator, video.file);
  if (recorded !== video) return;
  btn.disabled = false;
  if (result === "cancelled") {
    $("shareStatus").textContent = t(video.silent ? "recordSilentReady" : "recordReady");
    return;
  }
  if (result !== "shared") downloadBlob(video.file, video.file.name);
  $("shareStatus").textContent = t(video.silent ? "recordSilentSaved" : "recordSaved");
}

async function startRecording(fallback = false): Promise<void> {
  if (!recordSupported || !shareLinks || recorder || !isCurrentShare(shareRevision)) return;
  const revision = shareRevision;
  const shareConfig = shareLinks.config;
  const text = state.text;
  let startedAt = 0;
  let recordedMs = 0; // frozen when stop is requested, before any Blob I/O
  const requested = !fallback && input("recordAudio").checked;
  const mp4First = savesThroughShareSheet();
  const audioMime = requested ? pickMimeType(m => MediaRecorder.isTypeSupported(m), true, mp4First) : undefined;
  let audio: MediaStreamTrack | undefined;
  const session = new ShowRecorder({
    getStream: () => canvas.captureStream(RECORD_FPS),
    createRecorder: (stream, mimeType) => {
      if (audio) (stream as MediaStream).addTrack(audio);
      return new (globalThis as any).MediaRecorder(stream, {
        mimeType: audio ? audioMime : mimeType,
        videoBitsPerSecond: recordingBitrate(canvas.width, canvas.height),
      });
    },
    isTypeSupported: (m) => (globalThis as any).MediaRecorder.isTypeSupported(m),
    mp4First,
    onFinalize: (blob, mimeType) => void (async () => {
      if (!isCurrentRecording(session, revision)) return;
      const ext = fileExtensionForMime(mimeType);
      const name = exportFileName(text, shareConfig.theme, "png").replace(/\.png$/, `.${ext}`);
      try {
        const file = await finalizeRecordingBlob(blob, mimeType, recordedMs);
        if (!isCurrentRecording(session, revision)) return;
        const video = videoForPhotos(file, name);
        if (video) {
          recorded = { file: video, silent: fallback };
          finishRecordingUi(session, revision, t(fallback ? "recordSilentReady" : "recordReady"));
          return;
        }
        downloadBlob(file, name);
        finishRecordingUi(session, revision, t(fallback ? "recordSilentSaved" : "recordSaved"));
      } catch {
        finishRecordingUi(session, revision, t("recordSaveFailed"));
      }
    })(),
    onError: () => {
      if (!isCurrentRecording(session, revision)) return;
      finishRecordingUi(session, revision, t("recordFailed"));
      // A codec probe can succeed even when the encoder rejects this stream.
      if (audio) void startRecording(true);
    },
  });
  recorder = session;
  recorded = null;
  setRecordUi();
  $("recordProgress").textContent = t("recordPreparing");
  // The sheet has already flushed and loaded the exact directed preview.
  player.pause();
  player.engine.singlePass = true;
  if (audioMime) audio = await sound?.capture(audioMime);
  if (!isCurrentRecording(session, revision)) return;
  fallback ||= requested && !audio;
  if (loaded) player.engine.seek(0);
  if (!loaded || !session.start()) {
    finishRecordingUi(session, revision, t("recordStartFailed"));
    return;
  }
  startedAt = performance.now();
  if (!isCurrentRecording(session, revision)) return;
  player.play();
  $("shareStatus").textContent = fallback ? t("recordSilent") : "";
  const duration = player.engine.durationMs;
  recordTimer = window.setInterval(() => {
    if (!isCurrentRecording(session, revision)) return;
    const elapsed = player.engine.elapsedMs;
    $("recordProgress").textContent =
      t("recordProgress", { elapsed: (elapsed / 1000).toFixed(1), duration: (duration / 1000).toFixed(1) });
    if (duration > 0 && elapsed >= duration) {
      stopRecordTimer();
      $("recordProgress").textContent = t("recordEncoding");
      recordedMs = performance.now() - startedAt;
      session.stop();
    }
  }, 200);
}

function cancelRecording(): void {
  const session = recorder;
  if (!session) return;
  const revision = shareRevision;
  session.cancel();
  finishRecordingUi(session, revision, t("recordCancelled"));
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

// Each Reset owns one snapshot; subsequent editor edits/navigation retire it.
let undoSnapshot: { state: EditorState; cfg: ShowConfig; hash: string; historyState: unknown; draft: string | null; fromLink: boolean } | null = null;
let undoTimer: number | undefined;
function hideUndo(): void {
  window.clearTimeout(undoTimer);
  undoSnapshot = null;
  $("undoToast").hidden = true;
}

function wireControls(): void {
  const structural = () => {
    readDomIntoState();
    scheduleApply(180);
  };
  for (const id of ["pbMode", "enterFx", "holdFx", "exitFx", "layout", "glyphDetail", "scrollDir", "weatherKind", "camera"]) {
    select(id).addEventListener("change", structural);
  }
  for (const id of ["enterMs", "holdMs", "exitMs", "buildingCount", "weatherIntensity"]) {
    input(id).addEventListener("input", () => {
      readDomIntoState();
      scheduleApply(220);
    });
  }
  input("sender").addEventListener("input", structural);
  input("separator").addEventListener("change", structural);
  input("seed").addEventListener("change", structural);
  input("loop").addEventListener("change", structural);
  input("lowMotion").addEventListener("change", structural);

  select("preset").addEventListener("change", () => {
    const preset = getPreset(select("preset").value);
    select("enterFx").value = preset.enter;
    select("holdFx").value = preset.hold;
    select("exitFx").value = preset.exit;
    structural();
  });

  const textEl = $("text") as HTMLTextAreaElement;
  textEl.addEventListener("input", () => {
    state = { ...state, text: textEl.value };
    updateCharCount();
    if (configFromState(state, cfg).ok) clearTextError();
    scheduleApply(400);
  });

  select("speed").addEventListener("change", () => {
    readDomIntoState();
    if (!loaded) {
      scheduleApply(0);
      return;
    }
    player.setSpeed(state.speed);
    // Keep the applied snapshot in step with the actual running clock.
    cfg = { ...cfg, playback: { ...cfg.playback, speed: player.engine.playbackSpeed } };
    persistSoon();
  });

  select("quality").addEventListener("change", () => {
    readDomIntoState();
    player.setQualityOverride(qualityLevel(state.quality));
    persistSoon();
  });

  input("textColor").addEventListener("input", () => {
    state = { ...state, textColor: input("textColor").value };
    $("textColorNow").textContent = t("colorCustom", { color: state.textColor ?? "" });
    scheduleApply(220);
  });
  $("btnTextColorReset").addEventListener("click", () => {
    state = { ...state, textColor: null };
    syncDomFromState();
    scheduleApply(60);
  });

  $("btnRandomSeed").addEventListener("click", () => {
    state = { ...state, seed: Math.floor(Math.random() * 1_000_000) };
    input("seed").value = String(state.seed);
    scheduleApply(60);
  });

  $("btnPlayPause").addEventListener("click", togglePlay);
  $("btnReplay").addEventListener("click", () => void applyConfig("replay"));
  $("btnFullscreen").addEventListener("click", toggleFullscreen);
  $("btnImmersive").addEventListener("click", toggleImmersive);
  $("btnExitImmersive").addEventListener("click", toggleImmersive);
  canvas.addEventListener("dblclick", toggleFullscreen);
  $("stageError").addEventListener("click", hideStageError);
  $("stageError").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // handled here: never also a transport shortcut
      hideStageError();
    }
  });

  const seek = input("seek");
  seek.addEventListener("pointerdown", () => { scrubbing = true; });
  seek.addEventListener("pointerup", () => { scrubbing = false; });
  seek.addEventListener("pointercancel", () => { scrubbing = false; });
  seek.addEventListener("input", () => {
    const dur = player.engine.durationMs;
    if (dur > 0) player.seek((Number(seek.value) / 1000) * dur);
  });

  // U6: Reset is undoable until a subsequent edit/navigation or timeout.
  $("btnReset").addEventListener("click", () => {
    if (decodingNav || location.hash !== knownHash) return;
    hideUndo();
    window.clearTimeout(applyTimer);
    window.clearTimeout(persistTimer);
    ++urlSeq;
    let draft: string | null = null;
    if (!letterDraft) {
      try { draft = localStorage.getItem(DRAFT_KEY); } catch { /* ignore */ }
    }
    undoSnapshot = { state: { ...state }, cfg, hash: location.hash, historyState: history.state, draft, fromLink: showFromLink };
    showFromLink = !!letterDraft;
    input("shareUrlFallback").hidden = true;
    if (!letterDraft) {
      try {
        if (canSaveDraft) localStorage.removeItem(DRAFT_KEY);
      } catch { /* ignore */ }
    }
    const resetBase = letterDraft?.base ?? starterShowConfig();
    state = stateFromConfig(resetBase);
    syncDomFromState();
    player.setQualityOverride(null);
    applyLayout();
    if (letterDraft) {
      saveLetterDraft(letterDraft, state);
      syncLetterDraft();
    } else {
      history.replaceState(null, "", location.pathname);
      knownHash = location.hash;
    }
    void applyConfig("play", resetBase);
    $("undoToastText").textContent = t("resetDone");
    $("btnUndoReset").hidden = false;
    $("undoToast").hidden = false;
    window.clearTimeout(undoTimer);
    undoTimer = window.setTimeout(hideUndo, 6000);
  });
  $("btnUndoReset").addEventListener("click", () => {
    const snap = undoSnapshot;
    if (!snap) return;
    // A hashchange may not have fired yet, or the new link may still be decoding.
    if (decodingNav || location.hash !== knownHash) {
      hideUndo();
      return;
    }
    window.clearTimeout(applyTimer);
    window.clearTimeout(persistTimer);
    ++urlSeq;
    if (!letterDraft) {
      try {
        if (snap.draft !== null) localStorage.setItem(DRAFT_KEY, snap.draft);
        else localStorage.removeItem(DRAFT_KEY);
      } catch { /* ignore */ }
    }
    state = { ...snap.state };
    showFromLink = snap.fromLink;
    syncDomFromState();
    player.setQualityOverride(qualityLevel(state.quality));
    applyLayout();
    if (letterDraft) {
      saveLetterDraft(letterDraft, state);
      syncLetterDraft();
    } else {
      history.replaceState(snap.historyState, "", location.pathname + snap.hash);
      knownHash = location.hash;
    }
    // Resume valid edits that Reset canceled before their debounce/load/save.
    // Invalid input instead restores the last applied show and saved draft/hash.
    if (!blankReply()) {
      const restored = validatedEditorConfig(snap.cfg);
      if (restored) void loadAppliedConfig(restored, "play");
      else if (snap.cfg.scenes.length) void loadAppliedConfig(snap.cfg, "play", false);
    }
    undoSnapshot = null;
    $("undoToastText").textContent = t("resetUndone");
    $("btnUndoReset").hidden = true;
    window.clearTimeout(undoTimer);
    undoTimer = window.setTimeout(hideUndo, 2500);
    $("editorOptions").querySelector("summary")?.focus();
  });

  wireShareControls();
  wireStageResize();
}

function wireShareControls(): void {
  $("btnShare").addEventListener("click", () => void openShareSheet());
  $("shareClose").addEventListener("click", closeShareSheet);
  $("shareSheet").addEventListener("click", (e) => {
    if (e.target === $("shareSheet")) closeShareSheet();
  });
  $("shareVariantLetter").addEventListener("click", () => setShareVariant("letter"));
  $("shareVariantPlay").addEventListener("click", () => setShareVariant("play"));
  $("shareVariantEdit").addEventListener("click", () => setShareVariant("edit"));
  $("shareCopy").addEventListener("click", () => void copyShareLink());
  $("shareNative").addEventListener("click", () => void nativeShare());
  $("qrToggle").addEventListener("click", () => {
    const open = $("qrBlock").hidden;
    $("qrBlock").hidden = !open;
    setQrToggle(open);
  });
  $("sharePoster").addEventListener("click", () => void savePoster());
  $("shareFrame").addEventListener("click", () => void saveFrameImage());
  // An image for the old choice, kept or rendering, retires with its prompt.
  for (const [id, kind] of [["posterSize", "poster:"], ["exportScale", "frame:"], ["exportFormat", "frame:"]] as const) {
    $(id).addEventListener("change", () => {
      if (imageSaver.drop(kind)) $("shareStatus").textContent = "";
    });
  }
  $("shareRecord").addEventListener("click", () => void startRecording());
  $("recordCancel").addEventListener("click", cancelRecording);
  $("recordSave").addEventListener("click", () => void saveRecording());

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing) return; // focused control or IME handled it
    const sheet = $("shareSheet");
    if (!sheet.hidden) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeShareSheet();
      } else if (e.key === "Tab") {
        const focusable = [...sheet.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]")]
          .filter((el) => el.getClientRects().length > 0);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first && last && (!focusable.includes(document.activeElement as HTMLElement) ||
            (e.shiftKey ? document.activeElement === first : document.activeElement === last))) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
      return; // no editor transport/layout shortcuts while modal
    }
    if (composer) return;
    if (e.key === "Escape" && document.body.classList.contains("immersive") && !document.fullscreenElement) {
      e.preventDefault();
      toggleImmersive();
      return;
    }
    const t = e.target as HTMLElement;
    if (e.isComposing || t.closest("input, textarea, select, [contenteditable]")) return;
    switch (e.code) {
      case "Space":
        if (t.closest("button, summary")) return; // preserve native control activation
        e.preventDefault();
        togglePlay();
        break;
      case "ArrowLeft":
        e.preventDefault();
        player.seek(player.engine.positionMs - 5000);
        break;
      case "ArrowRight":
        e.preventDefault();
        player.seek(player.engine.positionMs + 5000);
        break;
      case "KeyR":
        void applyConfig("replay");
        break;
      case "KeyF":
        toggleFullscreen();
        break;
      case "KeyH":
        toggleImmersive();
        break;
      case "KeyM":
        if (e.ctrlKey || e.metaKey || e.altKey || !sound) return;
        sound.toggle();
        break;
      default:
        return;
    }
    armIdle();
  });
  // A fine primary pointer does not rule out a secondary touchscreen.
  const coarsePointer = window.matchMedia("(any-pointer: coarse)");
  const syncCoarsePointer = (): void => { document.body.classList.toggle("has-coarse-pointer", coarsePointer.matches); };
  syncCoarsePointer();
  coarsePointer.addEventListener("change", syncCoarsePointer);
  document.addEventListener("pointermove", armIdle);
  document.addEventListener("fullscreenchange", () => {
    applyLayout();
    armIdle();
  });
}

function wireStageResize(): void {
  let rafPending = false;
  const ro = new ResizeObserver(() => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      applyLayout();
    });
  });
  if (composer) ro.observe($("letterDesk"));
  ro.observe(stageWrap);
  if (!stageAmbient) stageAmbient = mountStageAmbient(canvas, stageWrap, () => player.engine.lastFrame !== null && player.engine.city !== null);
}

// ---------------------------------------------------------------------------
// Init: share link (#c=) > local draft > defaults
// ---------------------------------------------------------------------------

async function decodeSharedHash(encoded: string) {
  try {
    return await decodeSharedShow(decodeURIComponent(encoded));
  } catch (e) {
    if (e instanceof UnsupportedLetterVersion) return "unsupported" as const;
    console.warn("SkyLetter: share link could not be decoded:", e);
    return null;
  }
}

let hashNavSeq = 0;
/** hashNavSeq of a link still being decoded (0: none). */
let decodingNav = 0;
const corruptLinkMsg = () => t("corruptLinkDraft");

/**
 * A link pasted into an already-open tab only changes the hash, which does
 * not reload the document. Load the new show in place, and first cancel
 * every debounced apply/draft/URL write still pending for the previous
 * show so none of them can rewrite the hash back. (Our own URL mirroring
 * uses history.replaceState, which never fires hashchange.)
 */
async function onEditorHashChange(e: HashChangeEvent): Promise<void> {
  // Act on the navigation's own destination, not whatever the URL says by
  // the time this task runs.
  let destination = location.hash;
  try { destination = new URL(e.newURL).hash; } catch { /* keep location.hash */ }
  // Every navigation supersedes both a link still decoding and old URL writes.
  const nav = ++hashNavSeq;
  ++urlSeq;
  knownHash = destination;
  decodingNav = 0;
  const route = parseShareRoute(destination);
  if (composer || route.play || letterDraft || isLetterDraftHash(destination)) {
    location.reload(); // recipient and isolated drafts each have their own boot path
    return;
  }
  if (!route.encoded) return; // bare URL / unrelated fragment: keep the show
  // Until the link is decoded, nothing may mirror the old show into the URL
  // (syncUrl checks this); the old show itself keeps running meanwhile.
  decodingNav = nav;
  const decoded = await decodeSharedHash(route.encoded);
  // Superseded by a later navigation, or the URL no longer names this link.
  if (nav !== hashNavSeq || location.hash !== destination) return;
  decodingNav = 0;
  if (!classic && decoded && decoded !== "unsupported" && decoded.letter) {
    location.reload();
    return;
  }
  original = undefined;
  if (decoded === "unsupported") {
    hideUndo();
    window.clearTimeout(persistTimer);
    showFromLink = true;
    original = { hash: destination, state: { ...state }, letter: null };
    showStageError(t("letterVersion"));
    return;
  }
  if (!decoded) {
    showStageError(t("corruptLinkKeep"));
    persistSoon(); // the current show stays; mirror it back into the URL
    return;
  }
  // Retire the old show's pending apply/draft/URL writes; applyConfig below
  // also retires any of its loads still in flight.
  hideUndo();
  window.clearTimeout(applyTimer);
  window.clearTimeout(persistTimer);
  ++urlSeq;
  if (!$("shareSheet").hidden) closeShareSheet();
  hideStageError();
  const quality = state.quality;
  const next = decoded.config;
  state = { ...stateFromConfig(next), quality };
  if (decoded.letter) original = { hash: destination, state: { ...state }, letter: decoded.letter, performance: decoded.performance };
  // Back/Forward onto a fragment this tab mirrored itself restores that
  // entry's provenance, exactly as a reload does (init); anything else is
  // an opened link.
  const st: unknown = history.state;
  showFromLink = isMirrorOf(st, destination) ? st.fromLink : true;
  syncDomFromState();
  applyLayout();
  await applyConfig("play", next);
}

/** Re-render every piece of copy the editor built in TypeScript. */
function relocalizeEditor(): void {
  if (letterDraft) {
    $("draftKind").textContent = t(letterDraft.kind === "reply" ? "replyDraft" : "copyDraft");
    $("envelopeTitle").textContent = t("replyPrompt");
  }
  // The language switch speaks the other language: its label and its
  // accessible name both, so the button itself carries that lang.
  const toggle = $("langToggle");
  $("langToggleText").textContent = t("langToggle");
  toggle.lang = getLang() === "en" ? "zh-CN" : "en";
  toggle.setAttribute("aria-label", t("langToggleLabel"));
  fillOptions(select("preset"), ANIMATION_PRESETS.map((p) => p.id),
    new Map(ANIMATION_PRESETS.map((p) => [p.id, localName(p)])));
  fillOptions(select("enterFx"), ENTER_IDS);
  fillOptions(select("holdFx"), HOLD_IDS);
  fillOptions(select("exitFx"), EXIT_IDS);
  buildThemeCards();
  buildPresetCards();
  buildAspectSeg();
}

async function previewComposition(next: ShowConfig, blank: boolean, show?: ShowPerformance): Promise<void> {
  state = stateFromConfig(next);
  if (blank) state.aspectRatio = next.aspectRatio;
  applyChromeTheme(state.theme);
  applyLayout();
  showStatus("");
  player.pause();
  sound?.setShow(show);
  await loadAppliedConfig(next, undefined, false);
  if (!loaded || cfg !== next) return;
  if (blank) {
    canvas.setAttribute("aria-label", getLang() === "en" ? "Night skyline" : "城市夜景");
    // On the full clock, partway into the hush before the letter: the camera
    // has landed and enough windows are dark to see the walls around them.
    // At zero it is still pressed up against one dark window.
    player.seek(presentationFor(next) === "2" ? player.engine.openingMs - 900 : 0);
  } else {
    player.seek(player.engine.openingMs);
    player.play();
  }
}

function wireClassicLanguage(): void {
  relocalizeEditor();
  $("langToggle").addEventListener("click", () => {
    // An untouched starter show follows the language (我想你了♡ <-> Miss you ♡);
    // anything the user wrote or loaded from a link stays as it is.
    const before = getLang();
    const untouched = !showFromLink && JSON.stringify({ ...state, quality: "auto" }) === JSON.stringify(starterEditorState(before));
    setLang(before === "en" ? "zh" : "en");
    relocalizeEditor();
    if (untouched) {
      hideUndo();
      state = { ...starterEditorState(), quality: state.quality };
      window.clearTimeout(applyTimer);
      void applyConfig(undefined, starterShowConfig());
    }
    syncDomFromState();
    player.emitStatus();
    showStatus("");
    // Re-validate so the text error shows in the new language.
    const r = configFromState(state, cfg);
    if (!r.ok && !blankReply()) showTextError(r.errors[0] ?? "");
  });
}

async function init(): Promise<void> {
  applyLanguage();
  // U19e: `?bench` (or `?bench=quick`) measures this device's frame costs
  // instead of opening the editor (src/app/bench.ts, its own chunk).
  const bench = new URLSearchParams(location.search).get("bench");
  if (bench !== null) {
    document.body.classList.remove("editor-pending");
    player.destroy();
    const { runBench } = await import("./app/bench");
    await runBench(bench);
    return;
  }
  // Recipient links (#l= letters, #p= direct play) boot the minimal play view and
  // never touch the editor (M5, §11).
  const bootRoute = parseShareRoute(location.hash);
  if (bootRoute.play) {
    document.body.classList.remove("editor-pending");
    window.addEventListener("hashchange", () => location.reload());
    // Only the recipient Player should own resize/visibility listeners.
    player.destroy();
    document.body.classList.add("play-mode");
    const view = await import("./app/playView").catch(() => null);
    if (!view) {
      // A stale shell can request a retired chunk after a deployment.
      endLoadingVisual();
      $("playErrorMsg").textContent = t("recipientRenderFailed");
      $("playError").hidden = false;
      $("playErrorBtn").onclick = () => { location.href = location.pathname; };
      $("playErrorBtn").focus();
      return;
    }
    await view.bootPlayView(bootRoute.encoded, bootRoute.letter);
    return;
  }
  let draft: EditorState | null = null;
  let protectedDraft = false;
  if (!letterDraft) {
    try {
      const restored = restoreEditorDraft(localStorage);
      draft = restored.draft;
      canSaveDraft = restored.canSave;
      protectedDraft = !canSaveDraft;
    } catch { canSaveDraft = false; }
  }

  const route = bootRoute;
  const decoded = route.encoded ? await decodeSharedHash(route.encoded) : null;
  const shared = decoded === "unsupported" ? null : decoded?.config;
  const shareError = !!route.encoded && !shared;
  const source = decoded && decoded !== "unsupported" ? decoded.letter : null;
  if (!classic && ((!location.hash && !protectedDraft) || source)) {
    const { mountComposer } = await import("./app/composer");
    fillOptions(select("enterFx"), ENTER_IDS);
    fillOptions(select("holdFx"), HOLD_IDS);
    fillOptions(select("exitFx"), EXIT_IDS);
    composer = mountComposer({
      source: source ?? undefined,
      classicDraft: !!draft,
      preview: previewComposition,
      share: () => void openShareSheet(),
    });
  } else if (letterDraft) {
    showFromLink = true;
    cfg = letterDraft.base;
    state = restoreLetterDraft(letterDraft);
    $("draftContext").hidden = false;
    $("deviceHint").hidden = true;
    $("tabHint").hidden = false;
    $("backToLetter").addEventListener("click", () => history.back());
    $("myDraft").addEventListener("click", () => location.assign(location.pathname + "?classic"));
  } else if (shared) {
    // A fragment this tab mirrored itself (then reloaded) keeps the show's
    // provenance: an untouched starter is still the starter. Any other
    // fragment came from a link.
    const st: unknown = history.state;
    showFromLink = isMirrorOf(st, location.hash) ? st.fromLink : true;
    cfg = shared;
    state = stateFromConfig(cfg);
    // Shared show content wins; rendering quality is a local preference.
    if (draft) state.quality = draft.quality;
  } else if (draft) {
    state = draft;
  }

  if (!composer && (decoded === "unsupported" || decoded?.letter)) {
    if (decoded === "unsupported") showFromLink = true;
    original = { hash: location.hash, state: { ...state }, letter: decoded === "unsupported" ? null : decoded.letter,
      performance: decoded === "unsupported" ? null : decoded.performance };
  }
  if (!composer) {
    document.documentElement.classList.remove("landing");
    const [{ wireEditorChrome }, { wireMotionPreview }] = await Promise.all([
      import("./app/editorChrome"), import("./app/motionPreview"),
    ]);
    wireClassicLanguage();
    motionPreview = wireMotionPreview(covers);
    syncDomFromState();
    wireEditorChrome();
  }

  // OS-level reduced motion is OR-ed with the config flag by the engine.
  const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const applyMotionPref = () => { player.engine.lowMotion = motionMq.matches; };
  motionMq.addEventListener("change", applyMotionPref);
  applyMotionPref();

  player.aspectRatio = aspectValue(state.aspectRatio);
  player.setQualityOverride(qualityLevel(state.quality));
  // §13 initial-quality heuristic (M6): on "auto", constrained devices
  // start the adaptive scaler one tier lower; an explicit choice (which
  // setQualityOverride just pinned) is never overridden.
  if (state.quality === "auto") {
    const hint = initialQualityLevel("auto", readQualityEnv());
    if (hint !== null) {
      player.engine.quality.startLevel = hint;
      player.engine.quality.level = hint;
    }
  }
  const soundBtn = $(composer ? "composeSound" : "btnSound");
  if (LetterSound.supported) {
    sound = new LetterSound(() => player.engine,
      (on) => soundBtn.setAttribute("aria-pressed", String(on)));
    player.onClock = sound.sync;
    soundBtn.addEventListener("click", () => sound!.toggle());
    for (const track of ["ambient", "city", "lights", "music"] as const) {
      const slider = input("mix-" + track);
      slider.oninput = () => sound!.setGain(track, slider.valueAsNumber / 100);
    }
  } else {
    soundBtn.hidden = $("mixControls").hidden = $("recordAudioLabel").hidden = true;
  }
  window.addEventListener("hashchange", (e) => void onEditorHashChange(e));
  if (composer) {
    wireShareControls();
    wireStageResize();
    document.body.classList.remove("editor-pending");
    composer.play();
    return;
  }
  wireControls();
  document.body.classList.remove("editor-pending");
  applyLayout();
  if (decoded === "unsupported") showStageError(t("letterVersion"));
  else if (shareError) showStageError(corruptLinkMsg());
  else if (protectedDraft) showStageError(t("draftPreserved"));
  if (letterDraft) {
    syncLetterDraft();
    if ($("panelScroll").hidden) document.querySelector<HTMLButtonElement>('[data-pane="write"]')!.click();
    $("text").focus({ preventScroll: true });
  } else if (isLetterDraftHash(location.hash)) showStageError(t("draftExpired"));
  await applyConfig("play");
}

void init().catch(error => {
  console.error(error);
  document.body.classList.remove("editor-pending");
  endLoadingVisual();
  showStageError(t("recipientRenderFailed"));
});

// PWA (M6): register the service worker in production builds only — the
// dev server must never be shadowed by a stale shell. Registration is
// best-effort; the app is fully functional without it.
if ((import.meta as any).env?.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  });
}
