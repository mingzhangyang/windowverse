import type { ShowConfig } from "../engine/config/showConfig";
import { CityLightEngineImpl } from "../engine/engine";
import { fitCanvasSize, MAX_CANVAS_PIXELS, STAGE_DPR_CAP } from "../engine/renderer/renderer";

/** A stage the page scales up to cover a view (the editor landing) may
 *  use this many times the backing pixels of a stage that just fills the
 *  view at the device's density — the full-window stage `?bench` draws. */
export const COVER_PIXEL_BUDGET = 1.5;

/** Backing-store size of a stage shown at `scale` × its CSS box to cover a
 *  `viewW` × `viewH` view: the displayed size at the device's density, within
 *  COVER_PIXEL_BUDGET × the full-view stage and the global ceiling. */
export function coverCanvasSize(cssW: number, cssH: number, scale: number, viewW: number, viewH: number, devicePixelRatio: number) {
  const view = fitCanvasSize(viewW, viewH, devicePixelRatio, STAGE_DPR_CAP);
  const budget = Math.min(MAX_CANVAS_PIXELS, Math.round(view.width * view.height * COVER_PIXEL_BUDGET));
  return fitCanvasSize(cssW * scale, cssH * scale, devicePixelRatio, STAGE_DPR_CAP, budget);
}

export interface PlayerStatus {
  quality: 0 | 1 | 2;
  font: string;
  note: string;
  /** U7: words that bloom as fireworks because the facade cannot hold them */
  skyWords?: string[];
  unit: string;
  layout: string;
  elapsedMs: number;
  timeMs: number;
  durationMs: number;
  phase: string;
  /** U19c: which renderer drew the last frame */
  renderer?: "webgl2" | "canvas2d" | "world";
}

/** Least time between two drawn frames. Screens up to about 100 Hz show every
 *  refresh; faster ones every second or third (120 Hz: 60 frames a second,
 *  144: 72, 240: 80). Nothing here moves fast enough to gain from more, and the
 *  GPU would do two to four times the work. Room for clocks rounded to 1 ms. */
export const FRAME_GAP_MS = 9.5;

/** Owns the animation callback; the engine owns the running clock.
 * User intent survives a reload or hidden tab, but not an explicit pause. */
export class Player {
  readonly engine: CityLightEngineImpl;
  /** Stage aspect (width / height) used when the canvas has no CSS height. */
  aspectRatio = 16 / 9;
  /** Backing-store pixel budget (fitCanvasSize's default when undefined).
   *  The recipient lowers it for an enlarged full-bleed stage. */
  maxPixels: number | undefined;
  /** Set while the page scales the canvas up by a CSS transform to cover a
   *  view (the editor landing). The backing store then follows the displayed
   *  size; sized for the untransformed box it was stretched up to ~3.9×. */
  cover: { scale: number; viewW: number; viewH: number } | null = null;
  private raf: number | null = null;
  private wantsPlayback = false;
  private loading = false;
  private loadRevision = 0;
  private destroyed = false;
  private frameCount = 0;
  /** Short recipient cues need more frequent updates than the editor. */
  statusEveryFrames = 30;
  /** Update audio before drawing. Invalidate queued starts on discontinuities. */
  onClock?: (reset: boolean, fromMs?: number) => void;
  private onStatus: ((s: PlayerStatus) => void) | undefined;
  private boundResize = (): void => this.fit();
  private boundVisibility = (): void => this.handleVisibility();

  constructor(private canvas: HTMLCanvasElement, opts: { onStatus?: (s: PlayerStatus) => void } = {}) {
    this.onStatus = opts.onStatus;
    this.engine = new CityLightEngineImpl(canvas, true);
    window.addEventListener("resize", this.boundResize);
    document.addEventListener("visibilitychange", this.boundVisibility);
  }

  async load(cfg: ShowConfig, skipOpening = false): Promise<void> {
    if (this.destroyed) return;
    const revision = ++this.loadRevision;
    this.loading = true;
    this.stopLoop();
    try {
      this.fit();
      await this.engine.load(cfg);
      if (revision !== this.loadRevision) return;
      if (skipOpening) {
        const first = this.engine.schedule?.segments[0];
        const offset = this.wantsPlayback || !first ? 0 : first.kind === "scroll"
          ? (first.endMs - first.startMs) / 2 : first.enterMs + first.holdMs / 2;
        this.engine.seek(this.engine.openingMs + offset);
      } else this.engine.renderAt(this.engine.elapsedMs);
      this.emitStatus();
    } catch (error) {
      // A failed load can leave a partially built city/schedule. Do not
      // resume it in finally; discard it so the next load starts cleanly.
      if (revision === this.loadRevision) this.engine.destroy();
      throw error;
    } finally {
      if (revision === this.loadRevision) {
        this.loading = false;
        this.startIfReady();
      }
    }
  }

