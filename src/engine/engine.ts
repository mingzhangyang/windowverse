import {
  validateShowConfig,
  type ShowConfig,
} from "./config/showConfig";
import { CityGenerator, resolveLayout, type City, type LayoutMode } from "./city/city";
import {
  CanvasGlyphSource,
  EmbeddedGlyphSource,
  GlyphSnapshotCache,
  detectFont,
  segmentGraphemes,
  snapshotToMatrix,
  DEFAULT_FONT_ID,
  type FontStatus,
} from "./glyph/glyph";
import { FacadeMapper, type MapResult } from "./mapping/mapper";
import { phaseAt, type TimelineConfig } from "./animation/timeline";
import {
  CanvasRenderer,
  QualityScaler,
  computeFrame,
  type FrameResult,
  type CityLightEngine,
} from "./renderer/renderer";
import type { CanvasLike } from "./renderer/canvasFactory";

export interface PlaybackUnit {
  text: string;
  map: MapResult;
  fallback: string;
}
/**
 * CityLightEngine (spec §13/§14): load() builds the city, glyph snapshots
 * and facade mappings exactly once per config; renderAt(t) is a pure
 * function of the loaded state + time — it never regenerates anything.
 */
export class CityLightEngineImpl implements CityLightEngine {
  config: ShowConfig | null = null;
  city: City | null = null;
  layout: LayoutMode = "skyline";
  units: PlaybackUnit[] = [];
  /** set when a whole-sentence scene did not fit and was split per-char */
  autoFallbackNote = "";
  fontStatus: FontStatus = { status: "unavailable", fontId: DEFAULT_FONT_ID, reason: "not loaded yet" };
  readonly glyphCache = new GlyphSnapshotCache();
  readonly quality = new QualityScaler();
  stats = { cityGenerations: 0, glyphRasterizations: 0, mappings: 0, framesRendered: 0 };
  lastFrame: FrameResult | null = null;
  private renderer: CanvasRenderer | null = null;
  private playing = false;
  private startStamp = 0;
  private pausedElapsed = 0;
  private totalMs = 0;
  private loadRevision = 0;

  constructor(canvas?: CanvasLike) {
    if (canvas) this.renderer = new CanvasRenderer(canvas);
  }

  get isPlaying(): boolean {
    return this.playing;
  }
  get elapsedMs(): number {
    if (!this.config) return 0;
    if (this.playing) return this.pausedElapsed + (performance.now() - this.startStamp);
    return this.pausedElapsed;
  }

  async load(config: unknown): Promise<void> {
    const v = validateShowConfig(config);
    if (!v.ok) throw new Error(`invalid ShowConfig: ${v.errors.join("; ")}`);
    const cfg = v.config;
    const revision = ++this.loadRevision;
    const fontStatus = await detectFont(DEFAULT_FONT_ID);
    if (revision !== this.loadRevision) return;
    this.config = cfg;
    this.autoFallbackNote = "";
    this.glyphCache.clear();
    this.stats = { cityGenerations: 0, glyphRasterizations: 0, mappings: 0, framesRendered: 0 };
    this.quality.reset();
    this.pausedElapsed = 0;
    this.playing = false;

    // Browser canvas can use installed fonts even without CSS FontFace objects.
    this.fontStatus = fontStatus;
    const useCanvas = fontStatus.status !== "unavailable";
    const source = useCanvas ? new CanvasGlyphSource({ fontId: DEFAULT_FONT_ID }) : new EmbeddedGlyphSource();
    const fontIdForCache = useCanvas ? DEFAULT_FONT_ID : "embedded";

    const totalGraphemes = cfg.scenes.reduce(
      (s, sc) => s + segmentGraphemes(sc.text).length,
      0,
    );
    this.layout = resolveLayout(cfg.city.layout, {
      totalGraphemes,
      mode: cfg.playback.mode,
    });
    const gen = new CityGenerator();
    this.city = gen.generate(cfg.seed, cfg.city.buildingCount, this.layout, cfg.typography.matrixSize);
    this.stats.cityGenerations++;

    const mapper = new FacadeMapper();
    const size = cfg.typography.matrixSize;
    const snapshotFor = (g: string) => {
      const hit = this.glyphCache.get(g, size, fontIdForCache, cfg.glyphVersion);
      if (hit) return hit;
      this.stats.glyphRasterizations++;
      return this.glyphCache.getOrCreate(source, g, size, fontIdForCache, cfg.glyphVersion);
    };
    const mapGlyphs = (graphemes: string[]): MapResult => {
      const matrices = graphemes.map((g) => snapshotToMatrix(snapshotFor(g)));
      this.stats.mappings++;
      return mapper.map(this.city!, matrices, { letterSpacing: cfg.typography.letterSpacing });
    };

    // Expand scenes into playback units. per-char/per-word split into
    // graphemes; whole/per-line keep the scene intact — but if a whole
    // scene cannot fit the facade, split it per-char and say so (§5.2).
    const units: PlaybackUnit[] = [];
    for (const scene of cfg.scenes) {
      const graphemes = segmentGraphemes(scene.text);
      if (cfg.playback.mode === "per-char" || cfg.playback.mode === "per-word") {
        for (const g of graphemes) {
          const map = mapGlyphs([g]);
          units.push({ text: g, map, fallback: map.fallback });
        }
      } else {
        const map = mapGlyphs(graphemes);
        if (map.fallback !== "none" && graphemes.length > 1) {
          this.autoFallbackNote = `scene "${scene.text}" did not fit the ${this.layout} facade (${map.reason}); auto-switched to per-char playback`;
          for (const g of graphemes) {
            const m = mapGlyphs([g]);
            units.push({ text: g, map: m, fallback: m.fallback });
          }
        } else {
          units.push({ text: scene.text, map, fallback: map.fallback });
        }
      }
    }
    this.units = units;
    const tl = this.timeline();
    this.totalMs = (tl.enterMs + tl.holdMs + tl.exitMs) * Math.max(1, units.length);
    if (this.renderer && this.city) this.renderer.setScene(this.city, cfg.theme);
  }

