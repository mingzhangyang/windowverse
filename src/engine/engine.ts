import { windowScale } from "./city/windowGrid";
import { canPulseHush, hushedAmbientScale, hushScaleAt, meanLit } from "./animation/hush";
import { ART_DIRECTION } from "./themes/artDirection";
import { easeInOut } from "./renderer/camera";
import { presentationFor, openingFor, FULL, presentationAt, presentationDuration, presentationSeek, type PresentationMoment } from "./animation/presentation";
import {
  validateShowConfig,
  aspectRatioValue,
  LIMITS,
  type ShowConfig,
} from "./config/showConfig";
import { limitCityCamera } from "./city/cityBlueprint";
import { BLUEPRINT_THEMES, isBlueprintLayout, type City, type LayoutMode } from "./city/city";
import {
  CanvasGlyphSource,
  EmbeddedGlyphSource,
  GlyphSnapshotCache,
  detectFont,
  segmentGraphemes,
  snapshotToMatrix,
  DEFAULT_FONT_ID,
  PATTERNS,
  trimGlyphColumns,
  type FontStatus,
  type GlyphSnapshot,
} from "./glyph/glyph";
import { bundledGlyphReady } from "./glyph/bundledFont";
import { facadeWordCandidates, latinScrollPlan } from "./glyph/latinWords";
import { alignedRowStarts } from "./mapping/rows";
import { FacadeMapper, mapWord, type MapResult } from "./mapping/mapper";
import { fireworkAt, planFirework, type FireworkPlan } from "./renderer/fireworks";
import {
  buildGappedStrip,
  buildStrip,
  facadeColumns,
  scrollOffsetAt,
  scrollPlacements,
  widestDisplayBuilding,
  type GlyphStrip,
  type ScrollDirection,
} from "./mapping/scroll";
import {
  buildSchedule,
  hasCityResponse,
  cityForShow,
  selectGlyphSnapshots,
  latinWordTiming,
  resolveTriple,
  scheduleAt,
  scrollDurationMs,
  scrollColsPerSec,
  scrollExitMs,
  segmentSceneUnits,
  segmentTiming,
  type Schedule,
  type ScheduleAt,
} from "./animation/schedule";
import { computeAnimatedFrame } from "./animation/animator";
import { MAX_PLAYBACK_SPEED, safeHoldEffect, sanitizeForReducedMotion, type AnimationTriple } from "./animation/effects";
import { getPreset } from "./animation/presets";
import {
  AFTER_HOURS_MEAN,
  CanvasRenderer,
  QualityScaler,
  type FrameResult,
  type CityLightEngine,
} from "./renderer/renderer";
import { createCanvas, type CanvasLike } from "./renderer/canvasFactory";
import { getTheme, type Theme } from "./themes/themes";
import { letterCameraAt, openingZoom, cameraAt, isCameraMode, IDENTITY_CAMERA, type Bounds, type CameraTransform } from "./renderer/camera";
import { sceneProjection } from "./renderer/composition";
import { resolveWeather, type WeatherKind } from "./renderer/weather";
import { prepareGl, type RendererBackend } from "./renderer/gl/glSupport";
import { loadPaintingKit } from "./renderer/painting/support";
import type { Painting } from "./renderer/painting/kit";
import { disableWorld, loadWorldStage, wantsWorld, worldEligible } from "./renderer/world/support";
import type { WorldStage } from "./renderer/world/stage";

/** U19c: longest the engine waits for the GPU renderer before a show starts. */
export const GL_PREPARE_WAIT_MS = 2500;
/** U26f: the same for the world city: its chunk, shaders and show. */
export const WORLD_PREPARE_WAIT_MS = 5000;
/** How long a painted show waits for its first picture. */
const PAINTING_WAIT_MS = 8000;
const HANDOVER_MS = 600;
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | false> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(false); });
  });
}

/** U8: mean brightness of a unit's lit text windows (cached per unit). */
const textMeanCache = new WeakMap<object, number>();
function unitTextMean(unit: PlaybackUnit): number {
  let v = textMeanCache.get(unit);
  if (v === undefined) {
    v = unit.kind === "firework" ? 1
      : unit.kind === "scroll" && unit.strip ? meanLit(unit.strip.data.flat(), 1)
      : meanLit(unit.map.placements.map((p) => p.brightness), 1);
    textMeanCache.set(unit, v);
  }
  return v;
}

type PageEntrance = (city: City, map: MapResult, progress: number) => MapResult;

export interface PlaybackUnit {
  text: string;
  sceneIndex: number;
  /** "firework" (U7): a Latin word written in the sky, no facade windows */
  kind: "unit" | "scroll" | "firework";
  /** U7: "word" when this unit is a Latin word lit whole on the facade */
  latin?: "word";
  /** firework-only: the sky layout of the word */
  firework?: FireworkPlan;
  /** static facade mapping (kind "unit"); empty for scroll units */
  map: MapResult;
  fallback: string;
  triple: AnimationTriple;
  /** scroll-only: the virtual glyph strip + direction */
  strip?: GlyphStrip;
  scrollDirection?: ScrollDirection;
  scrollFacadeLen?: number;
}

export function messageClearance(city: City, units: readonly PlaybackUnit[]) {
  // Reserve the union of every scene before the renderer sculpts the roof.
  // A vertical scroll visits even the first floor under the crown.
  const display = city.buildings.filter(b => b.isDisplay);
  const clear = new Map(display.map(b => [b.id, b.windowRows]));
  for (const unit of units) {
    // The particle exit can move text up by half of its four-cell scatter
    // radius, scaled to the pane density. Reserve it even in reduced motion:
    // motion can be enabled later without rebuilding the skyline. Scroll
    // segments have no exit phase; their aligned strip reservation is enough.
    const drift = unit.kind === "unit" && unit.triple.exit === "particle-disintegrate"
      ? Math.ceil(2 / (city.windowScale ?? 1)) : 0;
    for (const p of unit.map.placements) {
      clear.set(p.buildingId, Math.min(clear.get(p.buildingId)!, Math.max(0, p.row - drift)));
    }
    if (unit.strip?.horizontal) {
      for (const [id, row] of alignedRowStarts(display, unit.strip.rows)) clear.set(id, Math.min(clear.get(id)!, row));
    } else if (unit.strip) {
      const wide = widestDisplayBuilding(city);
      if (wide) clear.set(wide.id, 0);
    }
  }
  return clear;
}

