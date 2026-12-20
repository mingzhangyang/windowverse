// U26c · Device bench for the Midnight Gold paths.
//
// U19e's ?bench measures the production renderers in every theme. U26c has
// to compare them with the two experiments on one device: Canvas 2D,
// production WebGL2, the U26 2.5D layers and the U26d Three.js city, at the
// same seed, show time, camera and drawing-buffer size. Each run plays one
// path full-window and records, as U19e does:
//   - interval: the time between animation frames, what the viewer gets;
//   - cpu: the time spent producing a frame (frameAt and draw submission);
//   - gpu: the timer query, or the fence lower bound, when there is one.
// U26e (鎏金水岸) joined later with its own production reference on the
// same blueprint city; `?cost=quay` splits its pipeline as `?cost=1` does
// for U26d. U26f (世界城市) builds that city in world space and uses the
// same reference; `?cost=world` applies U26e's switches to it.
// It also measures pane contrast on this GPU, recovery from a lost context
// and repeated scene switches. Results stay on the page and in
// window.__u26c; nothing is sent anywhere.
import { percentile } from "../../src/app/bench";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl, messageClearance } from "../../src/engine/engine";
import { layerTransform } from "../../src/engine/renderer/camera";
import { glBackendModule, glDisabledReason, prepareGl, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { pollTimerQueries } from "../../src/engine/renderer/gl/timerQueries";
import { fitCanvasSize, PARALLAX, STAGE_DPR_CAP } from "../../src/engine/renderer/renderer";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { messagePanePairs, paneContrast, type RgbaFrame } from "../../tests/e2e/paneContrast";
import { createCity, defaults } from "../u26-cinematic-city/city";
import { makeRenderer, type Costs } from "../u26d-city-3d/renderer";
import { createRenderer as createQuay, type Costs as QuayCosts } from "../u26e-golden-quay/renderer";
import { createRenderer as createWorld, type Costs as WorldCosts } from "../../src/engine/renderer/world/renderer";
import { loseAndRestore, trackGlObjects, type GlObjectCounts } from "./guards";
import { guardRun } from "./runValidity";
import { createBenchPlan, QUAY_VARIANTS, VARIANTS, WORLD_VARIANTS, type PathId, type Shot, type SizeId, type Variant } from "./plan";

type Stat = { p50: number; p95: number };

const LABEL: Record<PathId, string> = {
  canvas: "Canvas 2D", webgl: "生产 WebGL2", layers: "U26 · 2.5D", three: "U26d · 3D",
  webglQuay: "生产 WebGL2 · 水岸", quay: "U26e · 3D", world: "U26f · 世界城市",
};
/** The backend each production path must draw with for its numbers and
 *  still to count; the two experiments have no fallback. */
const EXPECTED: Record<PathId, string | null> = { canvas: "canvas2d", webgl: "webgl2", layers: null, three: null, webglQuay: "webgl2", quay: null, world: null };
const THEME = "midnight-gold";
const WARM_MS = 600;
const STILL_MS = 4000;

const params = new URLSearchParams(location.search);
const RUN_MS = Number(params.get("run")) || 6000;
const plan = createBenchPlan(params);
const COST_MODE = plan.mode === "cost";

export interface Run {
  path: PathId; shot: Shot; size: SizeId; canvas: [number, number];
  backend: string; frames: number; fps: number;
  interval: Stat; cpu: Stat; gpu: Stat | null;
  /** Draw plus a one-pixel readback, which waits for the GPU to finish the
   *  frame: a whole-frame cost that needs no timer query, outside vsync.
   *  Includes the readback round trip, so compare it only within a device. */
  sync?: Stat;
  /** Render targets and buffers by format, for the two experiments. */
  estimatedMiB: number | null;
  /** The page was hidden at some point, so the run is not valid. */
  interrupted: boolean;
  /** Cost mode: which parts of the U26d or U26e pipeline were on. */
  variant?: string;
  /** Cost mode: mean luma (0–255) of the front still, so a variant that
   *  stopped drawing cannot pass for a cheap one. */
  luma?: number;
}
export interface Cycle {
  cycle: number; scene: "A" | "B"; buildMs: number; glError: number; heapMiB: number | null;
  /** This scene's own footprint (three.js counters of a fresh renderer, or buffer bytes). */
  resources: unknown;
  /** GL objects alive on the shared context while the scene is up, and after it was disposed. */
  live: GlObjectCounts; leftover: GlObjectCounts;
}
export interface Report {
  version: "u26c-bench/1";
  mode: "devices" | "cost";
  /** Cost mode: the experiment being split, U26d (`three`), U26e (`quay`) or U26f (`world`). */
  costPath?: "three" | "quay" | "world";
  url: string; userAgent: string; gpu: string; timerQuery: boolean;
  dpr: number; css: [number, number]; screen: [number, number];
  sizes: Partial<Record<SizeId, [number, number]>>;
  runMs: number; font: string; glDisabled: string | null;
  runs: Run[];
  panes: Partial<Record<PathId, { mean: number; coverage: number; count: number }>>;
  contextLoss: Partial<Record<PathId, { identical: boolean; glError: number } | null>>;
  switching: Partial<Record<PathId, Cycle[]>>;
  errors: string[];
}

const round = (v: number): number => Math.round(v * 10) / 10;
const stats = (s: number[]): Stat => ({ p50: round(percentile(s, 50)), p95: round(percentile(s, 95)) });
const nextFrame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));
/** Chrome's JS heap. The local runner exposes gc() so the reading does not
 *  include garbage; on phones it is only a trend. */
