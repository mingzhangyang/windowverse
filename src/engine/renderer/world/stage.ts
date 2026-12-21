// U26f · The world-space renderer as a stage the engine can draw into.
//
// The production engine keeps its own city, schedule and frames for the
// stage's frame shape. The world city is the same letter in the blueprint's
// landscape composition, so this stage loads it in a second engine (never
// drawn by itself) and renders that engine's frames through the world camera
// track. The result is copied onto the player's 2D canvas, exactly like the
// production WebGL2 backend. Loaded lazily; see ./support.
import { CityLightEngineImpl } from "../../engine";
import { blueprintFor } from "../../city/blueprints";
import type { Schedule } from "../../animation/schedule";
import { aspectRatioValue, type ShowConfig } from "../../config/showConfig";
import { createRenderer, type WorldRenderer } from "./renderer";
import { slidePage } from "./slide";
import { disableWorld } from "./support";
import { createTrack, scriptFrom, type Track } from "./track";
import { buildWorld, worldConfig } from "./world";

/** Largest drawing buffer; bigger stages are drawn at this size and scaled up. */
export const WORLD_MAX_PIXELS = 3840 * 2160;

/** The drawing buffer for a stage of w × h pixels. */
export function bufferSize(w: number, h: number): [number, number] {
  const scale = Math.min(1, Math.sqrt(WORLD_MAX_PIXELS / (w * h)));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

/** The stage size must hold this long before the renderer is rebuilt for it. */
export const RESIZE_SETTLE_MS = 150;

export interface WorldStageOptions {
  /** called once after a resize settles, to draw the frame again */
  redraw?: () => void;
  /** milliseconds clock (tests) */
  now?: () => number;
  config: ShowConfig;
  /** the production engine's timeline, which the world show must equal */
  schedule: Schedule;
  durationMs: number;
  looping: boolean;
}

export interface WorldStage {
  /** Draw the show at `ms` onto a 2D canvas; false when the caller should
   *  draw this frame itself (still loading, context lost, show mismatch). */
  draw(ms: number, reducedMotion: boolean, ctx: CanvasRenderingContext2D, width: number, height: number): boolean;
  /** why this stage can never draw, once known */
  readonly unavailable: string | null;
  /** Resolves true once the world show for this motion preference is loaded
   *  and the stage can draw, false when it never will. */
  ready(reducedMotion: boolean): Promise<boolean>;
  /** how many times the GL renderer has been (re)built */
  readonly rebuilds: number;
  destroy(): void;
}

interface Entry { engine: CityLightEngineImpl; track: Track }

export function createWorldStage(o: WorldStageOptions): WorldStage {
  const entrance = aspectRatioValue(o.config.aspectRatio) < 1 ? slidePage : undefined;
  const entries = new Map<boolean, Entry>();
  const pending = new Set<boolean>();
  let unavailable: string | null = null;
  let destroyed = false;
  let canvas: HTMLCanvasElement | null = null;
  let renderer: WorldRenderer | null = null;
  let drawn: Entry | null = null;
  let lost = false;
  let rebuilds = 0;
  const now = o.now ?? (() => performance.now());
  let wanted = "";
  let changedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** `page`: the GPU path itself is broken, so no show on this page will do better. */
  function fail(reason: string, page = true): void {
    if (unavailable) return;
    unavailable = reason;
    if (page) disableWorld(reason);
    release();
  }
  function release(): void {
    clearTimeout(timer);
    renderer?.destroy();
    renderer = null;
    canvas = null;
    drawn = null;
    for (const e of entries.values()) e.engine.destroy();
    entries.clear();
  }
  /** The same letter in the world city, for one motion preference. */
  function load(reduced: boolean): void {
    if (pending.has(reduced) || entries.has(reduced) || unavailable) return;
    pending.add(reduced);
    const engine = new CityLightEngineImpl(undefined, true);
    engine.lowMotion = reduced;
    engine.load(worldConfig(o.config), o.schedule).then(() => {
      pending.delete(reduced);
      if (destroyed || unavailable) { engine.destroy(); return; }
      // Equal total durations alone do not guarantee the same page at a seek.
      const pages = engine.schedule!.segments;
      const samePages = pages.length === o.schedule.segments.length && pages.every((page, i) => {
        const source = o.schedule.segments[i]!;
        return page.sceneIndex === source.sceneIndex && page.text === source.text && page.kind === source.kind
          && page.startMs === source.startMs && page.endMs === source.endMs;
      });
      if (!engine.city?.blueprint || !samePages || Math.abs(engine.durationMs - o.durationMs) > 1 || engine.looping !== o.looping) {
        // The stage's own frame shape paged or timed the letter differently.
        fail(`its timeline differs from this frame shape's (${Math.round(engine.durationMs)} ms against ${Math.round(o.durationMs)} ms)`, false);
        engine.destroy();
        wake();
        return;
      }
      entries.set(reduced, { engine, track: createTrack(buildWorld(engine.city), scriptFrom(engine, blueprintFor(o.config.city.layout))) });
      wake();
    }, (e: unknown) => {
      pending.delete(reduced);
      engine.destroy();
      fail(`the world show failed to load (${e instanceof Error ? e.message : String(e)})`);
      wake();
    });
  }
  const waiters = new Set<() => void>();
  const wake = () => { for (const w of [...waiters]) w(); };
  function build(w: number, h: number): boolean {
    renderer?.destroy();
    renderer = null;
    drawn = null;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; renderer?.destroy(); renderer = null; drawn = null; });
      canvas.addEventListener("webglcontextrestored", () => { lost = false; });
    }
    [canvas.width, canvas.height] = bufferSize(w, h);
    try {
      renderer = createRenderer(canvas);
      rebuilds++;
      return true;
    } catch (e) {
      fail(`the context could not start (${e instanceof Error ? e.message : String(e)})`);
      return false;
    }
  }

  return {
    get unavailable() { return unavailable; },
    get rebuilds() { return rebuilds; },
    ready(reduced) {
      return new Promise<boolean>((resolve) => {
        const check = () => {
          if (destroyed || unavailable) { waiters.delete(check); resolve(false); return; }
          if (entries.has(reduced)) { waiters.delete(check); resolve(true); return; }
          load(reduced);
        };
        waiters.add(check);
        check();
      });
    },
    draw(ms, reduced, ctx, w, h) {
      if (destroyed || unavailable || lost || !w || !h) return false;
      const entry = entries.get(reduced);
      if (!entry) { load(reduced); return false; }
      const [bw, bh] = bufferSize(w, h);
      const key = `${w}x${h}`;
      const t = now();
      if (key !== wanted) { wanted = key; changedAt = t; }
      if (!renderer || !canvas || canvas.width !== bw || canvas.height !== bh) {
        // A drag through many sizes would rebuild at every one: while the
        // size is still changing the caller draws the frame, and it is asked
        // to draw again once the size has held for RESIZE_SETTLE_MS.
        if (renderer && t - changedAt < RESIZE_SETTLE_MS) {
          clearTimeout(timer);
          timer = setTimeout(() => { if (!destroyed) o.redraw?.(); }, RESIZE_SETTLE_MS - (t - changedAt) + 1);
          return false;
        }
        if (!build(w, h)) return false;
      }
      if (!renderer || !canvas) return false;
      try {
        if (drawn !== entry) { renderer.setCity(entry.engine.city!); drawn = entry; }
        renderer.draw(entry.engine.frameAt(ms, entrance).frame, ms, entry.track, reduced, entry.engine.effectiveWeather);
      } catch (e) {
        if (lost || canvas.getContext("webgl2")?.isContextLost()) return false;
        fail(`a frame failed (${e instanceof Error ? e.message : String(e)})`);
        return false;
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (canvas.width !== w || canvas.height !== h) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; }
      ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h);
      ctx.restore();
      return true;
    },
    destroy() {
      destroyed = true;
      release();
      wake();
    },
  };
}