const EMPTY_MAP: MapResult = { placements: [], fallback: "none", reason: "empty", usedCols: 0, usedRows: 0 };

/**
 * CityLightEngine (spec §13/§14): load() builds the city, glyph snapshots,
 * facade mappings, scroll strips and the deterministic schedule exactly
 * once per config; frameAt(t)/renderAt(t) are pure functions of the loaded
 * state + show-time — seeking away and back reproduces identical frames.
 */
export class CityLightEngineImpl implements CityLightEngine {
  config: ShowConfig | null = null;
  city: City | null = null;
  layout: LayoutMode | keyof typeof BLUEPRINT_THEMES = "skyline";
  units: PlaybackUnit[] = [];
  schedule: Schedule | null = null;
  /** U9: called after every rendered frame (the recipient's sky/water bleed) */
  afterRender: (() => void) | null = null;
  /** set when a scene did not fit and was degraded (never silently shrunk) */
  autoFallbackNote = "";
  /** U7: facade words that did not fit and bloom as fireworks instead */
  skyFallbackWords: string[] = [];
  fontStatus: FontStatus = { status: "unavailable", fontId: DEFAULT_FONT_ID, reason: "not loaded yet" };
  readonly glyphCache = new GlyphSnapshotCache();
  /** Every glyph the current show was drawn with, by grapheme, and whether
   *  it came from the loaded bundled font (the same outlines on every
   *  device). Recorded when the glyph was rasterized, not looked up later:
   *  a font slice can finish downloading after the stage already fell back
   *  to a system font for that load. */
  private drawnGlyphs = new Map<string, { snapshot: GlyphSnapshot; portable: boolean }>();
  /** Drawings that replace every other glyph source. Set before `load`. */
  glyphs?: ReadonlyMap<string, GlyphSnapshot>;
  readonly quality = new QualityScaler();
  stats = { cityGenerations: 0, glyphRasterizations: 0, mappings: 0, framesRendered: 0 };
  lastFrame: FrameResult | null = null;
  /** explicit low-motion switch (harness wires prefers-reduced-motion here) */
  lowMotion = false;
  private renderer: CanvasRenderer | null = null;
  private playing = false;
  private startStamp = 0;
  private pausedElapsed = 0;
  private speed = 1;
  private loadRevision = 0;
  private hushPulsesSafe = false;
  private minimumTextMean = 1;
  private clearTopRows?: ReadonlyMap<string, number>;
  private cameraEnvelope: Bounds | null = null;
  /** U26f: the world-space renderer, when it draws this show */
  private world: WorldStage | null = null;
  private worldDrew = false;
  /** loaded, but still waiting for the renderer its first frame belongs to */
  private settling = false;
  /** did the world city draw the last frame of this show? null: none yet */
  private drawnByWorld: boolean | null = null;
  /** the last frame of a renderer that handed a playing show over */
  private leaving: { image: CanvasLike; at: number } | null = null;
  /** A quality tier the user fixed (null: adapt to the device). */
  qualityPin: 0 | 1 | 2 | null = null;
  /** why the world renderer left this show to the production one, if it did */
  worldFallback: string | null = null;

  /** Presentation is opt-in for interactive players; raw content tools keep their original time axis. */
  singlePass = false;

  constructor(canvas?: CanvasLike, readonly presentation = false) {
    if (canvas) this.renderer = new CanvasRenderer(canvas);
  }

  get isPlaying(): boolean {
    return this.playing;
  }
  /** total show duration in show-time ms (one pass, before looping) */
  private get clockMode() { return this.presentation && presentationFor(this.config); }

  get durationMs(): number {
    return presentationDuration(this.schedule?.totalMs ?? 0, this.looping, this.clockMode);
  }
  get looping(): boolean { return !!this.schedule?.loop && !this.singlePass; }
  get openingMs(): number { return this.presentation && this.schedule ? openingFor(this.clockMode) : 0; }
  get cycleIndex(): number { return this.momentAt(this.elapsedMs).cycle; }
  momentAt(timeMs: number): PresentationMoment {
    return presentationAt(timeMs, this.schedule?.totalMs ?? 0, this.looping, this.clockMode, this.reducedMotion);
  }
  /** Return the exact cumulative seek target, before synchronous rendering advances the clock. */
  seekInCycle(position: number): number {
    const target = presentationSeek(position, this.elapsedMs, this.schedule?.totalMs ?? 0, this.looping, this.clockMode);
    this.seek(target);
    return target;
  }
  get playbackSpeed(): number {
    return this.speed;
  }
  setSpeed(speed: number): void {
    // Rebase the running clock so changing speed never jumps the position.
    if (this.playing) {
      this.pausedElapsed = this.elapsedMs;
      this.startStamp = performance.now();
    }
    this.speed = Math.min(MAX_PLAYBACK_SPEED, Math.max(0.25, speed));
  }
  get elapsedMs(): number {
    if (!this.config) return 0;
    const elapsed = this.playing
      ? this.pausedElapsed + (performance.now() - this.startStamp) * this.speed
      : this.pausedElapsed;
    return this.schedule && !this.looping ? Math.min(elapsed, this.durationMs) : elapsed;
  }
  /** Bounded UI position; the frame clock stays cumulative for looping. */
  get positionMs(): number {
    return this.momentAt(this.elapsedMs).positionMs;
  }
  /** effective reduced-motion: config flag or the explicit engine switch */
  get reducedMotion(): boolean {
    return this.lowMotion || (this.config?.playback.lowMotion ?? false);
  }
  /** the resolved visual theme (§9) for the loaded config */
  get theme(): Theme {
    return this.city?.blueprint?.theme ?? getTheme(this.config?.theme);
  }
  /** effective weather (§8.4/§9): explicit config weather wins; only
   *  "auto" defers to the theme default */
  get effectiveWeather(): { kind: WeatherKind; intensity: number } {
    if (!this.config) return { kind: "clear", intensity: 0 };
    return resolveWeather(this.config.weather, this.theme.weather);
  }
  /** effective text color (§9): the theme's text color wins, unless the
   *  user deliberately picked a preset that is neither the theme's own
   *  default nor the factory default (romantic-letter) — that deliberate
   *  choice keeps its M2 colorway */
  get textColor(): string {
    // An explicit editor-chosen color (M4) wins over theme and preset.
    if (this.config?.textColor) return this.config.textColor;
    const preset = this.config?.playback.preset;
    if (preset && preset !== this.theme.preset && preset !== "romantic-letter") {
      return getPreset(preset).colorway;
    }
    return this.theme.textColor;
  }
  private get directedCamera(): boolean {
    return this.presentation && this.config?.city.textFit === "1" &&
      !!this.config.camera.track && this.config.camera.mode === "auto" &&
      (this.city?.blueprint?.composition.camera.maxZoom ?? 1) > 1 && !this.reducedMotion;
  }