const heapMiB = (): number | null => {
  (globalThis as unknown as { gc?: () => void }).gc?.();
  const used = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  return used === undefined ? null : round(used / 2 ** 20);
};

/** GPU time of a frame on a context the bench owns, read like the
 *  production backend: the last timer query result when the browser has
 *  the extension, or how long the previous frame's fence was still
 *  pending when the next frame began, whichever is larger. */
class GpuClock {
  private readonly timer: any;
  private queries: WebGLQuery[] = [];
  private fence: WebGLSync | null = null;
  private fenceAt = 0;
  private active = false;
  private timed: number | null = null;
  epoch = 0;
  ms = 0;
  constructor(private readonly gl: WebGL2RenderingContext) {
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  }
  begin(): void {
    this.poll();
    this.active = false;
    if (!this.timer || this.queries.length > 3) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q);
    this.queries.push(q);
    this.active = true;
  }
  end(): void {
    const gl = this.gl;
    if (this.active) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    this.active = false;
    if (this.fence) gl.deleteSync(this.fence);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.fenceAt = performance.now();
    gl.flush();
  }
  private poll(): void {
    const gl = this.gl;
    let busy = 0;
    if (this.fence) {
      if (gl.clientWaitSync(this.fence, 0, 0) === gl.TIMEOUT_EXPIRED) busy = performance.now() - this.fenceAt;
      gl.deleteSync(this.fence);
      this.fence = null;
    }
    if (this.pollTimingValidity()) busy = 0;
    this.ms = Math.max(this.timed ?? 0, busy);
  }
  /** Poll timer validity without consuming the frame pacing fence. */
  pollTimingValidity(): boolean {
    if (!this.timer) return false;
    const result = pollTimerQueries(this.gl, this.timer, this.queries, this.timed);
    this.timed = result.ms;
    if (result.disjoint) {
      this.epoch++;
      this.ms = 0;
    }
    return result.disjoint;
  }
  dispose(): void {
    for (const q of this.queries) this.gl.deleteQuery(q);
    this.queries = [];
    if (this.fence) this.gl.deleteSync(this.fence);
    this.fence = null;
  }
}

// Memory by format. Browsers do not report video memory, so these are the
// sizes of the render targets and buffers each experiment allocates.
const mip = (w: number, h: number, levels: number, bpp: number): number => {
  let bytes = 0;
  for (let i = 0; i < levels; i++) bytes += Math.max(1, w >> i) * Math.max(1, h >> i) * bpp;
  return bytes;
};
const fullMip = (w: number, h: number, bpp: number): number => mip(w, h, Math.floor(Math.log2(Math.max(w, h))) + 1, bpp);
/** U26: five-level RGBA8 scene texture, 4× MSAA colour and 16-bit depth,
 *  the 1536×768 layer atlas with mipmaps, and the instance buffers. */
const layersBytes = (w: number, h: number, buffers: number): number =>
  mip(w, h, 5, 4) + w * h * (4 + 2) * 4 + fullMip(1536, 768, 4) + buffers;
/** U26d: the MSAA scene target and its mipmapped resolve, the half-size
 *  reflection target, and the 256 px environment cube. Geometry and
 *  instance buffers are not included. */
function threeBytes(w: number, h: number, hdr: boolean, samples: number, mips = true): number {
  const bpp = hdr ? 8 : 4;
  const scene = (samples > 0 ? w * h * (bpp + 4) * samples : w * h * 4) + (mips ? fullMip(w, h, bpp) : w * h * bpp);
  const mirror = Math.round(w / 2) * Math.round(h / 2) * (bpp + 4);
  const probe = 6 * fullMip(256, 256, bpp) + 256 * 256 * 4;
  return scene + mirror + probe;
}

// ------------------------------------------------------------------ page
const main = document.querySelector("main")!;
const panel = document.querySelector("aside")!;
const statusLine = panel.querySelector("p")!;
const output = panel.querySelector("pre")!;
const actions = panel.querySelector("nav")!;

function stage(w: number, h: number): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  main.replaceChildren(canvas);
  return canvas;
}
/** The 720p front still of each path, 4 s in, as the pane check saw it. */
const stills: Partial<Record<PathId, Blob>> = {};
const stillJobs: Promise<void>[] = [];
function readFrame(canvas: HTMLCanvasElement, keep?: PathId, validate?: () => void): RgbaFrame {
  const copy = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });
  const ctx = copy.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0);
  const frame = { w: copy.width, h: copy.height, d: ctx.getImageData(0, 0, copy.width, copy.height).data };
  validate?.();
  if (keep) {
    stillJobs.push(new Promise((resolve) => copy.toBlob((blob) => {
      if (blob) stills[keep] = blob;
      resolve();
    }, "image/png")));
  }
  return frame;
}
function hash(frame: RgbaFrame): string {
  let h = 2166136261;
  for (let i = 0; i < frame.d.length; i++) h = Math.imul(h ^ frame.d[i]!, 16777619);
  return (h >>> 0).toString(16);
}
/** The largest 16:9 box in the window at the player's own density. */
function nativeSize(): [number, number] {
  const w = Math.min(innerWidth, innerHeight * 16 / 9);
  const fit = fitCanvasSize(w, w * 9 / 16, devicePixelRatio || 1, STAGE_DPR_CAP);
  return [fit.width, fit.height];
}
function probeGpu(): { gpu: string; timerQuery: boolean } {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return { gpu: "no WebGL2", timerQuery: false };
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const timerQuery = !!gl.getExtension("EXT_disjoint_timer_query_webgl2");
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return { gpu, timerQuery };
}

