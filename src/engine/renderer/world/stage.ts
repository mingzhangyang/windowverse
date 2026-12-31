// U26f · The world-space renderer as a stage the engine can draw into.
//
// The production engine keeps its own city, schedule and frames for the
// stage's frame shape. The world city is the same letter in the blueprint's
// landscape composition, so this stage loads it in a second engine (never
// drawn by itself) and renders that engine's frames through the world camera
// track. The result is copied onto the player's 2D canvas, exactly like the
// production WebGL2 backend. The GL renderer itself is shared by the page
// (./gpu). Loaded lazily; see ./support.
import { CityLightEngineImpl } from "../../engine";
import { blueprintFor } from "../../city/blueprints";
import { GOLD_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT, WINTER_LAYOUT } from "../../city/city";
import type { Schedule } from "../../animation/schedule";
import { aspectRatioValue, type ShowConfig } from "../../config/showConfig";
import { GlSlowFrameGuard } from "../gl/glSupport";
import type { FrameResult } from "../renderer";
import { currentGpu, gpuBuilds, gpuFailed, releaseGpu, retainGpu, startGpu } from "./gpu";
import { Pacer, scalesFor } from "./pacer";
import { builtColumns, slidePage } from "./slide";
import { worldDisabledReason, worldExplicit, worldFramesTooSlow } from "./support";
import { createTrack, scriptFrom, type Track } from "./track";
import { buildWorld, worldConfig, type World } from "./world";

/** Largest drawing buffer; bigger stages are drawn at this size and scaled up. */
export const WORLD_MAX_PIXELS = 3840 * 2160;