  private openingPane?: string | null; // null caches a search with no lit pane
  private openingColor = "";

  /** Score in the authored lens, before pixel snapping or export scaling. */
  private focusPane(): string | undefined {
    if (!this.city || !this.config) return;
    const aspect = aspectRatioValue(this.config.aspectRatio);
    const lens = sceneProjection(this.city, aspect, 1, this.theme.water.band);
    const { lit } = this.rawFrameAt(0).frame;
    let best = -Infinity;
    let pane: string | undefined;
    for (const b of this.city.buildings) for (const w of b.windows) {
      const key = `${b.id}:${w.row}:${w.col}`;
      const light = lit.get(key);
      if (!light) continue;
      const x = (lens.offsetX + (b.x + w.x + w.width / 2) * lens.scaleX) / aspect;
      const y = lens.horizon - (b.height - w.y - w.height / 2) * lens.scaleY;
      const score = light.brightness - Math.hypot(x - .5, y - .5);
      if (score > best) { best = score; pane = key; this.openingColor = light.color; }
    }
    return pane;
  }

  /** camera transform at a show time (§8.6): config mode wins; "auto" or
   *  an unknown value defers to the theme's camera default */
  cameraAtTime(timeMs: number): CameraTransform {
    if (this.reducedMotion) return { ...IDENTITY_CAMERA };
    const theme = this.theme;
    const mode = this.config && isCameraMode(this.config.camera.mode)
      ? this.config.camera.mode
      : theme.camera.mode;
    const total = this.schedule?.totalMs ?? 0;
    const progress = total > 0 ? Math.min(1, Math.max(0, this.momentAt(timeMs).contentMs / total)) : 0;
    if (this.directedCamera && this.city?.blueprint && total > 0) {
      const p = (this.momentAt(timeMs).positionMs - this.openingMs) / total;
      return letterCameraAt(p, this.city.blueprint.composition.camera, this.looping);
    }
    const requested = cameraAt(mode, progress, theme.camera.amount);
    return this.city?.blueprint ? limitCityCamera(this.city.blueprint.composition, requested) : requested;
  }

  /** The glyph the loaded show drew for `grapheme` (undefined if it drew
   *  none), and whether every device would draw the same one from the
   *  bundled font. Share links reuse these so recipients see the stage. */
  drawnGlyph(grapheme: string): { snapshot: GlyphSnapshot; portable: boolean } | undefined {
    return this.drawnGlyphs.get(grapheme);
  }