// ------------------------------------------------------------- subjects
function showConfig(camera: "fixed" | "pan", seedOffset = 0, quay = false) {
  const config = createDefaultShowConfig();
  config.theme = THEME;
  config.seed += seedOffset;
  config.scenes = [{ text: "我想你了" }];
  config.camera.mode = camera;
  Object.assign(config.playback, { mode: "whole", enter: "fade-in", hold: "static", exit: "fade" });
  // U26e's own page: the 鎏金水岸 blueprint, lit through its 15 s flight.
  if (quay) {
    config.city.layout = GOLD_LAYOUT;
    Object.assign(config.playback, { holdMs: 11500, loop: false });
  }
  return config;
}
const engines = {
  fixed: new CityLightEngineImpl(undefined, true),
  motion: new CityLightEngineImpl(undefined, true),
  /** Seed + 1, the other scene of the switching test. */
  other: new CityLightEngineImpl(undefined, true),
  /** U26e's city, and seed + 1 of it for the switching test. */
  quay: new CityLightEngineImpl(undefined, true),
  quayOther: new CityLightEngineImpl(undefined, true),
};
/** Both shots cover show time 2.5–7.5 s: the letter lights and holds. */
const showAt = (u: number): number => 2500 + 5000 * u;

interface Subject {
  canvas: HTMLCanvasElement;
  gl?: WebGL2RenderingContext;
  /** Draw this run's shot at progress u ∈ [0, 1]. */
  draw(u: number): void;
  /** Draw the fixed front shot at show time t. */
  still(t: number): void;
  gpuMs(): number;
  gpuEpoch?(): number;
  pollGpuTiming?(): void;
  contextLost?(): boolean;
  backend(): string;
  estimatedBytes?(): number;
  /** Screen rectangles of the panes in the fixed front shot, for an
   *  experiment that does not use the 2D scene geometry (U26f). */
  paneRects?(): Map<string, { x: number; y: number; w: number; h: number }>;
  /** Free GPU handles while the context is lost; rebuild after restore. */
  release?(): void;
  rebuild?(): void;
  destroy(): void;
}

async function production(path: "canvas" | "webgl" | "webglQuay", shot: Shot, w: number, h: number): Promise<Subject> {
  const kind = path === "canvas" ? "canvas" : "webgl";
  const preference = kind === "webgl" ? "webgl" : "canvas2d";
  setRendererPreference(preference);
  if (kind === "webgl" && !(await prepareGl(THEME))) throw Error(`生产 WebGL2 不可用（${glDisabledReason() ?? "原因未知"}），本轮跳过`);
  const canvas = stage(w, h);
  const engine = new CityLightEngineImpl(canvas, true);
  await engine.load(showConfig(shot === "fixed" ? "fixed" : "pan", 0, path === "webglQuay"));
  // The adaptive scaler stays pinned at the highest quality, as in U19e.
  const render = (t: number): void => {
    setRendererPreference(preference);
    engine.quality.level = 0;
    engine.renderAt(t);
    engine.quality.level = 0;
  };
  return {
    canvas, draw: (u) => render(showAt(u)), still: render,
    gpuMs: () => engine.gpuFrameMs, backend: () => engine.rendererBackend,
    gpuEpoch: () => kind === "webgl" ? (glBackendModule()?.gpuTimingEpoch() ?? 0) : 0,
    pollGpuTiming: () => engine.pollGpuTimingValidity(),
    contextLost: () => kind === "webgl" && (glBackendModule()?.gpuContextLost() ?? false),
    destroy: () => { engine.destroy(); canvas.remove(); },
  };
}