  private timeline(): TimelineConfig {
    const cfg = this.config!;
    return {
      enterMs: cfg.playback.enterMs,
      holdMs: cfg.playback.holdMs,
      exitMs: cfg.playback.exitMs,
      sceneCount: Math.max(1, this.units.length),
      loop: cfg.playback.loop,
    };
  }

  /** Current timeline state for a given elapsed time (pure). */
  frameAt(timeMs: number): { phase: ReturnType<typeof phaseAt>; unit: PlaybackUnit | undefined; frame: FrameResult } {
    if (!this.config || !this.city) throw new Error("engine not loaded");
    const ph = phaseAt(timeMs, this.timeline());
    const unit = this.units[ph.sceneIndex];
    const empty: MapResult = { placements: [], fallback: "none", reason: "empty", usedCols: 0, usedRows: 0 };
    const frame = computeFrame(this.city, unit?.map ?? empty, ph.intensity, timeMs, {
      ambientScale: 0.25 + this.config.lighting.ambient * 0.6,
      textColor: "#ffe9b0",
    });
    // lighting.brightness scales text output on top of phase intensity
    return { phase: ph, unit, frame };
  }

  renderAt(timeMs: number): void {
    if (!this.config || !this.city) return;
    const { frame } = this.frameAt(timeMs);
    this.lastFrame = frame;
    this.stats.framesRendered++;
    if (this.renderer) {
      const zoom =
        this.config.camera.mode === "slow-zoom-out" && this.totalMs > 0
          ? 1.06 - 0.06 * Math.min(1, Math.max(0, timeMs / this.totalMs))
          : 1;
      this.renderer.renderFrame(this.city, frame, {
        timeMs,
        quality: this.quality.level,
        zoom,
      });
    }
  }

  play(): void {
    if (this.playing) return;
    this.playing = true;
    this.startStamp = performance.now();
  }
  pause(): void {
    if (!this.playing) return;
    this.pausedElapsed = this.elapsedMs;
    this.playing = false;
  }
  seek(timeMs: number): void {
    this.pausedElapsed = Math.max(0, timeMs);
    if (this.playing) this.startStamp = performance.now();
    this.renderAt(this.pausedElapsed);
  }
  resize(w: number, h: number): void {
    this.renderer?.resize(w, h);
    if (this.city && this.config) {
      this.renderer?.setScene(this.city, this.config.theme);
      this.renderAt(this.elapsedMs);
    }
  }
  /** Feed a measured frame duration into the adaptive quality scaler. */
  noteFrameDuration(ms: number): 0 | 1 | 2 {
    return this.quality.update(ms);
  }
  get rendererStats(): { staticBuilds: number; structureBuilds: number; framesDrawn: number } | null {
    return this.renderer ? { ...this.renderer.stats } : null;
  }
  destroy(): void {
    ++this.loadRevision;
    this.playing = false;
    this.renderer?.destroy();
    this.city = null;
    this.units = [];
    this.lastFrame = null;
  }
}