  async load(config: unknown, scrollClock?: Schedule): Promise<void> {
    const v = validateShowConfig(config);
    if (!v.ok) throw new Error(`invalid ShowConfig: ${v.errors.join("; ")}`);
    const cfg = v.config;
    const revision = ++this.loadRevision;
    // U19c: bring the GPU renderer up while the font loads, so the first
    // frame is drawn by the renderer the show keeps. Wait a bounded time: a
    // slow shader compile must not hold the show back (Canvas 2D draws until
    // the GPU is ready, then the GPU takes over).
    const production = () => withTimeout(prepareGl(cfg.theme).catch(() => false), GL_PREPARE_WAIT_MS);
    const worldFits = !!this.renderer && wantsWorld()
      && worldEligible(cfg, { presentation: this.presentation, fullClock: this.presentation && presentationFor(cfg) === "2" });
    const [fontStatus, stages, , kit] = await Promise.all([
      detectFont(DEFAULT_FONT_ID, 1500, cfg.scenes.map((s) => s.text).join("") + (cfg.playback.segmentSeparator ?? "")),
      worldFits ? loadWorldStage().then((m) => { void m?.prepareGpu(); return m; }) : null,
      this.renderer && !worldFits ? production() : null,
      this.renderer ? loadPaintingKit(cfg.theme) : null,
    ]);
    if (revision !== this.loadRevision) return;
    this.config = cfg;
    this.dropWorld();
    this.worldFallback = this.drawnByWorld = this.leaving = null;
    this.openingPane = undefined;
    this.autoFallbackNote = "";
    this.glyphCache.clear();
    this.drawnGlyphs.clear();
    this.stats = { cityGenerations: 0, glyphRasterizations: 0, mappings: 0, framesRendered: 0 };
    this.quality.reset();
    this.pausedElapsed = 0;
    this.playing = false;
    this.speed = cfg.playback.speed ?? 1;

    // Browser canvas can use installed fonts even without CSS FontFace objects.
    this.fontStatus = fontStatus;
    const useCanvas = fontStatus.status !== "unavailable";
    const source = useCanvas ? new CanvasGlyphSource({ fontId: DEFAULT_FONT_ID }) : new EmbeddedGlyphSource();
    const fontIdForCache = useCanvas ? DEFAULT_FONT_ID : "embedded";

    this.city = cityForShow(cfg);
    this.layout = this.city.blueprint && isBlueprintLayout(cfg.city.layout) ? cfg.city.layout : this.city.layout;
    this.stats.cityGenerations++;

    const mapper = new FacadeMapper();
    const size = cfg.typography.matrixSize;
    // Share-link glyph snapshots (M5, §11) win over the local glyph source:
    // the recipient sees the sender's exact rasterization on any device,
    // whatever fonts are installed locally. Keyed by grapheme, size-matched.
    const providedSnapshots = selectGlyphSnapshots(cfg);
    const snapshotFor = (g: string) => {
      const drawn = this.drawnGlyphs.get(g);
      if (drawn) return drawn.snapshot;
      const provided = this.glyphs?.get(g) ?? providedSnapshots.get(g);
      if (provided) {
        this.drawnGlyphs.set(g, { snapshot: provided, portable: false });
        return provided;
      }
      // Font state at rasterization time decides portability.
      const portable = useCanvas && bundledGlyphReady(PATTERNS[g] ?? g);
      this.stats.glyphRasterizations++;
      const snapshot = this.glyphCache.getOrCreate(source, g, size, fontIdForCache, cfg.glyphVersion);
      this.drawnGlyphs.set(g, { snapshot, portable });
      return snapshot;
    };
    const matricesFor = (graphemes: string[]) => graphemes.map((g) => snapshotToMatrix(snapshotFor(g)));
    const mapGlyphs = (graphemes: string[]): MapResult => {
      this.stats.mappings++;
      return mapper.map(this.city!, matricesFor(graphemes), { letterSpacing: cfg.typography.letterSpacing });
    };

    // Expand scenes into playback units + schedule items (§6). Static
    // segments that cannot fit the facade degrade to per-char segments of
    // the same text and say so (§5.2) — glyphs are never silently shrunk.
    const mode = cfg.playback.mode;
    const units: PlaybackUnit[] = [];
    const items: Parameters<typeof buildSchedule>[0] = [];
    const notes: string[] = [];
    const skyWords: string[] = [];
    const theme = this.theme;
    const aspect = aspectRatioValue(cfg.aspectRatio);
    const pushFirework = (text: string, sceneIndex: number, scene: ShowConfig["scenes"][number]) => {
      const graphemes = segmentGraphemes(text);
      const firework = planFirework(this.city!, matricesFor(graphemes).map((m) => trimGlyphColumns(m)), graphemes, {
        seed: cfg.seed, unitIndex: units.length, aspect, waterBand: theme.water.band, moon: theme.moon,
      });
      units.push({ text, sceneIndex, kind: "firework", map: EMPTY_MAP, fallback: "none", triple: resolveTriple(cfg, scene), firework });
      items.push({ sceneIndex, text, kind: "unit", ...latinWordTiming(segmentTiming(cfg, scene), text) });
    };
    const pushWord = (text: string, sceneIndex: number, scene: ShowConfig["scenes"][number]) => {
      // A word whose trailing punctuation alone overflows the facade keeps
      // fewer marks rather than leaving for the sky; the unit (and its
      // timing) still carries the word as written.
      let map: MapResult | undefined;
      for (const candidate of facadeWordCandidates(text)) {
        this.stats.mappings++;
        map = mapWord(this.city!, matricesFor(segmentGraphemes(candidate)).map((m) => trimGlyphColumns(m)),
          undefined, this.clockMode === "2");
        if (map.fallback === "none") break;
      }
      if (!map || map.fallback !== "none") {
        notes.push(`word "${text}" does not fit the ${this.layout} facade (${map?.reason}); it blooms as a firework instead`);
        skyWords.push(text);
        pushFirework(text, sceneIndex, scene);
        return;
      }
      units.push({ text, sceneIndex, kind: "unit", latin: "word", map, fallback: "none", triple: resolveTriple(cfg, scene) });
      items.push({ sceneIndex, text, kind: "unit", ...latinWordTiming(segmentTiming(cfg, scene), text) });
    };
    const pushStatic = (text: string, sceneIndex: number, scene: ShowConfig["scenes"][number]) => {
      const map = mapGlyphs(segmentGraphemes(text));
      units.push({ text, sceneIndex, kind: "unit", map, fallback: map.fallback, triple: resolveTriple(cfg, scene) });
      items.push({ sceneIndex, text, kind: "unit", ...segmentTiming(cfg, scene) });
    };

    cfg.scenes.forEach((scene, sceneIndex) => {
      const segments = segmentSceneUnits(scene.text, mode, cfg.playback.segmentSeparator, cfg.playback.latinUnits);
      if (mode === "scroll") {
        const direction = (cfg.playback.scrollDirection ?? "rtl") as ScrollDirection;
        const horizontal = direction === "rtl" || direction === "ltr";
        // Word units in a horizontal scroll: proportional Latin letters and
        // narrow word spaces (older shows without the field are unchanged).
        const plan = horizontal && cfg.playback.latinUnits === "word"
          ? latinScrollPlan(scene.text, cfg.typography.matrixSize, cfg.typography.letterSpacing)
          : null;
        const strip = plan
          ? buildGappedStrip(
            plan.glyphs.map((p) => { const m = matricesFor([p.g])[0]!; return p.trim ? trimGlyphColumns(m) : m; }),
            plan.glyphs.map((p) => p.gapBefore),
          )
          : buildStrip(
            matricesFor(segmentGraphemes(scene.text)),
            horizontal ? cfg.typography.letterSpacing : cfg.typography.lineSpacing,
            direction,
          );
        const facade = facadeColumns(this.city!);
        const wide = widestDisplayBuilding(this.city!);
        const facadeLen = horizontal ? facade.totalCols : (wide?.windowRows ?? 0);
        const stripLen = horizontal ? strip.cols : strip.rows;
        const glyphExtent = horizontal ? strip.rows : strip.cols;
        const facadeExtent = horizontal ? facade.minRows : (wide?.windowCols ?? 0);
        if (glyphExtent > facadeExtent) {
          notes.push(`scene "${scene.text}" glyphs are ${glyphExtent} cells across but the facade offers ${facadeExtent}; auto-switched to per-char playback`);
          for (const g of segmentGraphemes(scene.text)) pushStatic(g, sceneIndex, scene);
          return;
        }
        // A world stage maps onto a wider facade, but must complete each
        // strip at the player's page boundary. rawFrameAt uses hold progress
        // for distance, so the strip still traverses this city's full grid.
        const segment = scrollClock?.segments[items.length];
        const dur = segment?.kind === "scroll" && segment.sceneIndex === sceneIndex && segment.text === scene.text
          ? segment.holdMs
          : scrollDurationMs(plan ? plan.nominalCols : stripLen, facadeLen, scrollColsPerSec(cfg.typography.matrixSize));
        units.push({
          text: scene.text, sceneIndex, kind: "scroll", map: EMPTY_MAP, fallback: "none",
          triple: resolveTriple(cfg, scene), strip, scrollDirection: direction, scrollFacadeLen: facadeLen,
        });
        items.push({ sceneIndex, text: scene.text, kind: "scroll", enterMs: 0, holdMs: dur, exitMs: scrollExitMs(cfg, sceneIndex) });
        return;
      }
      for (const seg of segments) {
        if (seg.kind === "word") { pushWord(seg.text, sceneIndex, scene); continue; }
        if (seg.kind === "firework") { pushFirework(seg.text, sceneIndex, scene); continue; }
        const segText = seg.text;
        const graphemes = segmentGraphemes(segText);
        if (mode === "per-char" || graphemes.length <= 1) {
          pushStatic(segText, sceneIndex, scene);
          continue;
        }
        const map = mapGlyphs(graphemes);
        if (map.fallback !== "none") {
          notes.push(`segment "${segText}" did not fit the ${this.layout} facade (${map.reason}); auto-switched to per-char playback`);
          for (const g of graphemes) pushStatic(g, sceneIndex, scene);
        } else {
          units.push({ text: segText, sceneIndex, kind: "unit", map, fallback: map.fallback, triple: resolveTriple(cfg, scene) });
          items.push({ sceneIndex, text: segText, kind: "unit", ...segmentTiming(cfg, scene) });
        }
      }
    });
    const schedule = buildSchedule(items, cfg.playback.loop);
    if (!schedule.segments.length || schedule.totalMs > LIMITS.timelineMs) throw new Error("invalid effective schedule");
    this.clearTopRows = messageClearance(this.city, units);
    this.units = units;
    this.schedule = schedule;
    this.hushPulsesSafe = canPulseHush(schedule);
    this.minimumTextMean = Math.min(...units.map(unitTextMean));
    this.autoFallbackNote = notes.join(" · ");
    this.skyFallbackWords = [...new Set(skyWords)];
    // Compute once in world coordinates so resizing/exporting projects
    // the same authored envelope through the actual stage lens.
    const extent = this.textExtent(true);
    const lens = sceneProjection(this.city!, aspect, 1, theme.water.band);
    this.cameraEnvelope = extent ? {
      minX: (extent.left * aspect - lens.offsetX) / lens.scaleX,
      maxX: (extent.right * aspect - lens.offsetX) / lens.scaleX,
      minY: (lens.horizon - extent.bottom) / lens.scaleY,
      maxY: (lens.horizon - extent.top) / lens.scaleY,
    } : null;
    if (stages) {
      // U26f: this show belongs to the world city. Wait for it, so the first
      // frame is already drawn there; past the limit, or if it cannot draw,
      // the production renderer takes the show and the world city takes over
      // when it is ready.
      this.world = stages.createWorldStage({
        config: cfg, schedule, durationMs: this.durationMs, looping: this.looping, startStep: this.quality.startLevel, size: () => this.renderer!.size,
        redraw: () => { if (this.world && this.city && !this.settling) this.renderAt(this.elapsedMs); },
      });
      this.settling = true;
      const up = await withTimeout(this.world.ready(this.reducedMotion), WORLD_PREPARE_WAIT_MS);
      if (revision === this.loadRevision && !up) await production();
      if (revision !== this.loadRevision) return;
      this.settling = false;
      if (up) return;
    } else if (worldFits) await production();
    if (revision !== this.loadRevision) return;
    if (kit) {
      this.settling = true;
      await withTimeout(this.renderer!.paint(kit, { city: this.city!, units, theme: cfg.theme, glyph: snapshotFor }, () => this.renderAt(this.elapsedMs)), PAINTING_WAIT_MS);
      if (revision !== this.loadRevision) return;
      this.settling = false;
    }
    if (this.renderer && this.city) this.renderer.setScene(this.city, cfg.theme);
  }