/** The drawing buffer for a stage of w × h pixels at `scale` of its size. */
export function bufferSize(w: number, h: number, scale = 1): [number, number] {
  const k = scale * Math.min(1, Math.sqrt(WORLD_MAX_PIXELS / (w * h)));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Compile the shaders ahead of the first show (the font loads meanwhile). */
export { startGpu as prepareGpu };

export interface WorldStageOptions {
  /** a frame the stage had to refuse can be drawn now */
  redraw?: () => void;
  config: ShowConfig;
  /** the production engine's timeline, which the world show must equal */
  schedule: Schedule;
  durationMs: number;
  looping: boolean;
  /** steps below full resolution to start at (a constrained device) */
  startStep?: number;
  /** the stage's size in pixels, to choose the resolution before the show */
  size?: () => [number, number];
}

export interface WorldStage {
  /** Draw the show at `ms` onto a 2D canvas; false when the caller should
   *  draw this frame itself (still loading, context lost, show mismatch). */
  draw(ms: number, reducedMotion: boolean, ctx: CanvasRenderingContext2D, width: number, height: number): boolean;
  /** Could `draw` draw a frame now? */
  canDraw(reducedMotion: boolean): boolean;
  /** Where the text is in the frame while the letter plays, as fractions of
   *  it from the top left; null until the show is loaded. */
  extent(reducedMotion: boolean): { top: number; bottom: number; left: number; right: number } | null;
  /** the last frame drawn */
  readonly frame: FrameResult | null;
  /** why this stage can never draw, once known */
  readonly unavailable: string | null;
  /** Resolves true once the world show for this motion preference is loaded
   *  and the stage can draw, false when it never will. */
  ready(reducedMotion: boolean): Promise<boolean>;
  /** how many times the page has built the GL renderer */
  readonly rebuilds: number;
  /** The resolution step in use as a quality tier, 0 (full) to 2. */
  readonly tier: 0 | 1 | 2;
  /** Fix the resolution to a tier; null adapts it to the GPU. */
  pin: 0 | 1 | 2 | null;
  /** the GPU's time for a recent frame, 0 while unknown */
  readonly gpuMs: number;
  /** Feed the main thread's time for the frame just played. "struggling":
   *  slow with nothing left to give; "leave": it stayed that way. */
  note(cpuMs: number): "ok" | "struggling" | "leave";
  destroy(): void;
}

interface Entry {
  engine: CityLightEngineImpl; world: World; track: Track;
  /** how a page comes in, in a portrait frame */
  entrance: Parameters<CityLightEngineImpl["frameAt"]>[1];
}

export function createWorldStage(o: WorldStageOptions): WorldStage {
  const portrait = aspectRatioValue(o.config.aspectRatio) < 1;
  const entries = new Map<boolean, Entry>();
  const loads = new Map<boolean, Promise<void>>();
  const pacer = new Pacer(o.startStep);
  const slow = new GlSlowFrameGuard();
  let failure: string | null = null;
  let destroyed = false, refused = false;
  let frame: FrameResult | null = null;
  const user = {};
  const redraw = () => { if (refused && !destroyed) { refused = false; o.redraw?.(); } };
  retainGpu(user, redraw);

  const unavailable = () => failure ?? worldDisabledReason();
  function release(): void {
    for (const e of entries.values()) e.engine.destroy();
    entries.clear();
    releaseGpu(user);
  }
  function fail(reason: string): void {
    if (failure || destroyed) return;
    failure = reason;
    release();
  }
  /** Does this engine play the player's own timeline, page for page? */
  function follows(engine: CityLightEngineImpl): boolean {
    const pages = engine.schedule!.segments;
    return !!engine.city?.blueprint && pages.length === o.schedule.segments.length && pages.every((page, i) => {
      const source = o.schedule.segments[i]!;
      return page.sceneIndex === source.sceneIndex && page.text === source.text && page.kind === source.kind
        && page.startMs === source.startMs && page.endMs === source.endMs;
    }) && Math.abs(engine.durationMs - o.durationMs) <= 1 && engine.looping === o.looping;
  }
  /** The writing one window wide: 鎏金水岸 as the residential waterfront, and
   *  since 2026-12-29 the five others in their own materials (docs/VISUAL-ROADMAP.md
   *  lists them). `?materials=0` shows those five as they were before, and with
   *  `&strokes=1` their old look with the new strokes.
   *  Null keeps the show as loaded, as do letters with words in the sky:
   *  those need the original roofs, on every page of the show. */
  async function dressed(plain: CityLightEngineImpl): Promise<{ engine: CityLightEngineImpl; world: World } | null> {
    const { layout } = o.config.city, gold = layout === GOLD_LAYOUT, query = new URLSearchParams(globalThis.location?.search);
    const own = query.get("materials") !== "0" && [WINTER_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT].indexOf(layout) + 1;
    if (!gold && !own && query.get("strokes") !== "1" || plain.units.some((u) => u.firework)) return null;
    const kit = await (gold ? import("./waterfront/kit") : !own ? import("./strokes/kit")
      : own < 2 ? import("./winter/kit") : own < 3 ? import("./port/kit") : own < 4 ? import("./lakeside/kit") : own < 5 ? import("./plaza/kit") : import("./still/kit"));
    const build = (e: CityLightEngineImpl) => kit.dress(e.city!, e.units, scriptFrom(e).pane, e);
    const cfg = worldConfig(o.config), glyphs = await kit.pixelGlyphs(cfg, gold ? undefined : (g) => plain.drawnGlyph(g)?.snapshot);
    if (glyphs) {
      const engine = new CityLightEngineImpl(undefined, true);
      engine.lowMotion = plain.lowMotion;
      engine.glyphs = glyphs;
      try {
        await engine.load({ ...cfg, typography: { ...cfg.typography, matrixSize: kit.PIXEL_MATRIX } }, o.schedule);
        if (follows(engine)) return { engine, world: build(engine) };
      } catch { /* keep the letter's own glyphs */ }
      engine.destroy();
    }
    return gold ? { engine: plain, world: build(plain) } : null;
  }
  /** The same letter in the world city, for one motion preference. */
  async function show(reduced: boolean): Promise<void> {
    let engine = new CityLightEngineImpl(undefined, true);
    engine.lowMotion = reduced;
    try {
      await engine.load(worldConfig(o.config), o.schedule);
      if (destroyed || failure) { engine.destroy(); return; }
      // Equal total durations alone do not guarantee the same page at a seek.
      if (!follows(engine)) {
        // The stage's own frame shape paged or timed the letter differently.
        throw Error(`its timeline differs from this frame shape's (${Math.round(engine.durationMs)} ms against ${Math.round(o.durationMs)} ms)`);
      }
      let world: World | undefined;
      const own = await dressed(engine).catch(() => null);
      if (destroyed || failure) { own?.engine.destroy(); engine.destroy(); return; }
      if (own) {
        if (own.engine !== engine) engine.destroy();
        ({ engine, world } = own);
      }
      world ??= buildWorld(engine.city!);
      const built = builtColumns(world);
      entries.set(reduced, {
        engine, world, track: createTrack(world, scriptFrom(engine, blueprintFor(o.config.city.layout))),
        entrance: portrait ? (city, map, progress) => slidePage(city, map, progress, built) : undefined,
      });
    } catch (e) {
      // Another letter, or another frame shape, may still fit.
      engine.destroy();
      fail(e instanceof Error ? e.message : String(e));
    }
  }
  function load(reduced: boolean): Promise<void> {
    let p = loads.get(reduced);
    if (!p) loads.set(reduced, p = show(reduced));
    return p;
  }

  type Ready = NonNullable<ReturnType<typeof currentGpu>>;
  /** Upload the entry's city, unless it is the one there. */
  function place(gpu: Ready, entry: Entry): void {
    if (gpu.scene === entry) return;
    gpu.renderer.setCity(entry.engine.city!, entry.world);
    gpu.renderer.expect(entry.engine.units.some((u) => u.firework), entry.engine.effectiveWeather.kind);
    gpu.scene = entry;
  }
  function paint(gpu: Ready, entry: Entry, ms: number, reduced: boolean): FrameResult {
    const next = entry.engine.frameAt(ms, entry.entrance).frame;
    gpu.renderer.draw(next, ms, entry.track, reduced, entry.engine.effectiveWeather, o.config.lighting.glow);
    return next;
  }

  return {
    extent(reduced) { return entries.get(reduced)?.track.extent(aspectRatioValue(o.config.aspectRatio)) ?? null; },
    get frame() { return frame; },
    get unavailable() { return unavailable(); },
    get rebuilds() { return gpuBuilds(); },
    get gpuMs() { return currentGpu()?.clock?.ms ?? 0; },
    get tier() { return Math.min(2, pacer.step) as 0 | 1 | 2; },
    pin: null,
    canDraw(reduced) { return !destroyed && !unavailable() && entries.has(reduced) && !!currentGpu(); },
    async ready(reduced) {
      const [up] = await Promise.all([startGpu(), load(reduced)]);
      const entry = entries.get(reduced), gpu = up && entry && !destroyed ? currentGpu() : null;
      if (gpu) {
        const { renderer } = gpu, { skin } = entry!.world;
        await renderer.warm(skin);
        // Another show may have taken the renderer meanwhile: `draw` checks.
        try {
          const at = (ms: number) => { place(gpu, entry!); paint(gpu, entry!, ms, reduced); };
          const size = worldExplicit() ? undefined : o.size?.(), page = o.schedule.segments[0]!;
          if (!destroyed && !unavailable()) pacer.expect(await renderer.rehearse(skin, () => at(0), size && (() => {
            renderer.resize(...bufferSize(...size));
            at(entry!.engine.openingMs + page.enterMs + page.holdMs / 2);
          })));
        } catch { /* the first real frame reports it */ }
      }
      return up && !destroyed && !unavailable() && entries.has(reduced);
    },
    draw(ms, reduced, ctx, w, h) {
      if (destroyed || unavailable() || !w || !h) return false;
      const entry = entries.get(reduced), gpu = currentGpu();
      if (!entry || !gpu) {
        refused = true;
        // A lost context calls `redraw` itself once it is back.
        void this.ready(reduced).then(() => { if (this.canDraw(reduced) || unavailable()) redraw(); });
        // The motion preference changed: its show loads within a few frames,
        // so the picture stands still rather than changing renderer twice.
        return !!gpu && !!frame;
      }
      const { canvas, renderer, clock } = gpu;
      const scale = worldExplicit() ? 1 : this.pin === null ? pacer.scale(w, h)
        : scalesFor(Math.min(w, h))[this.pin] ?? scalesFor(Math.min(w, h)).at(-1)!;
      const [bw, bh] = bufferSize(w, h, scale);
      try {
        renderer.resize(bw, bh);
        place(gpu, entry);
        clock?.begin();
        frame = paint(gpu, entry, ms, reduced);
        clock?.end();
      } catch (e) {
        if (gpu.lost || renderer.gl.isContextLost()) { refused = true; return false; }
        gpuFailed(`a frame failed (${e instanceof Error ? e.message : String(e)})`);
        return false;
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (bw !== w || bh !== h) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; }
      ctx.drawImage(canvas, 0, 0, bw, bh, 0, 0, w, h);
      ctx.restore();
      return true;
    },
    note(cpuMs) {
      if (worldExplicit()) return "ok";
      const gpuMs = this.gpuMs, adaptive = this.pin === null;
      if (adaptive) pacer.note(gpuMs, !!frame && (frame.textCount > 0 || !!frame.firework));
      // Fewer pixels cannot help a frame that the main thread holds up.
      const spent = !adaptive || pacer.lowest || cpuMs >= gpuMs;
      const leave = worldFramesTooSlow(slow, Math.max(cpuMs, gpuMs), spent);
      return leave ? "leave" : slow.slowFrames > 60 ? "struggling" : "ok";
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      release();
    },
  };
}
