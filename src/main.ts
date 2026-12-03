// Editor entry (M4, spec §10/§13). Thin DOM wiring over the pure state
// layer in ./editorState: controls -> EditorState -> configFromState ->
// Player/engine, and back via stateFromConfig for the initial config
// (share link > local draft > defaults). Structural edits rebuild the show
// (debounced); speed / quality / aspect apply instantly where the engine
// allows. Every applied state is autosaved as a local draft and mirrored
// into the URL hash (#c=..., M0 codec) so a refresh or a copied link
// restores exactly what is on stage. Full share page is M5.

import { Player } from "./app/player";
import {
  ASPECT_PRESETS,
  DRAFT_KEY,
  LEGACY_DRAFT_KEY,
  aspectValue,
  configFromState,
  defaultEditorState,
  initialQualityLevel,
  parseDraft,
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
import { ShowRecorder, fileExtensionForMime } from "./app/recorder";
import { setWebmDuration } from "./app/webmDuration";
import {
  createDefaultShowConfig,
  type PlaybackMode,
  type ShowConfig,
  type ThemeId,
} from "./engine/config/showConfig";
import { THEMES, getTheme } from "./engine/themes/themes";
import { ANIMATION_PRESETS, getPreset } from "./engine/animation/presets";
import { ENTER_IDS, EXIT_IDS, HOLD_IDS } from "./engine/animation/effects";
import { encodeShowConfig, decodeShowConfig } from "./sharing/codec/codec";
import { buildShareLinks, parseShareRoute, type ShareLinks } from "./sharing/share";
import { bundledGlyphReady } from "./engine/glyph/bundledFont";
import { bootPlayView } from "./app/playView";
import { CanvasGlyphSource } from "./engine/glyph/glyph";
import { encodeQr, drawQr } from "./sharing/qr/qr";
import { POSTER_SIZES, drawPoster, posterHeadline, type PosterSizeId } from "./sharing/poster";

const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => $(id) as HTMLInputElement;
const select = (id: string) => $(id) as HTMLSelectElement;
const canvas = $("stage") as HTMLCanvasElement;
const stageWrap = $("stageWrap");
const panel = $("panel");

const EFFECT_LABELS: Record<string, string> = {
  "fade-in": "淡入", "city-awakens": "城市苏醒", "radar-scan": "雷达扫描",
  "random-converge": "随机汇聚", "city-relay": "城市接力", current: "电流涌动",
  domino: "多米诺", ripple: "涟漪扩散", starfall: "星辰坠落", sunrise: "日出升起",
  static: "静止", breathe: "呼吸", "gradient-flow": "渐变流动", "color-cycle": "色彩循环",
  "stroke-flow": "笔画流动", "building-wave": "楼宇波浪", heartbeat: "心跳", twinkle: "闪烁",
  fade: "淡出", "random-dissolve": "随机消散", "reverse-scan": "反向扫描",
  "gravity-fall": "重力坠落", "ripple-contract": "涟漪收缩",
  "particle-disintegrate": "粒子分解", "layer-off": "分层熄灭", morph: "形变过渡",
};
const LAYOUT_LABELS: Record<string, string> = {
  "single-tower": "单栋", "twin-towers": "双子塔", "continuous-group": "连续楼群", skyline: "天际线",
};
const PHASE_LABELS: Record<string, string> = { enter: "入场", hold: "停留", exit: "退场" };

let state: EditorState = defaultEditorState();
let cfg: ShowConfig = createDefaultShowConfig();
let loaded = false;
let hasLoadedOnce = false;
let loadRevision = 0;
let scrubbing = false;

// ---------------------------------------------------------------------------
// Player + status line
// ---------------------------------------------------------------------------

const player = new Player(canvas, {
  onStatus: (s) => {
    $("btnPlayPause").textContent = player.isPlayingIntent ? "⏸ 暂停" : "▶ 播放";
    $("clock").textContent = `${(s.timeMs / 1000).toFixed(1)}s / ${(s.durationMs / 1000).toFixed(1)}s`;
    $("unitLine").textContent = s.unit
      ? `正在点亮：${s.unit}${s.phase ? ` · ${PHASE_LABELS[s.phase] ?? s.phase}` : ""}`
      : "";
    $("metaLine").textContent =
      `画质 ${["高", "中", "低"][s.quality]} · 布局 ${LAYOUT_LABELS[s.layout] ?? s.layout} · 字体 ${s.font}`;
    $("noteLine").textContent = s.note;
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
    o.textContent = labels?.get(v) ?? EFFECT_LABELS[v] ?? v;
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
    b.style.background = `linear-gradient(180deg, ${t.sky.top} 0%, ${t.sky.horizon} 72%, ${t.water.bottom} 100%)`;
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = t.textColor;
    dot.style.color = t.textColor;
    const name = document.createElement("span");
    name.textContent = t.nameZh;
    b.append(dot, name);
    b.onclick = () => {
      // A theme carries a default animation preset (§9): adopt it and its
      // effect triple, like the M3 harness did.
      state = { ...state, theme: t.id };
      const preset = getPreset(t.preset);
      state = { ...state, preset: preset.id, enter: preset.enter, hold: preset.hold, exit: preset.exit };
      syncDomFromState();
      scheduleApply(60);
    };
    grid.appendChild(b);
  }
}

function buildAspectSeg(): void {
  const seg = $("aspectSeg");
  seg.innerHTML = "";
  for (const a of ASPECT_PRESETS) {
    const b = document.createElement("button");
    b.dataset.aspect = a.id;
    b.textContent = a.label;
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
  const activeTheme = document.querySelector<HTMLElement>("#themeGrid .theme-card.active")?.dataset.theme;
  const activeAspect = document.querySelector<HTMLElement>("#aspectSeg button.active")?.dataset.aspect;
  state = {
    ...state,
    text: ($("text") as HTMLTextAreaElement).value,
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
}

function fmtMs(ms: number): string {
  return `${(ms / 1000).toFixed(1)} 秒`;
}

function updateRangeLabels(): void {
  $("enterMsVal").textContent = fmtMs(Number(input("enterMs").value) || 0);
  $("holdMsVal").textContent = fmtMs(Number(input("holdMs").value) || 0);
  $("exitMsVal").textContent = fmtMs(Number(input("exitMs").value) || 0);
  $("buildingCountVal").textContent = `${input("buildingCount").value} 栋`;
  $("weatherIntensityVal").textContent = `${Math.round((Number(input("weatherIntensity").value) || 0) * 100)}%`;
}

function updateCharCount(): void {
  const st = textStats(state.text);
  $("charCount").textContent = `${st.graphemes} 字 · ${st.codeUnits}/500`;
}

function syncDomFromState(): void {
  ($("text") as HTMLTextAreaElement).value = state.text;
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
  input("seed").value = String(state.seed);
  syncRange("buildingCount", state.buildingCount);
  select("weatherKind").value = state.weatherKind;
  syncRange("weatherIntensity", state.weatherIntensity);
  select("camera").value = state.cameraMode;
  select("quality").value = state.quality;
  const theme = getTheme(state.theme);
  input("textColor").value = state.textColor ?? theme.textColor;
  $("textColorNow").textContent = state.textColor
    ? `自定义颜色 ${state.textColor}`
    : `跟随主题 · ${theme.nameZh}`;
  updateRangeLabels();
  updateCharCount();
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

async function applyConfig(intent?: "play" | "replay", base: ShowConfig = cfg): Promise<void> {
  const r = configFromState(state, base);
  if (!r.ok) {
    // Text problems are reported inline next to the textarea; the running
    // show is left untouched either way.
    const textProblem = state.text.trim().length === 0 || state.text.length > 500 || /<script|javascript:/i.test(state.text);
    if (textProblem) showTextError(r.errors[0]!);
    else showStatus(r.errors[0]!);
    return;
  }
  clearTextError();
  showStatus("");
  const next = r.config;
  // Speed is a live clock setting, not a structural scene change. Compare
  // with the requested speed so a speed-only reset does not rebuild the city.
  const comparable = { ...cfg, playback: { ...cfg.playback, speed: next.playback.speed } };
  if (loaded && JSON.stringify(next) === JSON.stringify(comparable)) {
    const speed = next.playback.speed ?? 1;
    if (player.engine.playbackSpeed !== speed) player.setSpeed(speed);
    cfg = next;
    if (intent === "replay") player.replay();
    else if (intent === "play") player.play();
    persistSoon();
    return;
  }
  const revision = ++loadRevision;
  loaded = false;
  beginLoadingVisual(revision);
  try {
    const pending = player.load(next);
    // Queue intent before awaiting: a later pause or reload wins (M2 flow).
    if (intent) player.play();
    await pending;
    if (revision === loadRevision) {
      cfg = next;
      loaded = true;
      canvas.setAttribute("aria-label", `灯光秀：${next.scenes.map((s) => s.text).join("")}`);
      hasLoadedOnce = true;
      endLoadingVisual();
      // #stageError only carries the startup corrupt-link warning; it stays
      // until the user dismisses it (load failures use the status line).
      persistSoon();
    }
  } catch (e) {
    if (revision === loadRevision) {
      endLoadingVisual();
      showStatus("无法播放：" + (e as Error).message);
    }
  }
}

let applyTimer: number | undefined;
function scheduleApply(delayMs: number): void {
  window.clearTimeout(applyTimer);
  applyTimer = window.setTimeout(() => void applyConfig(), delayMs);
}

let persistTimer: number | undefined;
let urlSeq = 0;
// The fragment the editor last wrote or processed. If the address bar
// differs, a navigation (a pasted link) happened that the hashchange
// handler has not processed yet, and no stale state may overwrite it.
let knownHash = location.hash;
function persistSoon(): void {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(DRAFT_KEY, serializeDraft(state));
    } catch {
      /* storage unavailable (private mode etc.) — drafts are best-effort */
    }
    void syncUrl();
  }, 350);
}

async function syncUrl(): Promise<void> {
  const seq = ++urlSeq;
  const r = configFromState(state, cfg);
  if (!r.ok) return;
  try {
    const enc = await encodeShowConfig(r.config);
    if (seq !== urlSeq) return; // a newer edit superseded this encode
    if (location.hash !== knownHash) return; // an unprocessed navigation wins
    if (decodingNav) return; // a pasted link is still decoding; it wins too
    const url = `#c=${encodeURIComponent(enc)}`;
    if (location.hash !== url) history.replaceState(null, "", url);
    knownHash = location.hash;
  } catch {
    /* encoding is best-effort; the show itself is unaffected */
  }
}

// ---------------------------------------------------------------------------
// Layout: stage box from the aspect preset, letterboxed by CSS grid
// ---------------------------------------------------------------------------

function applyLayout(): void {
  // Content box: on phones the wrap is padded so the stage clears the sheet.
  const cs = getComputedStyle(stageWrap);
  const availW = stageWrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const availH = stageWrap.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const box = stageBox(availW, availH, state.aspectRatio);
  canvas.style.width = `${box.width}px`;
  canvas.style.height = `${box.height}px`;
  player.aspectRatio = aspectValue(state.aspectRatio);
  player.fit();
}

// ---------------------------------------------------------------------------
// Transport, fullscreen, immersive
// ---------------------------------------------------------------------------

function togglePlay(): void {
  if (player.isPlayingIntent) {
    player.pause();
    $("btnPlayPause").textContent = "▶ 播放";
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

function isCurrentShare(revision: number): boolean {
  return revision === shareRevision && !$("shareSheet").hidden;
}

function setShareActionsReady(ready: boolean): void {
  for (const id of ["shareVariantPlay", "shareVariantEdit", "shareLinkText", "shareCopy", "shareNative", "posterSize", "sharePoster", "exportScale", "exportFormat", "shareFrame"]) {
    ($(id) as HTMLButtonElement | HTMLInputElement | HTMLSelectElement).disabled = !ready;
  }
  setRecordUi();
}

function clearShareData(): void {
  shareLinks = null;
  setShareActionsReady(false);
  setShareVariant("play");
  $("shareSnapshotNote").hidden = true;
  $("qrBlock").hidden = true;
  $("qrUnavailable").hidden = true;
  $("shareNative").hidden = true;
  const qr = $("shareQr") as HTMLCanvasElement;
  qr.width = qr.width;
  $("shareStatus").textContent = "";
}
let shareVariant: "play" | "edit" = "play";

function currentShareUrl(): string {
  if (!shareLinks) return "";
  return shareVariant === "play" ? shareLinks.playUrl : shareLinks.editorUrl;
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

function setShareVariant(v: "play" | "edit"): void {
  resetShareCopyFeedback();
  shareVariant = v;
  $("shareVariantPlay").classList.toggle("active", v === "play");
  $("shareVariantEdit").classList.toggle("active", v === "edit");
  $("shareVariantPlay").setAttribute("aria-pressed", String(v === "play"));
  $("shareVariantEdit").setAttribute("aria-pressed", String(v === "edit"));
  input("shareLinkText").value = currentShareUrl();
}

async function openShareSheet(): Promise<void> {
  if (!$("shareSheet").hidden) return;
  const r = configFromState(state, cfg);
  if (!r.ok) {
    showStatus(r.errors[0]!);
    return;
  }
  const revision = ++shareRevision;
  clearShareData();
  shareReturnFocus = document.activeElement instanceof HTMLElement && $("app").contains(document.activeElement)
    ? document.activeElement : $("btnShare");
  $("shareStatus").textContent = "正在生成链接…";
  $("shareSheet").hidden = false;
  $("app").inert = true;
  $("shareClose").focus();
  // Flush debounced edits so the poster frame and the link describe the same show.
  window.clearTimeout(applyTimer);
  try {
    if (!loaded || JSON.stringify(r.config) !== JSON.stringify(cfg)) await applyConfig();
    if (!isCurrentShare(revision)) return;
    if (!loaded || JSON.stringify(r.config) !== JSON.stringify(cfg)) throw new Error("当前演出尚未加载");
    // Glyphs drawn with the loaded bundled font look the same on every
    // device, so only the others travel as snapshots in the link.
    const links = await buildShareLinks(r.config, location.origin, location.pathname, new CanvasGlyphSource({}), (g) => !bundledGlyphReady(g));
    if (!isCurrentShare(revision)) return;
    shareLinks = links;
  } catch (e) {
    if (!isCurrentShare(revision)) return;
    closeShareSheet();
    showStatus("无法生成分享链接：" + (e as Error).message);
    return;
  }
  $("shareStatus").textContent = "";
  $("shareSnapshotNote").hidden = !shareLinks.snapshotOmitted;
  input("shareUrlFallback").hidden = true;
  setShareVariant("play");
  // QR for the play link (the recipient experience).
  const qrCanvas = $("shareQr") as unknown as HTMLCanvasElement;
  try {
    const qr = encodeQr(shareLinks.playUrl);
    const scale = Math.max(1, Math.floor(184 / (qr.size + 8)));
    const dim = (qr.size + 8) * scale;
    qrCanvas.width = dim;
    qrCanvas.height = dim;
    const ctx = qrCanvas.getContext("2d")!;
    drawQr(ctx, qr, 0, 0, scale);
    $("qrBlock").hidden = false;
    $("qrUnavailable").hidden = true;
  } catch {
    $("qrBlock").hidden = true;
    $("qrUnavailable").hidden = false;
  }
  $("shareNative").hidden = typeof navigator.share !== "function";
  setShareActionsReady(true);
  // Recording (§14): honestly unavailable where the platform lacks
  // MediaRecorder/captureStream (older Safari) — note instead of a
  // dead button; image/poster export remains available there.
  $("recordNote").hidden = recordSupported;
}

function closeShareSheet(): void {
  ++shareRevision;
  if (recorder) {
    recorder.cancel();
    stopRecordTimer();
    recorder = null;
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
    $("shareStatus").textContent = "已复制";
  } catch {
    if (!isCurrentCopy()) return;
    $("shareStatus").textContent = "无法自动复制，请手动复制下方链接。";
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
      title: "天际来信 · SkyLetter",
      text: "有些话，值得点亮一座城",
      url: currentShareUrl(),
    });
  } catch {
    /* user dismissed the share dialog — nothing to report */
  }
}

async function savePoster(): Promise<void> {
  const revision = shareRevision;
  if (!shareLinks || !isCurrentShare(revision)) return;
  const shareConfig = shareLinks.config;
  const sizeId = select("posterSize").value as PosterSizeId;
  const size = POSTER_SIZES[sizeId] ?? POSTER_SIZES["4:5"];
  const poster = document.createElement("canvas");
  poster.width = size.width;
  poster.height = size.height;
  const ctx = poster.getContext("2d")!;
  const theme = getTheme(shareConfig.theme);
  let qr = null;
  try {
    qr = encodeQr(shareLinks.playUrl);
  } catch {
    /* oversized link: the poster simply carries no QR */
  }
  drawPoster(ctx, {
    frame: canvas as unknown as import("./engine/renderer/canvasFactory").CanvasLike,
    width: size.width,
    height: size.height,
    text: posterHeadline(shareConfig.scenes.map((s) => s.text).join("")),
    bgTop: theme.sky.top,
    bgBottom: theme.sky.bottom,
    accent: theme.textColor,
    qr,
  });
  poster.toBlob((blob) => {
    if (!isCurrentShare(revision)) return;
    if (!blob) {
      $("shareStatus").textContent = "海报生成失败，请重试";
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `skyletter-poster-${sizeId.replace(":", "x")}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $("shareStatus").textContent = "海报已保存";
  }, "image/png");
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
  $("shareStatus").textContent = "正在导出当前帧…";
  try {
    const off = await renderFrameExportCanvas(
      shareConfig,
      player.engine.elapsedMs,
      canvas.width,
      canvas.height,
      scale === 2 ? 2 : 1,
      { quality: player.engine.quality.level, reducedMotion: player.engine.reducedMotion },
    );
    const blob = await canvasToBlob(off as unknown as HTMLCanvasElement, format);
    if (!isCurrentShare(revision)) return;
    downloadBlob(blob, exportFileName(state.text, shareConfig.theme, format));
    $("shareStatus").textContent = "当前帧已保存";
  } catch {
    if (!isCurrentShare(revision)) return;
    $("shareStatus").textContent = "导出失败，请重试";
  }
}

const recordSupported =
  typeof (globalThis as any).MediaRecorder !== "undefined" &&
  typeof (canvas as any).captureStream === "function";
let recorder: ShowRecorder | null = null;
let recordTimer: number | undefined;

function setRecordUi(): void {
  const active = recorder !== null; // includes replay preparation and finalization
  ($("shareRecord") as HTMLButtonElement).disabled = !recordSupported || active || !shareLinks;
  $("recordCancel").hidden = !active;
  if (!active) $("recordProgress").textContent = "";
}

function stopRecordTimer(): void {
  window.clearInterval(recordTimer);
  recordTimer = undefined;
}

function isCurrentRecording(session: ShowRecorder, revision: number): boolean {
  return recorder === session && isCurrentShare(revision);
}

function finishRecordingUi(session: ShowRecorder, revision: number, msg: string): void {
  if (!isCurrentRecording(session, revision)) return;
  stopRecordTimer();
  recorder = null;
  setRecordUi();
  $("shareStatus").textContent = msg;
}

async function startRecording(): Promise<void> {
  if (!recordSupported || !shareLinks || recorder || !isCurrentShare(shareRevision)) return;
  const revision = shareRevision;
  const shareConfig = shareLinks.config;
  const text = state.text;
  let startedAt = 0;
  let recordedMs = 0; // frozen when stop is requested, before any Blob I/O
  const session = new ShowRecorder({
    getStream: () => (canvas as any).captureStream(30),
    createRecorder: (stream, mimeType) =>
      new (globalThis as any).MediaRecorder(stream, mimeType ? { mimeType } : undefined),
    isTypeSupported: (m) => (globalThis as any).MediaRecorder.isTypeSupported(m),
    onFinalize: (blob, mimeType) => void (async () => {
      if (!isCurrentRecording(session, revision)) return;
      const ext = fileExtensionForMime(mimeType);
      const name = exportFileName(text, shareConfig.theme, "png").replace(/\.png$/, `.${ext}`);
      try {
        let file = blob;
        if (ext === "webm" && recordedMs > 0) {
          // Live WebM carries no duration; stamp the recorded length in.
          const fixed = setWebmDuration(new Uint8Array(await blob.arrayBuffer()), recordedMs);
          file = new Blob([fixed as Uint8Array<ArrayBuffer>], { type: blob.type || mimeType });
        }
        if (!isCurrentRecording(session, revision)) return;
        downloadBlob(file, name);
        finishRecordingUi(session, revision, "录像已保存");
      } catch {
        finishRecordingUi(session, revision, "录像保存失败，请重试");
      }
    })(),
    onError: () => finishRecordingUi(session, revision, "录制失败，请重试"),
  });
  recorder = session;
  setRecordUi();
  $("recordProgress").textContent = "正在准备录制…";
  // Restart the show from zero, then record it live (§14 flow).
  await applyConfig("replay");
  if (!isCurrentRecording(session, revision)) return;
  if (!loaded || !session.start()) {
    finishRecordingUi(session, revision, "录制启动失败");
    return;
  }
  startedAt = performance.now();
  if (!isCurrentRecording(session, revision)) return;
  $("shareStatus").textContent = "";
  const duration = player.engine.durationMs;
  recordTimer = window.setInterval(() => {
    if (!isCurrentRecording(session, revision)) return;
    const elapsed = player.engine.elapsedMs;
    $("recordProgress").textContent =
      `录制中 ${(elapsed / 1000).toFixed(1)}s / ${(duration / 1000).toFixed(1)}s`;
    if (duration > 0 && elapsed >= duration) {
      stopRecordTimer();
      $("recordProgress").textContent = "正在生成录像…";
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
  finishRecordingUi(session, revision, "已取消录制");
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function wireControls(): void {
  const structural = () => {
    readDomIntoState();
    scheduleApply(180);
  };
  for (const id of ["pbMode", "enterFx", "holdFx", "exitFx", "layout", "scrollDir", "weatherKind", "camera"]) {
    select(id).addEventListener("change", structural);
  }
  for (const id of ["enterMs", "holdMs", "exitMs", "buildingCount", "weatherIntensity"]) {
    input(id).addEventListener("input", () => {
      readDomIntoState();
      scheduleApply(220);
    });
  }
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
    $("textColorNow").textContent = `自定义颜色 ${state.textColor}`;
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
  $("sheetHandle").addEventListener("click", () => {
    const open = panel.classList.toggle("sheet-open");
    $("sheetHandle").setAttribute("aria-expanded", String(open));
  });

  const seek = input("seek");
  seek.addEventListener("pointerdown", () => { scrubbing = true; });
  seek.addEventListener("pointerup", () => { scrubbing = false; });
  seek.addEventListener("pointercancel", () => { scrubbing = false; });
  seek.addEventListener("input", () => {
    const dur = player.engine.durationMs;
    if (dur > 0) player.seek((Number(seek.value) / 1000) * dur);
  });

  $("btnShare").addEventListener("click", () => void openShareSheet());
  $("shareClose").addEventListener("click", closeShareSheet);
  $("shareSheet").addEventListener("click", (e) => {
    if (e.target === $("shareSheet")) closeShareSheet();
  });
  $("shareVariantPlay").addEventListener("click", () => setShareVariant("play"));
  $("shareVariantEdit").addEventListener("click", () => setShareVariant("edit"));
  $("shareCopy").addEventListener("click", () => void copyShareLink());
  $("shareNative").addEventListener("click", () => void nativeShare());
  $("sharePoster").addEventListener("click", () => void savePoster());
  $("shareFrame").addEventListener("click", () => void saveFrameImage());
  $("shareRecord").addEventListener("click", () => void startRecording());
  $("recordCancel").addEventListener("click", cancelRecording);

  $("btnReset").addEventListener("click", () => {
    window.clearTimeout(applyTimer);
    window.clearTimeout(persistTimer);
    ++urlSeq;
    input("shareUrlFallback").hidden = true;
    try {
      localStorage.removeItem(DRAFT_KEY);
      localStorage.removeItem(LEGACY_DRAFT_KEY);
    } catch { /* ignore */ }
    state = defaultEditorState();
    syncDomFromState();
    player.setQualityOverride(null);
    applyLayout();
    history.replaceState(null, "", location.pathname);
    knownHash = location.hash;
    void applyConfig("play", createDefaultShowConfig());
  });

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return; // a focused control already handled it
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
        if (first && last && (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
      return; // no editor transport/layout shortcuts while modal
    }
    const t = e.target as HTMLElement;
    if (e.isComposing || t.closest("input, textarea, select, [contenteditable]")) return;
    switch (e.code) {
      case "Space":
        if (t.closest("button")) return; // let the focused button handle it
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
      default:
        return;
    }
    armIdle();
  });
  document.addEventListener("pointermove", armIdle);
  document.addEventListener("fullscreenchange", () => {
    applyLayout();
    armIdle();
  });

  let rafPending = false;
  const ro = new ResizeObserver(() => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      applyLayout();
    });
  });
  ro.observe(stageWrap);
}

// ---------------------------------------------------------------------------
// Init: share link (#c=, legacy #s=) > local draft > defaults
// ---------------------------------------------------------------------------

async function decodeSharedHash(encoded: string): Promise<ShowConfig | null> {
  try {
    return await decodeShowConfig(decodeURIComponent(encoded));
  } catch (e) {
    console.warn("SkyLetter: share link could not be decoded:", e);
    return null;
  }
}

let hashNavSeq = 0;
/** hashNavSeq of a link still being decoded (0: none). */
let decodingNav = 0;
const CORRUPT_LINK_MSG = "分享链接已损坏或不完整，已载入本地草稿或默认配置。点此关闭。";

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
  // Every navigation, whatever it points at, supersedes a link still decoding.
  const nav = ++hashNavSeq;
  knownHash = destination;
  decodingNav = 0;
  const route = parseShareRoute(destination);
  if (route.play) {
    location.reload(); // the recipient view is a separate boot path
    return;
  }
  if (!route.encoded) return; // bare URL / unrelated fragment: keep the show
  // Until the link is decoded, nothing may mirror the old show into the URL
  // (syncUrl checks this); the old show itself keeps running meanwhile.
  decodingNav = nav;
  const next = await decodeSharedHash(route.encoded);
  // Superseded by a later navigation, or the URL no longer names this link.
  if (nav !== hashNavSeq || location.hash !== destination) return;
  decodingNav = 0;
  if (!next) {
    showStageError("分享链接已损坏或不完整，当前演出保持不变。点此关闭。");
    persistSoon(); // the current show stays; mirror it back into the URL
    return;
  }
  // Retire the old show's pending apply/draft/URL writes; applyConfig below
  // also retires any of its loads still in flight.
  window.clearTimeout(applyTimer);
  window.clearTimeout(persistTimer);
  ++urlSeq;
  if (!$("shareSheet").hidden) closeShareSheet();
  hideStageError();
  const quality = state.quality;
  state = { ...stateFromConfig(next), quality };
  syncDomFromState();
  applyLayout();
  await applyConfig("play", next);
}

async function init(): Promise<void> {
  // Recipient play links (#p=..., or legacy #c=...&play=1) boot the minimal play view and
  // never touch the editor (M5, §11).
  const bootRoute = parseShareRoute(location.hash);
  if (bootRoute.play) {
    window.addEventListener("hashchange", () => location.reload());
    await bootPlayView(bootRoute.encoded);
    return;
  }
  fillOptions(select("preset"), ANIMATION_PRESETS.map((p) => p.id),
    new Map(ANIMATION_PRESETS.map((p) => [p.id, p.nameZh])));
  fillOptions(select("enterFx"), ENTER_IDS);
  fillOptions(select("holdFx"), HOLD_IDS);
  fillOptions(select("exitFx"), EXIT_IDS);
  buildThemeCards();
  buildAspectSeg();

  let draft: EditorState | null = null;
  try {
    draft = parseDraft(localStorage.getItem(DRAFT_KEY));
    // One-time move of a draft saved before the WindowVerse → SkyLetter rename.
    const legacy = localStorage.getItem(LEGACY_DRAFT_KEY);
    if (legacy !== null) {
      if (!draft) {
        draft = parseDraft(legacy);
        if (draft) localStorage.setItem(DRAFT_KEY, legacy);
      }
      localStorage.removeItem(LEGACY_DRAFT_KEY);
    }
  } catch { /* storage unavailable */ }

  const route = parseShareRoute(location.hash);
  const shared = route.encoded ? await decodeSharedHash(route.encoded) : null;
  const shareError = !!route.encoded && !shared;
  if (shared) {
    cfg = shared;
    state = stateFromConfig(cfg);
    // Shared show content wins; rendering quality is a local preference.
    if (draft) state.quality = draft.quality;
  } else if (draft) {
    state = draft;
  }

  syncDomFromState();
  const mq = window.matchMedia("(max-width: 760px)");
  const applyDetailsMode = () => {
    document.querySelectorAll<HTMLDetailsElement>("details.group").forEach((d, i) => {
      d.open = !mq.matches || i === 0;
    });
  };
  mq.addEventListener("change", applyDetailsMode);
  applyDetailsMode();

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
  wireControls();
  window.addEventListener("hashchange", (e) => void onEditorHashChange(e));
  applyLayout();
  if (shareError) showStageError(CORRUPT_LINK_MSG);
  await applyConfig("play");
}

void init();

// PWA (M6): register the service worker in production builds only — the
// dev server must never be shadowed by a stale shell. Registration is
// best-effort; the app is fully functional without it.
if ((import.meta as any).env?.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  });
}