  /** U26f: for tools that draw a single frame (export). Resolves once the
   *  world stage, if this show uses one, can draw its frames, or has given
   *  up; a frame drawn before that comes from the production renderer.
   *  True when the next frame is drawn in world space. */
  async prepareWorld(timeoutMs = 30000): Promise<boolean> {
    const revision = this.loadRevision;
    const stage = this.world, painting = this.renderer?.painting;
    if (painting) await withTimeout(painting.full(), timeoutMs);
    if (!stage || revision !== this.loadRevision) return false;
    return (await withTimeout(stage.ready(this.reducedMotion), timeoutMs)) === true;
  }
  private dropWorld(): void {
    this.world?.destroy();
    this.world = null;
    if (this.renderer?.painting) { this.renderer.painting.destroy(); this.renderer.painting = null; }
    this.worldDrew = false;
    this.settling = false;
  }

  /** The show as a painting, once there is one to look at (painted themes). */
  get painting(): Painting | null {
    const painting = this.renderer?.painting;
    return painting?.shown ? painting : null;
  }

  /** U9: the vertical band of the stage that ever carries text during this
   *  show, as fractions of the canvas height (0 = top edge, 1 = bottom),
   *  before any camera motion, plus its horizontal span (fractions of the
   *  canvas width). Facade units contribute their lit windows,
   *  scroll units every display window, firework units their word bounds
   *  (all pages). The recipient view keeps its chrome outside this band.
   *  The renderer's geometry is proportional to the canvas height, so the
   *  result holds at every canvas size. Null before a show is loaded. */
  textExtent(unclamped = false): { top: number; bottom: number; left: number; right: number } | null {
    const city = this.city;
    if (!city || !this.config || !this.units.length) return null;
    // The world city frames the same letter through its own lens, and there
    // the camera's travel is already counted.
    if (this.worldDrew && this.world && !unclamped) return this.world.extent(this.reducedMotion);
    // Recipient chrome uses exactly the same normalized lens as the stage.
    const aspect = aspectRatioValue(this.config.aspectRatio);
    const projection = sceneProjection(city, aspect, 1, this.theme.water.band);
    const { horizon, scaleY: sy } = projection;
    const sx = projection.scaleX / aspect;
    const ox = projection.offsetX / aspect;
    let left = Infinity;
    let right = -Infinity;
    const cells = new Map<string, [City["buildings"][number], City["buildings"][number]["windows"][number]]>();
    for (const b of city.buildings) for (const w of b.windows) cells.set(`${b.id}:${w.row}:${w.col}`, [b, w]);
    let top = Infinity;
    let bottom = -Infinity;
    // A painting writes on its houses in its own proportion.
    const painted = unclamped ? null : this.painting?.writing;
    if (painted) ({ top, bottom, left, right } = painted);
    const addWindow = (b: City["buildings"][number], win: City["buildings"][number]["windows"][number]): void => {
      const y0 = horizon - (b.height - win.y) * sy;
      top = Math.min(top, y0);
      bottom = Math.max(bottom, y0 + win.height * sy);
      left = Math.min(left, ox + (b.x + win.x) * sx);
      right = Math.max(right, ox + (b.x + win.x + win.width) * sx);
    };
    const addFirework = (plan: FireworkPlan): void => {
      top = Math.min(top, horizon - plan.bounds.maxY * sy);
      bottom = Math.max(bottom, horizon - plan.bounds.minY * sy);
      left = Math.min(left, ox + plan.bounds.minX * sx);
      right = Math.max(right, ox + plan.bounds.maxX * sx);
      for (const page of plan.pages ?? []) addFirework(page);
    };
    for (const unit of this.units) {
      if (unit.kind === "firework" && unit.firework) addFirework(unit.firework);
      else if (painted) continue;
      else if (unit.kind === "scroll") {
        for (const b of city.buildings) if (b.isDisplay) for (const w of b.windows) addWindow(b, w);
      } else {
        for (const p of unit.map.placements) {
          const cell = cells.get(`${p.buildingId}:${p.row}:${p.col}`);
          if (cell) addWindow(cell[0], cell[1]);
        }
      }
    }
    if (!Number.isFinite(top) || !Number.isFinite(bottom)) return null;
    if (!Number.isFinite(left) || !Number.isFinite(right)) { left = 0; right = 1; }
    return unclamped ? { top, bottom, left, right } : { top: Math.max(0, top), bottom: Math.min(1, bottom), left: Math.max(0, left), right: Math.min(1, right) };
  }

