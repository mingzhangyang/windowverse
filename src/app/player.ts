import type { ShowConfig } from "../engine/config/showConfig";
import { CityLightEngineImpl } from "../engine/engine";
import { fitCanvasSize } from "../engine/renderer/renderer";

export interface PlayerStatus {
  quality: 0 | 1 | 2;
  font: string;
  note: string;
  unit: string;
  layout: string;
}

/** Owns the animation callback; the engine owns the running clock.
 * User intent survives a reload or hidden tab, but not an explicit pause. */
export class Player {
  readonly engine: CityLightEngineImpl;
  private raf: number | null = null;
  private wantsPlayback = false;
  private loading = false;
  private loadRevision = 0;
  private destroyed = false;
  private frameCount = 0;
  private onStatus: ((s: PlayerStatus) => void) | undefined;
  private boundResize = (): void => this.fit();
  private boundVisibility = (): void => this.handleVisibility();

  constructor(private canvas: HTMLCanvasElement, opts: { onStatus?: (s: PlayerStatus) => void } = {}) {
    this.onStatus = opts.onStatus;
    this.engine = new CityLightEngineImpl(canvas);
    window.addEventListener("resize", this.boundResize);
    document.addEventListener("visibilitychange", this.boundVisibility);
  }

  async load(cfg: ShowConfig): Promise<void> {
    if (this.destroyed) return;
    const revision = ++this.loadRevision;
    this.loading = true;
    this.stopLoop();
    try {
      this.fit();
      await this.engine.load(cfg);
      if (revision !== this.loadRevision) return;
      this.engine.renderAt(this.engine.elapsedMs);
      this.emitStatus();
    } finally {
      if (revision === this.loadRevision) {
        this.loading = false;
        this.startIfReady();
      }
    }
  }

  fit(): void {
    const cssW = this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 960;
    const cssH = Math.round((cssW * 9) / 16);
    const fit = fitCanvasSize(cssW, cssH, window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== fit.width || this.canvas.height !== fit.height) {
      this.engine.resize(fit.width, fit.height);
    }
  }

  private startIfReady(): void {
    if (this.destroyed || this.loading || !this.wantsPlayback || document.hidden || !this.engine.city || this.raf !== null) return;
    this.engine.play();
    const loop = (): void => {
      this.raf = null;
      if (!this.engine.isPlaying) return;
      const t0 = performance.now();
      this.engine.renderAt(this.engine.elapsedMs);
      this.engine.noteFrameDuration(performance.now() - t0);
      if (++this.frameCount % 30 === 0) this.emitStatus();
      if (this.engine.isPlaying && this.raf === null) this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    this.engine.pause();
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
    this.engine.seek(0);
    this.play();
  }

  private handleVisibility(): void {
    if (document.hidden) this.stopLoop();
    else this.startIfReady();
  }

  private emitStatus(): void {
    if (!this.onStatus) return;
    const e = this.engine;
    const t = e.elapsedMs;
    const unit = e.units.length && e.config
      ? e.units[Math.min(e.units.length - 1, Math.floor(t / Math.max(1,
        e.config.playback.enterMs + e.config.playback.holdMs + e.config.playback.exitMs)) % e.units.length)]?.text ?? ""
      : "";
    this.onStatus({ quality: e.quality.level, font: e.fontStatus.status + " (" + e.fontStatus.fontId + ")",
      note: e.autoFallbackNote, unit, layout: e.layout });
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