function layers(shot: Shot, w: number, h: number): Subject {
  const engine = shot === "fixed" ? engines.fixed : engines.motion;
  const canvas = stage(w, h);
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw Error("WebGL2 unavailable");
  const city = engine.city!;
  const geom = computeSceneGeometry(city, w, h, engine.theme);
  const clear = messageClearance(city, engine.units);
  let scene: ReturnType<typeof createCity> | null = createCity(gl, city, geom, clear);
  let clock = new GpuClock(gl);
  const render = (t: number): void => {
    const { frame } = engine.frameAt(t);
    const lens = layerTransform(engine.cameraAtTime(t), PARALLAX.display, w, h);
    clock.begin();
    scene!.draw(frame, lens, t, defaults);
    clock.end();
  };
  return {
    canvas, gl, draw: (u) => render(showAt(u)), still: render,
    gpuMs: () => clock.ms, gpuEpoch: () => clock.epoch, backend: () => "webgl2",
    pollGpuTiming: () => clock.pollTimingValidity(),
    estimatedBytes: () => layersBytes(w, h, scene?.bufferBytes ?? 0),
    release: () => { scene?.destroy(); scene = null; },
    rebuild: () => { scene = createCity(gl, city, geom, clear); clock = new GpuClock(gl); },
    destroy: () => {
      clock.dispose();
      scene?.destroy();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}

function three(shot: Shot, w: number, h: number, costs: Partial<Costs> = {}): Subject {
  const engine = engines.fixed;
  const canvas = stage(w, h);
  const city = engine.city!;
  // The district is calibrated in a 1280×720 gate at every canvas size.
  const geom = computeSceneGeometry(city, 1280, 720, engine.theme);
  const clear = messageClearance(city, engine.units);
  let world: ReturnType<typeof makeRenderer> | null = makeRenderer(canvas, city, geom, clear, costs);
  const gl = canvas.getContext("webgl2")!;
  let clock = new GpuClock(gl);
  const still = (t: number): void => {
    const { frame } = engine.frameAt(t);
    clock.begin();
    world!.draw(frame, t, "fixed");
    clock.end();
  };
  // The whole 15 s flight, retimed to the run like U26d's film mode.
  const fly = (u: number): void => {
    const ms = 15000 * u;
    const { frame } = engine.frameAt(ms < 7500 ? ms * .29 : 2175 + (ms - 7500) * .315);
    clock.begin();
    world!.draw(frame, ms, "film");
    clock.end();
  };
  return {
    canvas, gl, draw: shot === "fixed" ? (u) => still(showAt(u)) : fly, still,
    gpuMs: () => clock.ms, gpuEpoch: () => clock.epoch,
    pollGpuTiming: () => clock.pollTimingValidity(),
    backend: () => `webgl2 · three.js${world?.stats.hdr ? " · HDR" : ""}`,
    estimatedBytes: () => world ? threeBytes(w, h, world.stats.hdr, world.samples, costs.mips !== false) : 0,
    release: () => { world?.destroy(); world = null; },
    rebuild: () => { world = makeRenderer(canvas, city, geom, clear, costs); clock = new GpuClock(gl); },
    destroy: () => {
      clock.dispose();
      world?.destroy();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}

/** U26e at this canvas size, with its own blueprint geometry. Motion plays
 *  its whole 15 s flight in the run, show time following the camera as on
 *  its page. */
function quay(shot: Shot, w: number, h: number, costs: Partial<QuayCosts> = {}): Subject {
  const engine = engines.quay;
  const canvas = stage(w, h);
  const city = engine.city!;
  const geom = computeSceneGeometry(city, w, h, engine.theme);
  const make = (): ReturnType<typeof createQuay> => {
    const r = createQuay(canvas, costs);
    r.setCity(city, geom);
    return r;
  };
  let world: ReturnType<typeof createQuay> | null = make();
  const gl = world.gl;
  let clock = new GpuClock(gl);
  const render = (t: number, view: "fixed" | "film"): void => {
    const { frame } = engine.frameAt(t);
    clock.begin();
    world!.draw(frame, t, view);
    clock.end();
  };
  return {
    canvas, gl, draw: shot === "fixed" ? (u) => render(showAt(u), "fixed") : (u) => render(15000 * u, "film"),
    still: (t) => render(t, "fixed"),
    gpuMs: () => clock.ms, gpuEpoch: () => clock.epoch,
    pollGpuTiming: () => clock.pollTimingValidity(),
    backend: () => "webgl2 · U26e",
    estimatedBytes: () => world?.stats.targetBytes ?? 0,
    release: () => { world?.destroy(); world = null; },
    rebuild: () => { world = make(); clock = new GpuClock(gl); },
    destroy: () => {
      clock.dispose();
      world?.destroy();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}

/** U26f on the same engine and letter as U26e. The world city does not
 *  depend on the canvas: only its camera does. Motion plays the 15 s aerial
 *  shot in the run, show time following the camera. */
function world(shot: Shot, w: number, h: number, costs: Partial<WorldCosts> = {}): Subject {
  const engine = engines.quay;
  const canvas = stage(w, h);
  const city = engine.city!;
  const make = (): ReturnType<typeof createWorld> => {
    const r = createWorld(canvas, costs);
    r.setCity(city);
    return r;
  };
  let renderer: ReturnType<typeof createWorld> | null = make();
  const gl = renderer.gl;
  let clock = new GpuClock(gl);
  const render = (t: number, view: "fixed" | "film"): void => {
    const { frame } = engine.frameAt(t);
    clock.begin();
    renderer!.draw(frame, t, view);
    clock.end();
  };
  return {
    canvas, gl, draw: shot === "fixed" ? (u) => render(showAt(u), "fixed") : (u) => render(15000 * u, "film"),
    still: (t) => render(t, "fixed"),
    gpuMs: () => clock.ms, gpuEpoch: () => clock.epoch,
    pollGpuTiming: () => clock.pollTimingValidity(),
    backend: () => "webgl2 · U26f",
    estimatedBytes: () => renderer?.stats.targetBytes ?? 0,
    paneRects: () => renderer!.paneRects("fixed", STILL_MS),
    release: () => { renderer?.destroy(); renderer = null; },
    rebuild: () => { renderer = make(); clock = new GpuClock(gl); },
    destroy: () => {
      clock.dispose();
      renderer?.destroy();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}

function subject(path: PathId, shot: Shot, w: number, h: number, costs?: Variant["costs"]): Promise<Subject> | Subject {
  if (path === "canvas" || path === "webgl" || path === "webglQuay") return production(path, shot, w, h);
  if (path === "world") return world(shot, w, h, costs as Partial<WorldCosts>);
  if (path === "quay") return quay(shot, w, h, costs as Partial<QuayCosts>);
  return path === "layers" ? layers(shot, w, h) : three(shot, w, h, costs as Partial<Costs>);
}

// ---------------------------------------------------------- measurements
const SYNC_SAMPLES = 24;
/** Draw and read one pixel back, so the timing spans the GPU's work. Taken
 *  after the paced run, outside requestAnimationFrame, three warm-ups. */
function measureSync(s: Subject, guard: ReturnType<typeof guardRun>): Stat {
  const px = new Uint8Array(4);
  const ctx = s.gl ? null : s.canvas.getContext("2d");
  const read = (): void => {
    if (s.gl) s.gl.readPixels(0, 0, 1, 1, s.gl.RGBA, s.gl.UNSIGNED_BYTE, px);
    else ctx!.getImageData(0, 0, 1, 1);
  };
  const out: number[] = [];
  for (let i = -3; i < SYNC_SAMPLES; i++) {
    let ms = 0;
    guard.draw(() => { const t0 = performance.now(); s.draw(Math.max(0, i) / (SYNC_SAMPLES - 1)); read(); ms = performance.now() - t0; });
    if (i >= 0) out.push(ms);
  }
  return stats(out);
}

async function measure(s: Subject, guard: ReturnType<typeof guardRun>): Promise<Pick<Run, "frames" | "fps" | "interval" | "cpu" | "gpu" | "interrupted"> & { backends: string[] }> {
  const cpu: number[] = [], gpu: number[] = [], interval: number[] = [];
  /** Every backend that drew a frame, in order: production can fall back mid-run. */
  const backends: string[] = [];
  let interrupted = document.hidden;
  const hidden = (): void => { if (document.hidden) interrupted = true; };
  document.addEventListener("visibilitychange", hidden);
  try {
    guard.check();
    let last = await nextFrame();
    const start = last;
    for (;;) {
      const t = await nextFrame();
      const elapsed = t - start;
      let ms = 0;
      guard.draw(() => { const t0 = performance.now(); s.draw(Math.min(1, Math.max(0, (elapsed - WARM_MS) / RUN_MS)));
        ms = performance.now() - t0; });
      const backend = s.backend();
      if (backends[backends.length - 1] !== backend) backends.push(backend);
      if (elapsed > WARM_MS) {
        cpu.push(ms);
        interval.push(t - last);
        const g = s.gpuMs();
        if (g > 0) gpu.push(g);
      }
      last = t;
      if (elapsed > WARM_MS + RUN_MS) break;
    }
  } finally {
    document.removeEventListener("visibilitychange", hidden);
  }
  const seconds = interval.reduce((a, b) => a + b, 0) / 1000;
  return {
    frames: interval.length, fps: round(interval.length / seconds),
    interval: stats(interval), cpu: stats(cpu), gpu: gpu.length ? stats(gpu) : null, interrupted, backends,
  };
}

/** Lose and restore the context. The subject frees and rebuilds its own
 *  resources; null when the browser cannot simulate a loss. */
function contextRoundTrip(s: Subject): Promise<void> | null {
  const ext = s.gl?.getExtension("WEBGL_lose_context");
  if (!ext || !s.release || !s.rebuild) return null;
  return loseAndRestore(s.canvas, ext, () => s.release!(), () => s.rebuild!());
}

/** Five rounds of loading scene A then scene B (seed + 1) into one context,
 *  as a viewer switching letters would. Build time, GL errors, the JS heap
 *  and the GL objects left on the context after each dispose should stay
 *  flat. The objects are counted on the context itself: three.js's own
 *  counters start from zero with every new renderer and cannot show what a
 *  disposed scene left behind. */
async function switching(kind: "layers" | "three" | "quay" | "world"): Promise<Cycle[]> {
  const canvas = stage(1280, 720);
  const objects = trackGlObjects(WebGL2RenderingContext.prototype, (c) => (c as WebGL2RenderingContext).canvas === canvas);
  try {
    return await switchScenes(kind, canvas, objects);
  } finally {
    objects.restore();
    canvas.remove();
  }
}
async function switchScenes(kind: "layers" | "three" | "quay" | "world", canvas: HTMLCanvasElement, objects: ReturnType<typeof trackGlObjects>): Promise<Cycle[]> {
  if (kind === "quay" || kind === "world") return switchQuay(canvas, objects, kind);
  let gl: WebGL2RenderingContext | null = kind === "layers"
    ? canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true })
    : null;
  const px = new Uint8Array(4);
  const cycles: Cycle[] = [];
  for (let i = 1; i <= 5; i++) {
    for (const [label, engine] of [["A", engines.fixed], ["B", engines.other]] as const) {
      const city = engine.city!;
      const geom = computeSceneGeometry(city, 1280, 720, engine.theme);
      const clear = messageClearance(city, engine.units);
      const t0 = performance.now();
      let draw: (t: number) => void, dispose: () => void, resources: () => unknown;
      if (kind === "layers") {
        const scene = createCity(gl!, city, geom, clear);
        draw = (t) => scene.draw(engine.frameAt(t).frame, { s: 1, tx: 0, ty: 0 }, t, defaults);
        dispose = () => scene.destroy();
        resources = () => ({ bufferBytes: scene.bufferBytes });
      } else {
        const world = makeRenderer(canvas, city, geom, clear);
        gl ??= canvas.getContext("webgl2");
        draw = (t) => world.draw(engine.frameAt(t).frame, t, "fixed");
        dispose = () => world.destroy();
        resources = () => ({ ...world.info.memory, programs: world.info.programs?.length ?? null });
      }
      draw(STILL_MS);
      gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px);
      const buildMs = round(performance.now() - t0);
      for (let f = 1; f <= 5; f++) {
        await nextFrame();
        draw(STILL_MS + 16 * f);
      }
      const live = objects.live();
      if (objects.total() === 0) throw Error("GL 对象计数没有生效");
      const glError = gl!.getError(), heap = heapMiB(), footprint = resources();
      dispose();
      cycles.push({ cycle: i, scene: label, buildMs, glError, heapMiB: heap, resources: footprint, live, leftover: objects.live() });
    }
  }
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return cycles;
}

/** U26e and U26f swap letters by replacing the city in one renderer, as
 *  their pages do; the renderer itself is built once. `leftover` is read
 *  after the final dispose of the last cycle and while the next scene is up
 *  before. */
async function switchQuay(canvas: HTMLCanvasElement, objects: ReturnType<typeof trackGlObjects>, kind: "quay" | "world"): Promise<Cycle[]> {
  const quayRenderer = kind === "quay" ? createQuay(canvas) : null;
  const worldRenderer = kind === "world" ? createWorld(canvas) : null;
  const world = {
    gl: (quayRenderer?.gl ?? worldRenderer?.gl)!,
    stats: (quayRenderer?.stats ?? worldRenderer?.stats)!,
    setCity: (city: NonNullable<typeof engines.quay.city>, geom: ReturnType<typeof computeSceneGeometry>) =>
      quayRenderer ? quayRenderer.setCity(city, geom) : worldRenderer!.setCity(city),
    draw: (frame: Parameters<NonNullable<typeof worldRenderer>["draw"]>[0], t: number, view: "fixed") =>
      quayRenderer ? quayRenderer.draw(frame, t, view) : worldRenderer!.draw(frame, t, view),
    destroy: () => { quayRenderer?.destroy(); worldRenderer?.destroy(); },
  };
  const gl = world.gl;
  const px = new Uint8Array(4);
  const cycles: Cycle[] = [];
  try {
    for (let i = 1; i <= 5; i++) {
      for (const [label, engine] of [["A", engines.quay], ["B", engines.quayOther]] as const) {
        const city = engine.city!;
        const t0 = performance.now();
        world.setCity(city, computeSceneGeometry(city, 1280, 720, engine.theme));
        world.draw(engine.frameAt(STILL_MS).frame, STILL_MS, "fixed");
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const buildMs = round(performance.now() - t0);
        for (let f = 1; f <= 5; f++) {
          await nextFrame();
          world.draw(engine.frameAt(STILL_MS + 16 * f).frame, STILL_MS + 16 * f, "fixed");
        }
        const live = objects.live();
        if (objects.total() === 0) throw Error("GL 对象计数没有生效");
        cycles.push({ cycle: i, scene: label, buildMs, glError: gl.getError(), heapMiB: heapMiB(),
          resources: { instances: world.stats.instances, panes: world.stats.panes }, live, leftover: live });
      }
    }
  } finally {
    world.destroy();
  }
  // Everything the renderer created must be gone once it is destroyed.
  cycles[cycles.length - 1]!.leftover = objects.live();
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return cycles;
}

// ------------------------------------------------------------------ run
const fmt = (s: Stat | null): string => (s ? `${s.p50}/${s.p95}` : "–").padStart(11);
/** padEnd that counts CJK characters as two columns. */
const pad = (text: string, width: number): string =>
  text + " ".repeat(Math.max(0, width - [...text].reduce((n, ch) => n + (ch.codePointAt(0)! >= 0x2e80 ? 2 : 1), 0)));
const variantLabel = (path: PathId, variant: Variant): string => `${path === "quay" ? "U26e" : path === "world" ? "U26f" : "3D"} · ${variant.label}`;
const runLabel = (r: Run): string => {
  const variant = (r.path === "quay" ? QUAY_VARIANTS : r.path === "world" ? WORLD_VARIANTS : VARIANTS).find((v) => v.id === r.variant);
  return variant ? variantLabel(r.path, variant) : LABEL[r.path];
};
function table(report: Report): string {
  const rows = report.runs.map((r) =>
    `${pad(runLabel(r), 18)} ${pad(r.shot === "fixed" ? "正面" : "运动", 5)} ${`${r.canvas[0]}×${r.canvas[1]}`.padEnd(10)}`
    + ` ${String(r.fps).padStart(5)} fps  帧间隔${fmt(r.interval)}  CPU${fmt(r.cpu)}  GPU${fmt(r.gpu)}  同步${fmt(r.sync ?? null)}`
    + `${r.estimatedMiB === null ? "" : `  ≈${r.estimatedMiB} MiB`}${r.luma === undefined ? "" : `  亮度 ${r.luma}`}${r.interrupted ? "  （页面曾被切走，作废）" : ""}  ${r.backend}`);
  const panes = Object.entries(report.panes).map(([p, v]) =>
    `${pad(LABEL[p as PathId], 12)} 窗格对比 ${v!.mean.toFixed(3)} · 可读率 ${(v!.coverage * 100).toFixed(2)}%`);
  const loss = Object.entries(report.contextLoss).map(([p, v]) =>
    `${pad(LABEL[p as PathId], 12)} 上下文恢复 ${v === null ? "浏览器不支持模拟" : v!.identical && !v!.glError ? "同帧一致" : `不一致（GL 错误 ${v!.glError}）`}`);
  const switches = Object.entries(report.switching).map(([p, cycles]) => {
    const builds = cycles!.map((c) => c.buildMs);
    const heaps = cycles!.map((c) => c.heapMiB).filter((v): v is number => v !== null);
    const errors = cycles!.filter((c) => c.glError).length;
    const left = cycles!.map((c) => Object.values(c.leftover).reduce((a, b) => a + b, 0));
    return `${pad(LABEL[p as PathId], 12)} 切场景 ×${cycles!.length} 建场景 ${Math.min(...builds)}–${Math.max(...builds)} ms`
      + `${heaps.length ? ` · JS 堆 ${heaps[0]}→${heaps[heaps.length - 1]} MiB` : ""} · GL 错误 ${errors}`
      + ` · 释放后残留 GL 对象 ${left[0]}→${left[left.length - 1]}`;
  });
  return [`${pad("路径", 18)} ${pad("镜头", 5)} 尺寸       帧率       p50/p95 (ms)`, ...rows, "", ...panes, ...loss, ...switches, ...report.errors.map((e) => `错误：${e}`)].join("\n");
}

async function run(): Promise<Report> {
  const say = (text: string): void => { statusLine.textContent = text; };
  actions.replaceChildren();
  output.textContent = "";
  say("准备城市与字形…");
  await engines.fixed.load(showConfig("fixed"));
  await engines.motion.load(showConfig("pan"));
  await engines.other.load(showConfig("fixed", 1));
  const needQuay = plan.cells.some((c) => c.path === "quay" || c.path === "webglQuay" || c.path === "world");
  if (needQuay) {
    await engines.quay.load(showConfig("fixed", 0, true));
    await engines.quayOther.load(showConfig("fixed", 1, true));
  }
  const { gpu, timerQuery } = probeGpu();
  const native = nativeSize();
  const sizes: Partial<Record<SizeId, [number, number]>> = {};
  for (const id of plan.sizes) {
    const size: [number, number] = id === "720p" ? [1280, 720] : native;
    if (!Object.values(sizes).some((s) => s![0] === size[0] && s![1] === size[1])) sizes[id] = size;
  }
  const report: Report = {
    version: "u26c-bench/1", mode: plan.mode, ...(plan.costPath ? { costPath: plan.costPath } : {}), url: location.href, userAgent: navigator.userAgent, gpu, timerQuery,
    dpr: devicePixelRatio || 1, css: [innerWidth, innerHeight], screen: [screen.width, screen.height],
    sizes, runMs: RUN_MS, font: engines.fixed.fontStatus.status, glDisabled: null,
    runs: [], panes: {}, contextLoss: {}, switching: {}, errors: [],
  };
  if (report.font !== "loaded") report.errors.push(`内置字体未加载（${report.font}），窗格对比不能与其他设备比较`);
  const { unit } = engines.fixed.frameAt(STILL_MS);
  if (unit?.kind !== "unit") throw Error("Expected the letter at 4 s");
  const pairs = messagePanePairs(unit.map.placements, computeSceneGeometry(engines.fixed.city!, 1280, 720, engines.fixed.theme).winGeom);
  // The blueprint city places the letter differently: its own pairs.
  let quayPairs = pairs;
  let quayPlacements: Parameters<typeof messagePanePairs>[0] = [];
  if (needQuay) {
    const q = engines.quay.frameAt(STILL_MS).unit;
    if (q?.kind !== "unit") throw Error("Expected the U26e letter at 4 s");
    quayPlacements = q.map.placements;
    quayPairs = messagePanePairs(q.map.placements, computeSceneGeometry(engines.quay.city!, 1280, 720, engines.quay.theme).winGeom);
  }

  const { paths, shots, cells } = plan;
  const total = Object.keys(sizes).length * shots.length * cells.length;
  let n = 0;
  for (const [sizeId, [w, h]] of Object.entries(sizes) as [SizeId, [number, number]][]) {
    for (const shot of shots) {
      for (const { path, variant } of cells) {
        const name = variant ? variantLabel(path, variant) : LABEL[path];
        say(`${++n}/${total} · ${name} · ${shot === "fixed" ? "正面" : "运动"} · ${w}×${h}`);
        let s: Subject | null = null;
        let guard: ReturnType<typeof guardRun> | null = null;
        try {
          s = await subject(path, shot, w, h, variant?.costs);
          guard = guardRun(s, EXPECTED[path]);
          const { backends, ...timing } = await measure(s, guard);
          const sync = measureSync(s, guard);
          const row: Run = {
            path, shot, size: sizeId, canvas: [w, h], backend: backends.join(" → "), ...timing, sync,
            estimatedMiB: s.estimatedBytes ? round(s.estimatedBytes() / 2 ** 20) : null,
            ...(variant ? { variant: variant.id } : {}),
          };
          let before: RgbaFrame | undefined;
          if (COST_MODE) {
            guard.draw(() => s!.still(STILL_MS));
            const { d } = readFrame(s.canvas, undefined, guard.check);
            let sum = 0;
            for (let i = 0; i < d.length; i += 4) sum += .2126 * d[i]! + .7152 * d[i + 1]! + .0722 * d[i + 2]!;
            row.luma = round(sum / (d.length / 4));
          } else if (sizeId === "720p" && shot === "fixed") {
            guard.draw(() => s!.still(STILL_MS));
            // Validate after pixel readback, before queuing the downloadable PNG.
            before = readFrame(s.canvas, path, guard.finish);
          }
          // Cost-mode readback and no-still cells also need a final raw timer poll.
          if (!before) guard.finish();
          report.runs.push(row);
          guard.dispose();
          guard = null;
          // The intentional context-loss experiment is separate from the timed run.
          if (before) {
            // U26f samples its own projected panes, the same keys as U26e.
            const own = s.paneRects?.();
            report.panes[path] = paneContrast(before, own ? messagePanePairs(quayPlacements, own)
              : path === "quay" || path === "webglQuay" ? quayPairs : pairs);
            const restored = contextRoundTrip(s);
            if (restored) {
              await restored;
              s.still(STILL_MS);
              report.contextLoss[path] = { identical: hash(readFrame(s.canvas)) === hash(before), glError: s.gl!.getError() };
            } else if (s.gl) report.contextLoss[path] = null;
          }
        } catch (e) {
          report.errors.push(`${name} ${shot} ${w}×${h}: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
          guard?.dispose();
          s?.destroy();
        }
        output.textContent = table(report);
      }
    }
  }
  for (const kind of ["layers", "three", "quay", "world"] as const) {
    if (!paths.includes(kind)) continue;
    say(`切换场景 · ${LABEL[kind]}`);
    try {
      report.switching[kind] = await switching(kind);
    } catch (e) {
      report.errors.push(`${LABEL[kind]} 切场景：${e instanceof Error ? e.message : String(e)}`);
    }
  }
  report.glDisabled = glDisabledReason();
  main.replaceChildren();
  await Promise.all(stillJobs);
  return report;
}

function finish(report: Report): void {
  const json = JSON.stringify(report, null, 2);
  statusLine.textContent = `完成 · ${report.gpu} · dpr ${report.dpr}`;
  output.textContent = `${table(report)}\n\n${json}`;
  const copy = Object.assign(document.createElement("button"), { textContent: "复制结果" });
  copy.onclick = () => {
    void navigator.clipboard?.writeText(json).then(
      () => { copy.textContent = "已复制"; },
      () => { copy.textContent = "复制失败，请长按选择下方文字"; });
  };
  actions.replaceChildren(copy);
  if (navigator.share) {
    const share = Object.assign(document.createElement("button"), { textContent: "分享" });
    share.onclick = () => { void navigator.share({ title: "U26c 测速结果", text: json }).catch(() => {}); };
    actions.append(share);
  }
  showStills();
  state.report = report;
  state.done = true;
}

/** The stills under the results, with a button to share them as files
 *  (iOS saves them to Photos) or links to download them. */
function showStills(): void {
  const entries = (Object.entries(stills) as [PathId, Blob][]);
  if (!entries.length) return;
  const files = entries.map(([path, blob]) => new File([blob], `u26c-${path}.png`, { type: "image/png" }));
  const box = document.createElement("section");
  const title = Object.assign(document.createElement("p"), { textContent: "静帧 · 720p 正面 4 秒，与窗格对比所用画面相同" });
  box.append(title);
  if (navigator.canShare?.({ files })) {
    const share = Object.assign(document.createElement("button"), { textContent: "保存静帧" });
    share.onclick = () => { void navigator.share({ files, title: "U26c 静帧" }).catch(() => {}); };
    box.append(share);
  }
  for (const [i, [path]] of entries.entries()) {
    const url = URL.createObjectURL(files[i]!);
    const figure = document.createElement("figure");
    const link = Object.assign(document.createElement("a"), { href: url, download: files[i]!.name });
    link.append(Object.assign(document.createElement("img"), { src: url, alt: LABEL[path] }));
    figure.append(link, Object.assign(document.createElement("figcaption"), { textContent: LABEL[path] }));
    box.append(figure);
  }
  panel.append(box);
}

const state: { done: boolean; report: Report | null; error: string | null; stills: typeof stills } = { done: false, report: null, error: null, stills };
Object.assign(window, { __u26c: state });

function start(): void {
  run().then(finish, (e: unknown) => {
    state.error = e instanceof Error ? e.message : String(e);
    statusLine.textContent = `失败：${state.error}`;
  });
}
if (params.get("auto") === "1") start();
else {
  const length = COST_MODE ? `${plan.costPath === "quay" ? "U26e" : plan.costPath === "world" ? "U26f" : "3D"} 成本拆分，约 2 分钟` : "测试约 4 分钟";
  statusLine.textContent = innerHeight > innerWidth ? `建议先把手机横过来，再点开始。${length}，期间请勿切走页面。` : `${length}，期间请勿切走页面。`;
  const go = Object.assign(document.createElement("button"), { textContent: "开始" });
  go.onclick = start;
  actions.replaceChildren(go);
}