  /** Lightweight transport lookup (no frame computation). */
  transportAt(timeMs: number): (ScheduleAt & { unit: PlaybackUnit | undefined; presentationPhase: PresentationMoment["phase"] }) | null {
    if (!this.schedule) return null;
    const moment = this.momentAt(timeMs);
    const at = scheduleAt(this.schedule, moment.contentMs);
    if (this.presentation && moment.phase !== "letter") return { ...at, phase: "done", unit: undefined, presentationPhase: moment.phase };
    return { ...at, unit: this.units[at.segment.index], presentationPhase: moment.phase };
  }

  /** The animated frame at show-time t. Pure: identical t, identical frame. */
  frameAt(timeMs: number, entrance?: PageEntrance): { phase: ScheduleAt; unit: PlaybackUnit | undefined; frame: FrameResult } {
    const result = this.rawFrameAt(timeMs, entrance);
    if (this.clockMode !== "2" || !this.city) return result;
    const closing = !this.looping && timeMs >= this.durationMs - FULL.closing;
    if (!closing && timeMs >= this.openingMs) return result;
    if (this.openingPane === undefined) this.openingPane = this.focusPane() ?? null;
    const pane = this.openingPane;
    const focus = this.city.buildings.find(b => pane?.startsWith(b.id + ":"));
    if (!focus || !pane) return result;
    const { lit } = result.frame;
    result.frame.maxAmbientBrightness = 0;
    const t = closing ? this.durationMs - timeMs : timeMs;
    // Spread outwards from the selected apartment, then leave the original
    // ambient field intact before the first stroke. Reverse into the coda.
    const span = Math.max(1, ...this.city.buildings.map(b => Math.abs(b.x - focus.x)));
    const weight = closing ? 1 - easeInOut(t / FULL.closing)
      : easeInOut(t / 1800) * (1 - easeInOut((t - FULL.relay) / 3400));
    for (const b of this.city.buildings) {
      const delay = b === focus ? FULL.piano : FULL.relay - 800 + 2000 * Math.abs(b.x - focus.x) / span;
      const mix = closing ? easeInOut(t / FULL.closing)
        : easeInOut((t - (this.reducedMotion ? FULL.piano : delay)) / (this.reducedMotion ? 5200 : 1400));
      for (const w of b.windows) {
        const key = b.id + ":" + w.row + ":" + w.col;
        let light = lit.get(key);
        if (!light) {
          // The ambient cycle may have switched the apartment off by the
          // coda (or any later pass): restore it in its opening colour.
          if (key !== pane || !weight) continue;
          light = { brightness: 0, color: this.openingColor, isText: false };
          lit.set(key, light);
        }
        light.brightness *= mix;
        if (key === pane) light.brightness += (1 - light.brightness) * weight;
        if (!light.brightness) lit.delete(key);
        result.frame.maxAmbientBrightness = Math.max(result.frame.maxAmbientBrightness, light.brightness);
      }
    }
    result.frame.ambientCount = lit.size;
    return result;
  }

