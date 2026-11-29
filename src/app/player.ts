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

/**
 * rAF player harness (NOT the M4 editor): owns the clock loop, DPR-aware
 * canvas sizing, visibility pause/resume with timeline sync, and adaptive
 * quality feedback. All show state lives in the engine.
 */
export class Player {
  readonly engine: CityLightEngineImpl;
  private raf: number | null = null;
  private running = false;
  private resumeOnVisible = false;
  private frameCount = 0;
  private onStatus: ((s: PlayerStatus) => void) | undefined;
  private boundResize = (): void => this.fit();
  private boundVisibility = (): void => this.handleVisibility();

  constructor(
    private canvas: HTMLCanvasElement,
    opts: { onStatus?: (s: PlayerStatus) => void } = {},
  ) {
    this.onStatus = opts.onStatus;
    this.engine = new CityLightEngineImpl(canvas as any);
    window.addEventListener("resize", this.boundResize);
    document.addEventListener("visibilitychange", this.boundVisibility);
  }

  async load(cfg: ShowConfig): Promise<void> {
    this.fit();
    await this.engine.load(cfg);
    this.engine.renderAt(this.engine.elapsedMs);
    this.emitStatus();
  }

  fit(): void {
    const cssW = this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 960;
    const cssH = Math.round((cssW * 9) / 16);
    const fit = fitCanvasSize(cssW, cssH, window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== fit.width || this.canvas.height !== fit.height) {
      this.engine.resize(fit.width, fit.height);
    }
  }

  play(): void {
    if (this.running) return;
    this.running = true;
    this.engine.play();
    const loop = (): void => {
      if (!this.running) return;
      const t0 = performance.now();
      this.engine.renderAt(this.engine.elapsedMs);
      const dt = performance.now() - t0;
      this.engine.noteFrameDuration(dt);
      this.frameCount++;
      if (this.frameCount % 30 === 0) this.emitStatus();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  pause(): void {
    this.running = false;
    this.engine.pause();
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.emitStatus();
  }

  replay(): void {
    this.pause();
    this.engine.seek(0);
    this.play();
  }

  private handleVisibility(): void {
    if (document.hidden) {
      if (this.running) {
        this.resumeOnVisible = true;
        this.pause(); // engine.pause freezes elapsed — timeline stays in sync
      }
    } else if (this.resumeOnVisible) {
      this.resumeOnVisible = false;
      this.play();
    }
  }

  private emitStatus(): void {
    if (!this.onStatus) return;
    const e = this.engine;
    const t = e.elapsedMs;
    const unit =
      e.units.length && e.config
        ? e.units[
            Math.min(
              e.units.length - 1,
              Math.floor(
                t /
                  Math.max(
                    1,
                    e.config.playback.enterMs + e.config.playback.holdMs + e.config.playback.exitMs,
                  ),
              ) % e.units.length,
            )
          ]?.text ?? ""
        : "";
    this.onStatus({
      quality: e.quality.level,
      font: `${e.fontStatus.status} (${e.fontStatus.fontId})`,
      note: e.autoFallbackNote,
      unit,
      layout: e.layout,
    });
  }

  destroy(): void {
    this.pause();
    window.removeEventListener("resize", this.boundResize);
    document.removeEventListener("visibilitychange", this.boundVisibility);
    this.engine.destroy();
  }
}