  fit(): void {
    const cssW = this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 960;
    const cssH = this.canvas.clientHeight || Math.round(cssW / this.aspectRatio);
    const dpr = window.devicePixelRatio || 1, c = this.cover;
    const fit = c && c.scale > 1
      ? coverCanvasSize(cssW, cssH, c.scale, c.viewW, c.viewH, dpr)
      : fitCanvasSize(cssW, cssH, dpr, STAGE_DPR_CAP, this.maxPixels);
    if (this.canvas.width !== fit.width || this.canvas.height !== fit.height) {
      this.engine.resize(fit.width, fit.height);
    }
  }

  private startIfReady(): void {
    if (this.destroyed || this.loading || !this.wantsPlayback || document.hidden || !this.engine.city || this.raf !== null) return;
    const elapsed = this.engine.elapsedMs;
    // play() rewinds a completed non-looping show before starting its clock.
    const from = this.engine.schedule && !this.engine.looping && elapsed >= this.engine.durationMs ? 0 : elapsed;
    this.engine.play();
    this.onClock?.(true, from);
    let drawn = -Infinity;
    const loop = (now: number): void => {
      this.raf = null;
      if (!this.engine.isPlaying) return;
      this.onClock?.(false);
      if (now - drawn < FRAME_GAP_MS) { this.raf = requestAnimationFrame(loop); return; }
      drawn = now;
      const t0 = performance.now();
      const elapsed = this.engine.elapsedMs;
      this.engine.renderAt(elapsed);
      this.engine.noteFrameDuration(performance.now() - t0);
      if (this.engine.qualityPin !== null) this.engine.quality.level = this.engine.qualityPin;
      if (!this.engine.looping && elapsed >= this.engine.durationMs) {
        this.wantsPlayback = false;
        this.stopLoop();
        this.emitStatus();
        return;
      }
      if (++this.frameCount % this.statusEveryFrames === 0) this.emitStatus(elapsed);
      if (this.engine.isPlaying && this.raf === null) this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    this.engine.pause();
    this.onClock?.(true);
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
  }

  play(): void {
    this.wantsPlayback = true;
    this.startIfReady();
  }

  pause(): void {
    this.wantsPlayback = false;
    this.stopLoop();
    this.emitStatus();
  }

  replay(): void {
    this.wantsPlayback = true;
    if (!this.loading && this.engine.city) {
      this.engine.seek(0);
      if (this.engine.isPlaying) this.onClock?.(true, 0);
    }
    this.startIfReady();
    this.emitStatus();
  }

  /** Scrub within the current cycle; Replay alone resets to cycle zero. */
  seek(timeMs: number): void {
    if (this.loading || !this.engine.city) return;
    const target = this.engine.seekInCycle(timeMs);
    this.onClock?.(true, target);
    this.emitStatus();
  }

  skipOpening(): void {
    if (!this.loading && this.engine.elapsedMs < this.engine.openingMs) this.seek(this.engine.openingMs);
  }

  setSpeed(speed: number): void {
    this.engine.setSpeed(speed);
    this.onClock?.(true);
  }

  /** Pin rendering quality (null = adaptive). Applies to the next frame and
   * re-renders the current one so the change is visible while paused. */
  setQualityOverride(level: 0 | 1 | 2 | null): void {
    this.engine.qualityPin = level;
    if (level !== null) this.engine.quality.level = level;
    if (!this.loading && this.engine.city) this.engine.renderAt(this.engine.elapsedMs);
  }

  /** The user's play intent (survives reloads), for toggle-button labels. */
  get isPlayingIntent(): boolean {
    return this.wantsPlayback;
  }

  private handleVisibility(): void {
    if (document.hidden) {
      this.stopLoop();
      // The clock can hit the exact end between the last rAF and hiding.
      // Never let engine.play() rewind a completed letter on visibility.
      if (!this.loading && !this.engine.looping && this.engine.durationMs > 0 &&
          this.engine.elapsedMs >= this.engine.durationMs) this.wantsPlayback = false;
      if (!this.loading && this.engine.city) this.emitStatus();
    } else this.startIfReady();
  }

  /** Push the current status to onStatus now (e.g. after a UI language switch). */
  emitStatus(t = this.engine.elapsedMs): void {
    const e = this.engine;
    // U19c: the stage says which renderer draws it (for support and tests).
    const ds = this.canvas.dataset as DOMStringMap | undefined;
    if (ds && ds.renderer !== e.rendererBackend) ds.renderer = e.rendererBackend;
    if (!this.onStatus) return;
    const at = e.transportAt(t);
    this.onStatus({
      quality: e.quality.level,
      font: e.fontStatus.status + " (" + e.fontStatus.fontId + ")",
      note: e.autoFallbackNote,
      skyWords: e.skyFallbackWords,
      unit: at?.unit?.text ?? "",
      layout: e.layout,
      elapsedMs: t,
      timeMs: e.momentAt(t).positionMs,
      durationMs: e.durationMs,
      phase: at?.phase ?? "",
      renderer: e.rendererBackend,
    });
  }

  destroy(): void {
    this.destroyed = true;
    ++this.loadRevision;
    this.pause();
    window.removeEventListener("resize", this.boundResize);
    document.removeEventListener("visibilitychange", this.boundVisibility);
    this.engine.destroy();
  }
}