  private rawFrameAt(timeMs: number, entrance?: PageEntrance): { phase: ScheduleAt; unit: PlaybackUnit | undefined; frame: FrameResult } {
    if (!this.config || !this.city || !this.schedule) throw new Error("engine not loaded");
    const cfg = this.config;
    const moment = this.momentAt(timeMs);
    const contentAt = scheduleAt(this.schedule, moment.contentMs);
    const at: ScheduleAt = moment.phase === "letter" ? contentAt : { ...contentAt, phase: "done" };
    const unit = !this.presentation || moment.phase === "letter" ? this.units[at.segment.index] : undefined;
    const reduced = this.reducedMotion;
    // U8: the city holds its breath while a unit is lit.
    const idx = at.segment.index;
    const normalScale = (0.25 + cfg.lighting.ambient * 0.6) * this.theme.ambientScale;
    const target = (mean: number) => hushedAmbientScale(
      normalScale, 1, ART_DIRECTION[this.theme.id].hush, cfg.lighting.brightness * mean,
    );
    const previousUnit = this.units[idx - 1] ??
      (this.looping && moment.cycle > 0 ? this.units[this.units.length - 1] : undefined);
    const nextUnit = this.units[idx + 1] ?? (this.looping ? this.units[0] : undefined);
    // A constant show-wide ceiling avoids repeated global pulses (including
    // changes between bright and faint glyphs), without speed-change jumps.
    const ambientScale = this.presentation
      ? normalScale + (target(this.minimumTextMean) - normalScale) * moment.ambientMix
      : reduced || !this.hushPulsesSafe
      ? target(this.minimumTextMean)
      : hushScaleAt(at, normalScale, target(unit ? unitTextMean(unit) : 1),
        previousUnit && target(unitTextMean(previousUnit)),
        nextUnit && target(unitTextMean(nextUnit)));
    // U18a: the prologue opens on a brightly lit city ("灯火通明").
    const art = ART_DIRECTION[this.theme.id].bustle;
    // U23: let the city answer as the last line fades. Use the existing
    // seeded suites, and avoid a city-wide pulse on very short exits.
    const response = at.phase === "exit" && hasCityResponse(cfg, this.schedule, idx)
      ? Math.sin(Math.PI * at.progress) ** 2 : 0;
    // Answer the sustained last line softly, without filling the dark
    // counters inside the glyphs with another full prologue.
    const echo = this.clockMode === "2" && idx === this.schedule.segments.length - 1 &&
      unit?.kind === "unit" && at.segment.holdMs >= 1600
      ? .13 * (at.phase === "hold" ? easeInOut(at.progress * 2)
        : at.phase === "exit" ? 1 - easeInOut(at.progress) : 0) : 0;
    const level = Math.max(moment.bustle, response, echo);
    const bustle = level > 0 ? {
      level,
      occupancy: art.occupancy * (0.75 + 0.7 * cfg.lighting.ambient),
      brightness: Math.min(1, art.brightness * (0.85 + 0.45 * cfg.lighting.ambient)),
      fade: reduced || this.clockMode === "2",
      cool: art.cool,
      coolShare: art.coolShare,
      suiteCols: Math.round(3 / windowScale(cfg.typography.matrixSize)),
    } : undefined;
    // U19a: the mid-ground keeps some rooms lit through the letter — the
    // prologue's own suites (same occupancy and thresholds), at the mean
    // level of the (hushed) ambient windows, so the letter's lead holds.
    const afterHours = ART_DIRECTION[this.theme.id].afterHours;
    const cityLights = afterHours > 0 ? {
      level: afterHours * Math.min(1, 0.5 + 1.4 * cfg.lighting.ambient),
      occupancy: art.occupancy * (0.75 + 0.7 * cfg.lighting.ambient),
      brightness: ambientScale * AFTER_HOURS_MEAN,
      cool: art.cool,
      coolShare: art.coolShare,
      suiteCols: Math.round(3 / windowScale(cfg.typography.matrixSize)),
    } : undefined;
    const emptyFrame = () =>
      computeAnimatedFrame(this.city!, {
        map: EMPTY_MAP, phase: at.phase, progress: at.progress, timeMs,
        triple: unit?.triple ?? resolveTriple(cfg), seed: cfg.seed, reducedMotion: reduced,
        ambientScale, textColor: this.textColor, ambientPalette: this.theme.ambientPalette, bustle, cityLights,
      });

    if (!unit || at.phase === "done") {
      return { phase: at, unit, frame: emptyFrame() };
    }

    if (unit.kind === "firework" && unit.firework) {
      const seg = at.segment;
      const local = at.phase === "enter" ? at.progress * seg.enterMs
        : at.phase === "hold" ? seg.enterMs + at.progress * seg.holdMs
        : seg.enterMs + seg.holdMs + at.progress * seg.exitMs;
      const frame = emptyFrame();
      const fw = fireworkAt(unit.firework, Math.min(local, seg.endMs - seg.startMs - 0.001), seg, { reducedMotion: reduced, speed: this.speed });
      const k = cfg.lighting.brightness;
      if (k !== 1) for (const sp of fw.sparks) sp.a *= k;
      frame.firework = { ...fw, color: this.textColor };
      return { phase: at, unit, frame };
    }

    let map = unit.map;
    if (unit.kind === "scroll" && unit.strip) {
      const direction = unit.scrollDirection ?? "rtl";
      const horizontal = direction === "rtl" || direction === "ltr";
      const stripLen = horizontal ? unit.strip.cols : unit.strip.rows;
      // The strip has left the facade by the end of the hold.
      const travelled = at.phase === "hold" ? at.progress : 1;
      const offset = scrollOffsetAt(travelled, direction, stripLen, unit.scrollFacadeLen ?? 0);
      map = scrollPlacements(this.city, unit.strip, offset, direction);
    }

    // Morph crosses into the NEXT segment; with looping it wraps to the
    // first segment, without a next segment it degrades to fade.
    let nextMap: MapResult | null = null;
    let triple: AnimationTriple = reduced ? sanitizeForReducedMotion(unit.triple) : unit.triple;
    triple = { ...triple, hold: safeHoldEffect(triple.hold, at.segment.holdMs, this.speed) };
    const previous = this.units[at.segment.index - 1] ??
      (this.looping && moment.cycle > 0 ? this.units[this.units.length - 1] : undefined);
    const incomingMorph = !reduced && at.phase === "enter" && unit.kind === "unit" &&
      previous?.kind === "unit" && previous.triple.exit === "morph";
    if (at.phase === "exit" && unit.triple.exit === "morph" && !reduced) {
      const next = this.units[at.segment.index + 1] ?? (this.looping ? this.units[0] : undefined);
      if (next && next.kind === "unit") nextMap = next.map;
      else triple = { ...triple, exit: "fade" };
    }

    // A spatial entrance replaces the default reveal, never an authored
    // paragraph effect, an incoming morph or a reduced-motion transition.
    const sliding = entrance && !incomingMorph && !reduced && at.phase === "enter" &&
      unit.kind === "unit" && cfg.playback.mode === "whole" && !cfg.scenes[unit.sceneIndex]?.enter;
    if (sliding) {
      map = entrance(this.city, map, at.progress);
      triple = { ...triple, enter: "fade-in" };
    }
    const frame = computeAnimatedFrame(this.city, {
      map,
      nextMap,
      phase: at.phase,
      writingCount: this.clockMode === "2" && !reduced && at.phase === "enter" &&
        triple.enter === "sunrise" && unit.kind === "unit" ? segmentGraphemes(at.segment.text).length : undefined,
      progress: incomingMorph || sliding ? 1 : at.progress,
      timeMs,
      triple,
      seed: cfg.seed,
      reducedMotion: reduced,
      ambientScale,
      textColor: this.textColor,
      ambientPalette: this.theme.ambientPalette,
      bustle, cityLights,
    });
    // lighting.brightness scales text output on top of the animated frame
    if (cfg.lighting.brightness !== 1) {
      for (const [key, fw] of frame.lit) {
        if (fw.isText) frame.lit.set(key, { ...fw, brightness: fw.brightness * cfg.lighting.brightness });
      }
    }
    return { phase: at, unit, frame };
  }

  renderAt(timeMs: number): void {
    if (!this.config || !this.city || this.settling) return;
    this.stats.framesRendered++;
    if (this.world?.unavailable) { this.worldFallback = this.world.unavailable; this.dropWorld(); }
    const world = this.world;
    if (world) world.pin = this.qualityPin;
    // Another renderer takes over a playing show: dissolve, never cut.
    if (this.playing && this.drawnByWorld === !world?.canDraw(this.reducedMotion)) {
      this.renderer?.present((ctx, w, h) => {
        const image = createCanvas(w, h);
        image.getContext("2d").drawImage(ctx.canvas, 0, 0);
        this.leaving = { image, at: performance.now() };
        return true;
      });
    }
    this.worldDrew = !!(this.renderer && world && this.renderer.present((ctx, w, h) => world.draw(timeMs, this.reducedMotion, ctx, w, h)));
    // The world city has frames of its own; this city's are not needed then.
    const now = this.worldDrew ? null : this.frameAt(timeMs);
    const frame = this.lastFrame = now?.frame ?? world!.frame!;
    if (this.renderer && !this.worldDrew) {
      const theme = this.theme;
      this.renderer.renderFrame(this.city, frame, {
        timeMs, at: now?.phase,
        quality: this.quality.level,
        camera: this.cameraAtTime(timeMs),
        cameraEnvelope: this.cameraEnvelope,
        guardShore: this.directedCamera || this.clockMode === "2",
        clearTopRows: this.clearTopRows,
        reducedMotion: this.reducedMotion,
        theme: theme.id,
        weather: this.effectiveWeather,
        bloom: theme.post.bloom * (0.35 + 0.65 * this.config.lighting.glow),
      });
      const full = this.clockMode === "2";
      const remaining = this.durationMs - timeMs;
      const closing = full && !this.looping && remaining <= FULL.closing;
      if (this.directedCamera && (timeMs < this.openingMs || closing) && !frame.textCount) {
        // Resolve a stable address even when the first render is a seek.
        if (this.openingPane === undefined) this.openingPane = this.focusPane() ?? null;
        const zoom = closing ? openingZoom(remaining / FULL.closing)
          : openingZoom(full ? (timeMs - 2000) / 8500 : timeMs / this.openingMs);
        if (this.openingPane) this.renderer.cropOpening(this.openingPane, zoom, full ? easeInOut(timeMs / 1800) : 1);
      }
    }
    this.drawnByWorld = this.worldDrew;
    if (this.leaving) this.renderer?.present((ctx, w, h) => {
      const { image, at } = this.leaving!, left = 1 - (performance.now() - at) / HANDOVER_MS;
      if (left <= 0) { this.leaving = null; return false; }
      ctx.save();
      ctx.globalAlpha = left;
      ctx.drawImage(image as HTMLCanvasElement, 0, 0, w, h);
      ctx.restore();
      return true;
    });
    this.afterRender?.();
  }

  play(): void {
    if (this.playing) return;
    if (this.schedule && !this.looping && this.pausedElapsed >= this.durationMs) this.seek(0);
    this.playing = true;
    this.startStamp = performance.now();
  }
  pause(): void {
    if (!this.playing) return;
    this.pausedElapsed = this.elapsedMs;
    this.playing = false;
    // A paused frame is one renderer's, never a dissolve between two.
    if (this.leaving) { this.leaving = null; this.renderAt(this.pausedElapsed); }
  }
  replay(): void {
    this.seek(0);
    this.play();
  }
  seek(timeMs: number): void {
    // The engine clock is cumulative in loop mode: seeking to a later
    // cycle must retain its incoming morph. Replay explicitly seeks to 0.
    this.pausedElapsed = this.looping
      ? Math.max(0, timeMs)
      : Math.min(this.durationMs, Math.max(0, timeMs));
    if (this.playing) this.startStamp = performance.now();
    this.leaving = this.drawnByWorld = null;
    this.renderAt(this.pausedElapsed);
  }
  resize(w: number, h: number): void {
    this.renderer?.resize(w, h);
    if (this.city && this.config) {
      if (!this.world) this.renderer?.setScene(this.city, this.config.theme);
      this.renderAt(this.elapsedMs);
    }
  }
  /** Feed a measured frame duration into the adaptive quality scaler. */
  noteFrameDuration(ms: number): 0 | 1 | 2 {
    // U19c: a GPU frame costs what the GPU spent on it, not the CPU time
    // it took to submit.
    if (this.worldDrew && this.world) {
      // The world city adapts by itself (./renderer/world/pacer).
      const state = this.world.note(ms);
      if (state === "leave") {
        disableWorld(this.worldFallback = "frames stayed slow");
        this.dropWorld();
      } else {
        // Have its successor ready before it has to give up.
        if (state === "struggling" && this.config) void prepareGl(this.config.theme);
        this.quality.level = this.qualityPin ?? this.world.tier;
      }
      return this.quality.level;
    }
    const cost = Math.max(ms, this.renderer?.gpuFrameMs ?? 0);
    // the quality the frame was drawn with, before the scaler moves it
    this.renderer?.noteFrameCost(cost, this.quality.level);
    return this.quality.update(cost);
  }
  /** U19e: the GPU's time for a recent frame (0 on Canvas 2D or when the
   *  browser does not say); the device bench reports it. */
  get gpuFrameMs(): number {
    return (this.worldDrew ? this.world?.gpuMs : this.renderer?.gpuFrameMs) ?? 0;
  }
  /** Check for GPU timer invalidation after the benchmark's last draw/readback. */
  pollGpuTimingValidity(): void {
    this.renderer?.pollGpuTimingValidity();
  }
  /** U19c: which renderer drew the last frame ("webgl2" or "canvas2d"). */
  get rendererBackend(): RendererBackend | "world" {
    return this.worldDrew ? "world" : this.renderer?.backend ?? "canvas2d";
  }
  get rendererStats(): { staticBuilds: number; structureBuilds: number; framesDrawn: number } | null {
    return this.renderer ? { ...this.renderer.stats } : null;
  }
  destroy(): void {
    ++this.loadRevision;
    this.playing = false;
    this.dropWorld();
    this.renderer?.destroy();
    this.city = null;
    this.units = [];
    this.schedule = null;
    this.lastFrame = null;
  }
}
