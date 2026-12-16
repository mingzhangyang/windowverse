// U19c · The light-first renderer (WebGL2, HDR): CanvasRenderer's GPU
// backend, loaded lazily (see ./glSupport).
//
// Same inputs as the Canvas 2D renderer (the engine's City, FrameResult
// and theme; computeSceneGeometry for every rectangle; the same camera,
// weather field and firework frame), so both draw the same city with the
// same letters on the same panes. What differs is how light is made:
//
//   1. light buffer (¼ res): every emitter (letter panes, rooms, lamps,
//      fireworks), occluded by the towers in front, blurred into a light
//      field that falls on walls, mullions, rain and snow;
//   2. scene (full res, HDR): sky, far city, towers lit by the moon, the
//      sky and that light field, interior-mapped rooms, street lamps,
//      traffic, firework sparks, fog;
//   3. water: the HDR scene mirrored and torn by ripple bands, with long
//      broken glitter columns under every lamp;
//   4. the painted near shore and the near rain or snow on top;
//   5. a bloom pyramid on what is actually bright;
//   6. one tone map, grade, native-resolution grain and dither.
//
// One WebGL2 context serves every CanvasRenderer of the page (the stage,
// the sample preview, a frame export): browsers allow only a few contexts.
// Each renderer keeps its own targets and instance buffers and copies the
// result onto its 2D canvas right after drawing it, so recording, export
// and pixel reads of the stage canvas work as they always did.
import type { Building, City } from "../../city/city";
import { cityGeometrySeed, mulberry32, steppedCrownRise } from "../../city/city";
import type { FrameResult } from "../renderer";
import type { Theme } from "../../themes/themes";
import { computeSceneGeometry, type SceneGeom } from "../sceneGeometry";
import { ART_DIRECTION, planDistantSkyline } from "../../themes/artDirection";
import { DEPTH_PROFILES, distantHeight } from "../cinematography";
import { resolveFacadeStyle } from "../../themes/facadeDirection";
import { transformBounds, type Bounds, type CameraTransform, type LayerTransform } from "../camera";
import {
  DISPLAY_WEATHER_ALPHA, WEATHER_DEPTHS, WEATHER_STYLES, particleOverDisplay, rainStrokeWidth,
  weatherParticlesAt, weatherWaveForce, type WeatherField,
} from "../weather";
import type { CanvasLike } from "../canvasFactory";
import { sculptSkyline } from "./glSkyline";
import { Facade, planFacades, reflectionSources } from "./glFacades";
import * as SH from "./glShaders";
import { cssLinear, hexLinear, kelvin, lookFor, tripletLinear, type Look, type RGB } from "./glLook";
import { disableGl } from "./glSupport";
import { fitGlDrawingBuffer } from "./glDrawingBuffer";
import { pollTimerQueries } from "./timerQueries";
import { neonRail, stationFronts } from "../neonRail";
import { harborBeam } from "../harborBeam";
import { winterTrain } from "../winterTrain";
import { promenade, transit, type Stroke } from "./glStreet";
import { aircraftAt, blurRow, boatFrameAt, carLight, planStreetLamps, writeLampRow, type PointLight } from "./glLife";

const STRIDE = 24; // floats per instance: aRect + aA..aE
const ATTRS = ["aCorner", "aRect", "aA", "aB", "aC", "aD", "aE", "aShoulders"] as const;
/** The GPU path renders at most a 4K frame and scales up beyond it (a 5K
 *  stage or a ×2 export of one): float targets at 16 MP would need ~0.5 GB. */
export const GL_MAX_PIXELS = 3840 * 2160;

const ROOF: Record<string, number> = { flat: 0, spire: 1, antenna: 2, stepped: 3, crown: 4 };
const DECO: Record<string, number> = { setback: 5, lantern: 6, finial: 7 };
const MOONLIT: Record<string, number> = { needle: 8, chamfer: 9, terrace: 10 };
const NEON: Record<string, number> = { cantilever: 11, blade: 12, split: 13 };
const WINTER: Record<string, number> = { gable: 14, hip: 15 };
const MATERIAL: Record<string, number> = { glass: 0, concrete: 1, metal: 2 };

/** The theme's own roof (data from the city plan), as a shader code and its
 *  rise in px. Facing −1 is encoded as +100.
 *
 *  U19f: message towers have no themed roof in the plan; the Canvas 2D
 *  painter (architecturePainter) gives them the theme's crown instead, and
 *  this mirrors its choices so both backends draw the same skyline:
 *  Midnight Gold's setback / lantern / finial, Neon Future's split / blade
 *  (facing alternates by building index, as in 2D). A mast stands on the
 *  crown (the shader starts it at the crown's roofline). Elsewhere a
 *  message tower with a spire or mast gets a calm flat roof and the mast,
 *  not the big needle, as in 2D. Pass `themeId` (and the tower's index in
 *  city.buildings and its width in px) to get these. */
export function roofCode(b: Building, scaleY: number, themeId = "", index = 0, wPx = 0): { kind: number; R: number } {
  if (b.decoRoof) return { kind: DECO[b.decoRoof.kind] ?? 5, R: b.decoRoof.rise * scaleY };
  if (b.moonlitRoof) return { kind: MOONLIT[b.moonlitRoof.kind] ?? 9, R: b.moonlitRoof.rise * scaleY };
  if (b.neonRoof) return { kind: (NEON[b.neonRoof.kind] ?? 13) + (b.neonRoof.facing < 0 ? 100 : 0), R: b.neonRoof.rise * scaleY };
  if (b.winterRoof) return { kind: WINTER[b.winterRoof.kind] ?? 14, R: b.winterRoof.rise * scaleY };
  if (b.harborRoof) {
    const roof = b.harborRoof;
    const kind = roof.kind === "lighthouse" ? (roof.striped ? 19 : 18) : (roof.bays === 3 ? 17 : 16);
    return { kind, R: roof.rise * scaleY };
  }
  if (b.isDisplay && themeId) {
    const stepped = b.roof === "stepped" || b.type === "stepped";
    const mast = b.antennaHeight > 0 && (b.roof === "spire" || b.roof === "antenna");
    const crownRise = Math.min(wPx * 0.24, 12 * scaleY);
    if (themeId === "midnight-gold") {
      if (stepped) return { kind: DECO.setback!, R: steppedCrownRise(b) * scaleY };
      if (b.roof === "crown") return { kind: DECO.lantern!, R: crownRise };
      if (mast) return { kind: DECO.finial!, R: b.antennaHeight * 0.82 * scaleY };
    } else if (themeId === "neon-future") {
      const flip = index % 2 ? 100 : 0;
      if (stepped) return { kind: NEON.split! + flip, R: steppedCrownRise(b) * 0.7 * scaleY };
      if (b.roof === "crown") return { kind: NEON.blade! + flip, R: crownRise };
      if (mast) return { kind: NEON.blade! + flip, R: b.antennaHeight * 0.64 * scaleY };
    }
    if (b.roof === "spire") return { kind: ROOF.antenna!, R: 0 };
  }
  return { kind: ROOF[b.roof] ?? 0, R: 0 };
}

/** Internal render size: the frame itself up to GL_MAX_PIXELS and the
 *  GPU's largest target, else scaled down by k (and scaled back up when
 *  copied onto the canvas). */
export function glRenderSize(W: number, H: number, maxSide = 16384, maxPixels = GL_MAX_PIXELS): { w: number; h: number; k: number } {
  const k = Math.min(1, Math.sqrt(maxPixels / Math.max(1, W * H)), maxSide / Math.max(1, W), maxSide / Math.max(1, H));
  return { w: Math.max(1, Math.round(W * k)), h: Math.max(1, Math.round(H * k)), k };
}

/** Size of the foreground texture: the painted near shore (wider than the
 *  frame by its side padding) at the GPU's render scale k, and within the
 *  largest texture the GPU takes. Its quad keeps the canvas's own bounds. */
export function foregroundTextureSize(cw: number, ch: number, k: number, maxSide: number): { w: number; h: number } {
  const s = Math.min(k, maxSide / Math.max(1, cw), maxSide / Math.max(1, ch));
  return {
    w: Math.max(1, Math.min(maxSide, Math.round(cw * s))),
    h: Math.max(1, Math.min(maxSide, Math.round(ch * s))),
  };
}

/** A scratch 2D canvas (browser only). */
function scratchCanvas(w: number, h: number): AnyCanvas | null {
  const g = globalThis as any;
  if (typeof g.OffscreenCanvas !== "undefined") return new g.OffscreenCanvas(w, h);
  const c = g.document?.createElement?.("canvas") as HTMLCanvasElement | undefined;
  if (!c) return null;
  c.width = w; c.height = h;
  return c;
}

// ======================================================================
// Shared context
// ======================================================================
type Prog = { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null>; vs: WebGLShader; fs: WebGLShader; name: string };
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
const BUSY_STALE_MS = 250;
const BUSY_MAX_MS = 100;
const now = (): number => (globalThis as any).performance?.now?.() ?? Date.now();
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;

class GlContext {
  readonly progs = new Map<string, Prog>();
  readonly quad: WebGLBuffer;
  readonly fsVao: WebGLVertexArrayObject;
  readonly maxSide: number;
  readonly timer: any;
  lost = false;
  private width = 1;
  private height = 1;

  constructor(readonly canvas: AnyCanvas, readonly gl: WebGL2RenderingContext) {
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.fsVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.fsVao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    this.maxSide = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), vp[0] ?? 4096, vp[1] ?? 4096);
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    (canvas as any).addEventListener?.("webglcontextlost", (e: Event) => {
      e.preventDefault();
      this.lost = true;
      disableGl("the GPU context was lost");
    });
  }

  /** Compile every program; with KHR_parallel_shader_compile the driver
   *  does it off the main thread and this waits without blocking. */
  async compile(): Promise<void> {
    const gl = this.gl;
    const list: [string, string, string][] = [
      ["sky", SH.FULLSCREEN_VS, SH.SKY_FS], ["far", SH.FAR_VS, SH.FAR_FS],
      ["bld", SH.RECT_VS, SH.BUILDING_FS], ["win", SH.RECT_VS, SH.WINDOW_FS],
      ["light", SH.RECT_VS, SH.LIGHT_FS], ["particle", SH.RECT_VS, SH.PARTICLE_FS],
      ["street", SH.FAR_VS, SH.STREET_FS],
      ["fog", SH.RECT_VS, SH.FOG_FS], ["fg", SH.RECT_VS, SH.FG_FS],
      ["water", SH.FULLSCREEN_VS, SH.WATER_FS], ["down", SH.FULLSCREEN_VS, SH.DOWN_FS],
      ["up", SH.FULLSCREEN_VS, SH.UP_FS], ["final", SH.FULLSCREEN_VS, SH.FINAL_FS],
    ];
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    for (const [name, vs, fs] of list) {
      const p = gl.createProgram()!;
      const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      ATTRS.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      this.progs.set(name, { p, u: new Map(), vs: v, fs: f, name });
    }
    const par = gl.getExtension("KHR_parallel_shader_compile");
    if (par) {
      const pending = () => [...this.progs.values()].some((p) => !gl.getProgramParameter(p.p, par.COMPLETION_STATUS_KHR));
      for (let i = 0; i < 600 && pending(); i++) await new Promise((r) => setTimeout(r, 10));
    }
    for (const prog of this.progs.values()) {
      if (gl.getProgramParameter(prog.p, gl.LINK_STATUS)) continue;
      const log = gl.getShaderInfoLog(prog.fs) || gl.getShaderInfoLog(prog.vs) || gl.getProgramInfoLog(prog.p);
      throw new Error(`${prog.name} shader: ${log}`);
    }
  }

  /** Grow for any frame; trim only on a substantial reduction of its own scene. */
  fit(w: number, h: number, scenePeak: number): number {
    const next = fitGlDrawingBuffer(w, h, this.width, this.height, scenePeak);
    if (next.w !== this.width || next.h !== this.height) {
      this.width = next.w;
      this.height = next.h;
      if (this.canvas.width !== this.width) this.canvas.width = this.width;
      if (this.canvas.height !== this.height) this.canvas.height = this.height;
    }
    return next.scenePeak;
  }
  get drawingHeight(): number { return this.canvas.height; }
}

let shared: GlContext | null = null;
let disjointEpoch = 0;
/** The benchmark compares this generation before and after each draw. */
export function gpuTimingEpoch(): number { return disjointEpoch; }
export function gpuContextLost(): boolean { return !!shared && (shared.lost || shared.gl.isContextLost()); }
let starting: Promise<GlContext | null> | null = null;

function makeContext(force: boolean): { canvas: AnyCanvas; gl: WebGL2RenderingContext } | null {
  const g = globalThis as any;
  const attrs: WebGLContextAttributes = {
    alpha: false, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: false,
    failIfMajorPerformanceCaveat: !force,
  };
  const candidates: (() => AnyCanvas)[] = [];
  if (typeof g.OffscreenCanvas !== "undefined") candidates.push(() => new g.OffscreenCanvas(1, 1));
  if (g.document?.createElement) candidates.push(() => g.document.createElement("canvas"));
  for (const make of candidates) {
    try {
      const canvas = make();
      const gl = canvas.getContext("webgl2", attrs) as WebGL2RenderingContext | null;
      if (gl) return { canvas, gl };
    } catch { /* try the next kind of canvas */ }
  }
  return null;
}

/** Bring up the shared context once. Resolves false (and turns the GPU
 *  path off for the page) when it cannot draw this renderer well. */
export async function prepareContext(force = false): Promise<boolean> {
  if (shared && !shared.lost) return true;
  if (shared?.lost) return false;
  starting ??= (async () => {
    const made = makeContext(force);
    if (!made) { disableGl("WebGL2 is not available"); return null; }
    const { gl } = made;
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) {
      disableGl("no floating-point render targets");
      return null;
    }
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (!force && SOFTWARE.test(renderer)) {
      disableGl(`only a software rasterizer (${renderer})`);
      return null;
    }
    const ctx = new GlContext(made.canvas, gl);
    try {
      await ctx.compile();
    } catch (e) {
      disableGl(e instanceof Error ? e.message : String(e));
      return null;
    }
    return ctx;
  })();
  shared = await starting;
  return Boolean(shared && !shared.lost);
}

/** A scene renderer on the shared context, or null if it is not up. */
export function createGlScene(): GlScene | null {
  return shared && !shared.lost ? new GlScene(shared) : null;
}

// ======================================================================
// Per-renderer scene
// ======================================================================
interface Target { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number; depth?: WebGLRenderbuffer | undefined }
interface Batch {
  vao: WebGLVertexArrayObject; buf: WebGLBuffer; data: Float32Array; count: number; cap: number; stride: number;
  /** windows: aA (light colour × energy) in its own buffer, the only data
   *  that changes per frame */
  dyn?: { buf: WebGLBuffer; data: Float32Array } | undefined;
}
type Setter = (u: string, ...v: number[]) => void;

/** The near shore, painted once per scene on a 2D canvas by CanvasRenderer. */
export interface GlForeground {
  key: string;
  canvas: CanvasLike;
  x0: number;
  y0: number;
  /** its camera layer, anchored at (ax, ay), in canvas px */
  layer: LayerTransform;
  ax: number;
  ay: number;
  shoreTop: number;
  /** promenade lamp heads (canvas px) and their light */
  lamps: { x: number; y: number }[];
  lampRgb: string;
  shoreLight: number;
}

export interface GlFrameInput {
  clearTopRows?: ReadonlyMap<string, number>;
  city: City;
  frame: FrameResult;
  theme: Theme;
  /** decorative clock (frozen under reduced motion) */
  timeMs: number;
  quality: 0 | 1 | 2;
  /** the canvas this frame is for */
  width: number;
  height: number;
  /** the effective (clamped) camera and its display layer, canvas px */
  camera: CameraTransform;
  display: LayerTransform;
  weather: WeatherField;
  /** theme.post.bloom × the show's glow (the engine's bloom) */
  bloom: number;
  /** 0..1: the bustling prologue city */
  bustle: number;
  foreground: GlForeground | null;
}

export interface GlOutput { source: AnyCanvas; sx: number; sy: number; sw: number; sh: number }

export interface GlSceneStats { windows: number; buildings: number; lights: number; sparks: number; particles: number; w: number; h: number; scale: number }

export class GlScene {
  private readonly gl: WebGL2RenderingContext;
  private bufferPeak = 0;
  private targets = new Map<string, Target>();
  private clearTopRows?: ReadonlyMap<string, number>;
  private city: City | null = null;
  private key = "";
  private geom: SceneGeom | null = null;
  private look!: Look;
  private theme!: Theme;
  private buildings: Batch | null = null;
  private windows: Batch | null = null;
  private districts = new Float32Array(8);
  private far: Batch | null = null;
  private lights: Batch | null = null;
  private fx: Batch | null = null;
  private farParticles: Batch | null = null;
  private nearParticles: Batch | null = null;
  private fog: Batch | null = null;
  private fgBatch: Batch | null = null;
  private skyrail: Batch | null = null;
  private transit: Batch | null = null;
  private shoreTraffic: Batch | null = null;
  private signalX = 0;
  private strideSeed = 0;
  private fgLights: Batch | null = null;
  /** U19i: an aircraft in the sky, a boat on the water */
  private air: Batch | null = null;
  private boat: Batch | null = null;
  /** U19i: light of a room switched on late (mean lit room, warm), linear */
  private lateRoom: RGB = [0, 0, 0];
  private winKeys: string[] = [];
  private winMeta: { display: boolean; fade: number }[] = [];
  private lamps: { x: number; y: number; r: number; rgb: RGB }[] = [];
  private cars: { lane: number; offset: number; speed: number; e: number }[] = [];
  private lighthouses: { x: number; y: number; w: number }[] = [];
  private displayRects: { x: number; top: number; w: number; h: number }[] = [];
  private span = 0;
  private ext = 0;
  private colorCache = new Map<string, RGB>();
  private lampRow: WebGLTexture | null = null;
  private lampRowData = new Float32Array(8);
  /** scales the blurred lamp row into street light on the towers (U19h) */
  private poolK = 0;
  private fgTex: WebGLTexture | null = null;
  private fgKey = "";
  private fence: WebGLSync | null = null;
  private fenceAt = 0;
  private queries: WebGLQuery[] = [];
  private timerEpoch = disjointEpoch;
  private fxBehind = true;
  /** GPU milliseconds of a recent frame (timer query), when the GPU says */
  gpuMs: number | null = null;
  /** the GPU had not finished the previous frame when this one began */
  gpuBusy = false;
  /** When it had not: the time from submitting that frame to this check, a
   *  lower bound on its GPU cost (0 otherwise). At 60 Hz a merely late
   *  fence reads ~17 ms; a GPU that really is slow also slows the browser's
   *  frame callbacks, and this grows with it. */
  gpuBusyMs = 0;
  destroyed = false;
  stats: GlSceneStats = { windows: 0, buildings: 0, lights: 0, sparks: 0, particles: 0, w: 0, h: 0, scale: 1 };

  constructor(private readonly ctx: GlContext) {
    this.gl = ctx.gl;
  }

  get lost(): boolean { return this.ctx.lost; }

  // ------------------------------------------------------------ plumbing
  private use(name: string): Setter {
    const gl = this.gl;
    const prog = this.ctx.progs.get(name)!;
    gl.useProgram(prog.p);
    return (u, ...v) => {
      let loc = prog.u.get(u);
      if (loc === undefined) { loc = gl.getUniformLocation(prog.p, u); prog.u.set(u, loc); }
      if (loc === null) return;
      if (v.length === 1) gl.uniform1f(loc, v[0]!);
      else if (v.length === 2) gl.uniform2f(loc, v[0]!, v[1]!);
      else if (v.length === 3) gl.uniform3f(loc, v[0]!, v[1]!, v[2]!);
      else if (v.length === 4) gl.uniform4f(loc, v[0]!, v[1]!, v[2]!, v[3]!);
    };
  }
  private int(name: string, u: string, v: number): void {
    const prog = this.ctx.progs.get(name)!;
    let loc = prog.u.get(u);
    if (loc === undefined) { loc = this.gl.getUniformLocation(prog.p, u); prog.u.set(u, loc); }
    if (loc !== null) this.gl.uniform1i(loc, v);
  }

  private target(name: string, w: number, h: number, depth = false): Target {
    const gl = this.gl;
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const old = this.targets.get(name);
    if (old && old.w === w && old.h === h) return old;
    if (old) this.freeTarget(old);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb: WebGLRenderbuffer | undefined;
    if (depth) {
      rb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`render target ${name} incomplete (${st})`);
    const t = { fbo, tex, w, h, depth: rb };
    this.targets.set(name, t);
    return t;
  }
  private freeTarget(t: Target): void {
    const gl = this.gl;
    gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex);
    if (t.depth) gl.deleteRenderbuffer(t.depth);
  }
  private t(name: string): Target { return this.targets.get(name)!; }

  private bind(t: Target | null, w = 0, h = 0): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : w, t ? t.h : h);
  }
  private tex(unit: number, t: Target | WebGLTexture | null): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t && "fbo" in (t as Target) ? (t as Target).tex : (t as WebGLTexture | null));
  }

  private batch(cap: number, dynA = false, stride = STRIDE): Batch {
    const gl = this.gl;
    cap = Math.max(1, cap);
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    const data = new Float32Array(cap * stride);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ctx.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < stride / 4; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, stride * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    let dyn: Batch["dyn"];
    if (dynA) {
      const dbuf = gl.createBuffer()!;
      const ddata = new Float32Array(cap * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, dbuf);
      gl.bufferData(gl.ARRAY_BUFFER, ddata.byteLength, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
      dyn = { buf: dbuf, data: ddata };
    }
    gl.bindVertexArray(null);
    return { vao, buf, data, count: 0, cap, stride, dyn };
  }
  /** A batch that holds at least n instances (grown, never shrunk). */
  private ensure(b: Batch | null, n: number): Batch {
    if (b && b.cap >= n) return b;
    if (b) this.freeBatch(b);
    return this.batch(Math.max(n, Math.ceil((b?.cap ?? 0) * 1.5), 16));
  }
  private freeBatch(b: Batch | null): void {
    if (!b) return;
    const gl = this.gl;
    gl.deleteVertexArray(b.vao); gl.deleteBuffer(b.buf);
    if (b.dyn) gl.deleteBuffer(b.dyn.buf);
  }
  private upload(b: Batch): void {
    if (!b.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.count * b.stride);
  }
  private uploadDyn(b: Batch): void {
    if (!b.count || !b.dyn) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.dyn.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.dyn.data, 0, b.count * 4);
  }
  private draw(b: Batch | null): void {
    if (!b || !b.count) return;
    const gl = this.gl;
    gl.bindVertexArray(b.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
    gl.bindVertexArray(null);
  }
  private fullscreen(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.ctx.fsVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }
  private color(css: string): RGB {
    let c = this.colorCache.get(css);
    if (!c) { c = cssLinear(css); this.colorCache.set(css, c); }
    return c;
  }

  // ------------------------------------------------------------ scene setup
  private setScene(city: City, theme: Theme, W: number, H: number): void {
    const geom = computeSceneGeometry(city, W, H, theme);
    const shapes = sculptSkyline(city, theme.id, geom, this.clearTopRows);
    this.geom = geom;
    this.theme = theme;
    this.look = lookFor(theme);
    const look = this.look;
    const horizon = geom.horizon;
    const geometrySeed = cityGeometrySeed(city);
    // Far to near: the alpha-blended roof edges composite in order; the
    // depth buffer keeps each tower's windows behind the towers in front.
    const order = [...city.buildings].sort((a, b) => a.depth - b.depth);
    const neighbours = reflectionSources(order);
    const facades = planFacades(order, theme.id, geometrySeed, !!city.blueprint);
    const n = order.length;
    const zOf = new Map<string, number>();
    order.forEach((b, i) => zOf.set(b.id, 0.9 - 0.8 * (i / Math.max(1, n - 1))));
    // Noir and the masts: the 2D renderer drops the legacy mast there too.
    const masts = theme.id !== "minimal-noir";

    this.lighthouses = [];
    this.displayRects = [];
    this.freeBatch(this.buildings);
    const bld = this.buildings = this.batch(n, false, STRIDE + 4);
    bld.count = n;
    order.forEach((b, i) => {
      const r = geom.buildingRects.get(b.id)!;
      if (b.isDisplay) this.displayRects.push(r);
      const mat = resolveFacadeStyle(city, b, theme.id).material;
      const tone = theme.materials[mat];
      const sideW = Math.min(r.w * 0.18, Math.max(H * 0.003, b.depth * H * 0.018));
      const rise = Math.min(r.h * 0.17, r.w * 0.2);
      const { kind: roofKind, R } = roofCode(b, geom.scaleY, theme.id, city.buildings.indexOf(b), r.w);
      const generic = roofKind >= 3 ? rise * 1.7 : roofKind === 1 ? rise * 0.6 + Math.min(r.w * 0.9, r.h * 0.22) : r.w * 0.14;
      const roofExt = R > 0 ? R * 1.3 + r.w * 0.25 : generic;
      if (b.harborRoof?.kind === "lighthouse") this.lighthouses.push({ x: r.x + r.w * 0.5, y: r.top - R * 0.865, w: r.w });
      const antenna = masts && b.antennaHeight > 0 ? b.antennaHeight * geom.scaleY : 0;
      const top = r.top - roofExt - antenna - 6;
      const d = bld.data, o = i * bld.stride;
      const shoulders = shapes.get(b.id);
      if (shoulders) d.set(shoulders, o + STRIDE);
      const wt = hexLinear(tone.top), wb = hexLinear(tone.bottom);
      d.set([r.x - 2 - r.w * 0.25, top, r.w * 1.5 + sideW + 4, horizon + 1 - top], o);
      d.set([r.x, r.top, r.w, r.h], o + 4);                                         // aA face
      d.set([roofKind, antenna, (i * 7.31 + geometrySeed * 0.001) % 97, facades.get(b.id)!], o + 8); // aB
      const floors = Math.round(b.floors * r.h / (b.height * geom.scaleY));
      d.set([wt[0], wt[1], wt[2], floors], o + 12);                                 // aC
      d.set([wb[0], wb[1], wb[2], zOf.get(b.id)!], o + 16);                          // aD (z)
      d.set([sideW, geom.haze.get(b.id) ?? 0, MATERIAL[mat] ?? 1, R], o + 20);       // aE
    });
    this.upload(bld);

    // windows: static part now, light state per frame
    const keys: string[] = [];
    const meta: { display: boolean; fade: number }[] = [];
    let count = 0;
    for (const b of order) for (const w of b.windows) if (geom.winGeom.has(`${b.id}:${w.row}:${w.col}`)) count++;
    this.freeBatch(this.windows);
    const win = this.windows = this.batch(count, true);
    win.count = count;
    let i = 0;
    for (const b of order) {
      const mat = resolveFacadeStyle(city, b, theme.id).material;
      const facade = facades.get(b.id)!;
      const source = neighbours.get(b.id);
      const mirror = source ? geom.buildingRects.get(source) : undefined;
      const variation = mulberry32(geometrySeed + "|front|" + b.id)();
      const gx = b.windowGapX * geom.scaleX, gy = b.windowGapY * geom.scaleY;
      const fr = Math.max(0.5, Math.min(gx, gy) * 0.4);
      const z = zOf.get(b.id)! - 1e-4;
      for (const w of b.windows) {
        const key = `${b.id}:${w.row}:${w.col}`;
        const sw = geom.winGeom.get(key);
        if (!sw) continue;
        const d = win.data, o = i * STRIDE;
        d.set([sw.x - fr, sw.y - fr, sw.w + 2 * fr, sw.h + 2 * fr], o);
        d.set([facade, (w.ambientSeed % 1000) + w.row * 0.37 + w.col * 1.71, b.isDisplay ? 1 : 0, MATERIAL[mat] ?? 1], o + 8);
        // Register architectural details to whole floors and columns.
        const floor = b.windowRows - 1 - w.row;
        const bay = Math.min(w.col, b.windowCols - 1 - w.col);
        const pier = facade === Facade.stone && (bay === 1 || (b.windowCols >= 10 && bay === 4));
        const balcony = facade === Facade.balcony && bay < Math.ceil(b.windowCols / 3) && floor % 3 !== 0;
        d.set([fr, geom.haze.get(b.id) ?? 0, pier ? 1 : 0, balcony ? 1 : 0], o + 12);
        d.set([(w.col + 0.5) / b.windowCols, (w.row + 0.5) / b.windowRows, floor, z], o + 16);
        d.set([variation, mirror?.x ?? 0, mirror?.w ?? 0, mirror?.top ?? 0], o + 20);
        keys.push(key);
        meta.push({ display: b.isDisplay, fade: sw.fade });
        i++;
      }
    }
    this.upload(win);
    this.winKeys = keys;
    this.winMeta = meta;

    // far city
    const art = ART_DIRECTION[theme.id];
    const bareShore = city.blueprint && theme.silhouette;
    const plan = bareShore ? [] : planDistantSkyline(geometrySeed, W / H, art).sort((a, b) => a.tier - b.tier);
    this.freeBatch(this.far);
    const far = this.far = this.batch(plan.length);
    far.count = plan.length;
    const silM = theme.farSkyline.match(/rgba?\(([^)]+)\)/);
    const silParts = silM ? silM[1]!.split(",").map(Number) : [10, 17, 32, 0.85];
    const sil = tripletLinear(silParts.slice(0, 3).join(","));
    const silA = silParts[3] ?? 1;
    const warm = tripletLinear(art.distantLightRgb);
    const cool = art.bustle.coolShare > 0 ? hexLinear(art.bustle.cool) : warm;
    const restrained = theme.id === "minimal-noir" ? 0.4 : 1;
    // The far towers stand a little below the horizon: a camera that rises
    // lowers the waterline, and the water covers their feet either way.
    const foot = H * 0.03;
    this.districts.fill(0);
    plan.forEach((b, k) => {
      const x = b.x * W, w = b.width * W;
      const base = distantHeight(b, DEPTH_PROFILES[theme.id], W / H) * H;
      // A few narrow, hazy towers peek through gaps at the shoulders.
      // Keep the centre open and the sparse noir skyline low.
      const shoulder = Math.min(1, Math.abs(b.x + b.width / 2 - 0.5) * 3);
      const peak = b.tier === 0 && theme.id !== "minimal-noir"
        ? shoulder * Math.max(0, (b.detail - 0.38) / 0.62) : 0;
      const h = Math.min(horizon * 0.54, base + peak * horizon * 0.4);
      const d = far.data, o = k * STRIDE;
      const inset = w * peak * 0.18;
      d.set([x + inset, horizon - h, w - 2 * inset, h + foot], o);
      const occupancy = (b.tier === 0 ? 0.22 : 0.34) * restrained;
      const lightSeed = city.blueprint ? mulberry32(`${city.seed}|far-light|${k}`)() * 101 : (k * 13.7) % 101;
      d.set([b.tier, lightSeed, b.tier === 0 ? 0.55 : 0.25, occupancy], o + 4);
      // Integrate expected lit facade area in eight strips of the far skyline.
      if (theme.id !== "minimal-noir") {
        for (let i = 0; i < 8; i++) {
          const overlap = Math.min(i + 1, 8 * (x + w - inset) / W) - Math.max(i, 8 * (x + inset) / W);
          this.districts[i]! += Math.max(0, overlap) * h / H * occupancy;
        }
      }
      d.set([sil[0], sil[1], sil[2], silA * (b.tier === 0 ? 0.75 : 1)], o + 8);
      d.set([warm[0] * 1.3, warm[1] * 1.3, warm[2] * 1.3, 0], o + 12);
      d.set([cool[0], cool[1], cool[2], 0.99], o + 16);
      d.set([b.roof === "mast" ? 1 : 0, peak, 0, 0], o + 20);
    });
    this.upload(far);

    // street lamps along the waterline, and the traffic beneath them
    const rnd = mulberry32(`${geometrySeed}|u19b-street|${theme.id}`);
    const dot = Math.max(0.9, H * 0.0021);
    this.ext = Math.max(40, W * 0.08);
    this.span = W + 2 * this.ext;
    const kMin = Math.min(...this.displayRects.map((r) => r.x)), kMax = Math.max(...this.displayRects.map((r) => r.x + r.w));
    // Prefer the right bank, moving to the opposite side for asymmetric text.
    this.signalX = !this.displayRects.length || W - kMax >= kMin
      ? Math.max(W * 0.81, (Math.min(W, kMax) + W) / 2)
      : Math.min(W * 0.19, kMin / 2);
    this.strideSeed = mulberry32(geometrySeed + "|promenade")();
    this.lamps = [];
    const life = art.nightLife;
    if (!bareShore && look.lampEnergy > 0 && life.street > 0) {
      // U19h: runs, plazas, dark gaps and a dimmer back row (./glLife)
      this.lamps = planStreetLamps(rnd, {
        W, H, horizon, ext: this.ext, spacing: H * look.lampSpacing,
        colours: look.lampKelvin.map((k) => kelvin(k)), energy: look.lampEnergy,
        quiet: this.displayRects.length ? [kMin, kMax] : null,
      });
    }
    this.cars = [];
    if (look.traffic > 0 && life.traffic > 0) {
      const nCars = Math.round(this.span / (H * 0.06) * look.traffic);
      for (let c = 0; c < nCars; c++) {
        this.cars.push({ lane: rnd() < 0.5 ? 0 : 1, offset: rnd() * this.span, speed: H * (0.018 + 0.02 * rnd()), e: 0.6 + 0.4 * rnd() });
      }
    }
    this.freeBatch(this.lights);
    this.lights = this.batch(this.lamps.length * 2 + this.cars.length * 4 + this.lighthouses.length * 2 + 4);

    // targets
    this.target("E", W / 4, H / 4, true);
    this.target("e1", W / 8, H / 8); this.target("e2", W / 16, H / 16); this.target("e3", W / 32, H / 32);
    this.target("u2", W / 16, H / 16); this.target("irr", W / 8, H / 8);
    this.target("S", W, H, true);
    this.target("C", W, H);
    for (let l = 1; l <= 6; l++) { this.target(`b${l}`, W / 2 ** l, H / 2 ** l); if (l < 6) this.target(`ub${l}`, W / 2 ** l, H / 2 ** l); }
    this.stats = { ...this.stats, windows: count, buildings: n, lights: this.lamps.length + this.cars.length * 2, w: W, h: H };
  }

  // ------------------------------------------------------------ per frame
  private updateWindows(frame: FrameResult, bustle: number): void {
    const win = this.windows!;
    const d = win.dyn!.data, look = this.look;
    // Message towers keep their rooms dim so the letter sits on dark glass;
    // in the bustling prologue they are offices like any other.
    const displayRooms = 0.3 + 0.6 * bustle;
    let roomSum = 0, rooms = 0;
    for (let i = 0; i < this.winKeys.length; i++) {
      const o = i * 4;
      const fw = frame.lit.get(this.winKeys[i]!);
      if (!fw || fw.brightness <= 0.005) { d[o] = 0; d[o + 1] = 0; d[o + 2] = 0; d[o + 3] = 0; continue; }
      const c = this.color(fw.color);
      let e: number;
      if (fw.isText) e = -look.textEnergy * fw.brightness;   // negative: a letter pane
      else {
        const b = fw.brightness;
        const tone = b < 0.7 ? 0.7 * Math.pow(b / 0.7, 0.42) : b;
        const m = this.winMeta[i]!;
        e = look.roomEnergy * tone * m.fade * (m.display ? displayRooms : 1);
        if (!m.display) { roomSum += e; rooms++; }
      }
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = e;
    }
    this.uploadDyn(win);
    // U19i: a room switched on late burns like the rooms lit now (so the
    // letter's hush still holds), in a warm tungsten white.
    const mean = rooms ? roomSum / rooms : look.roomEnergy * 0.3;
    const warm = kelvin(3000);
    this.lateRoom = [warm[0] * mean, warm[1] * mean, warm[2] * mean];
  }

  private strokes(batch: Batch | null, strokes: Stroke[]): Batch {
    const b = this.ensure(batch, strokes.length);
    b.count = strokes.length;
    let o = 0;
    for (const [x, y, x2, y2, r, rgb] of strokes) {
      b.data.set([Math.min(x, x2) - r, Math.min(y, y2) - r, Math.abs(x2 - x) + 2 * r, Math.abs(y2 - y) + 2 * r], o);
      b.data.set([x, y, x2, y2], o + 4);
      b.data.set(rgb, o + 8);
      b.data[o + 11] = r;
      o += STRIDE;
    }
    this.upload(b);
    return b;
  }

  /** U19i: point lights into a batch (shape 0, a soft point). */
  private pointBatch(b: Batch | null, lights: PointLight[]): Batch {
    const out = this.ensure(b, lights.length);
    out.count = 0;
    for (const l of lights) {
      const o = out.count * STRIDE, d = out.data;
      d.set([l.x - l.rx * 2.2, l.y - l.ry * 2.2, l.rx * 4.4, l.ry * 4.4], o);
      d.set([l.x, l.y, l.rx, l.ry], o + 4);
      d.set([l.rgb[0] * l.k, l.rgb[1] * l.k, l.rgb[2] * l.k, 0], o + 8);
      d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
      out.count++;
    }
    this.upload(out);
    return out;
  }

  private updateLights(timeMs: number, W: number, H: number, horizon: number, disp: LayerTransform): void {
    const lights = this.lights!;
    const d = lights.data;
    let n = 0;
    // street = 1: a light at the waterline (it also draws a glitter column)
    const put = (x: number, y: number, rx: number, ry: number, rgb: RGB, k: number, street = 1) => {
      const o = n * STRIDE;
      d.set([x - rx * 2.2, y - ry * 2.2, rx * 4.4, ry * 4.4], o);
      d.set([x, y, rx, ry], o + 4);
      d.set([rgb[0] * k, rgb[1] * k, rgb[2] * k, 0], o + 8);
      d.set([street, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
      n++;
    };
    const dot = Math.max(0.9, H * 0.0021);
    for (const l of this.lamps) {
      put(l.x, l.y, l.r, l.r, l.rgb, 1);
      // the pool of light each lamp throws on the promenade
      put(l.x, horizon - H * 0.0022, H * 0.012, H * 0.0018, l.rgb, 0.035);
    }
    const head = kelvin(5200), tail: RGB = [1.6, 0.06, 0.03];
    for (const c of this.cars) {
      const t = c.speed * timeMs / 1000;
      const p = c.lane === 0 ? c.offset + t : c.offset - t;
      const x = ((p % this.span) + this.span) % this.span - this.ext;
      const y = horizon - H * (c.lane === 0 ? 0.0026 : 0.0016);
      const rgb = c.lane === 0 ? head : tail;
      const k = (c.lane === 0 ? 3.2 : 2.4) * c.e * this.look.traffic;
      // U19h: each lamp of the pair is a hot head with a streak behind it
      for (const side of [-0.55, 0.55]) {
        for (const [cx, cy, rx, ry, share] of carLight(x + side * dot, y, dot, c.lane === 0 ? 1 : -1)) put(cx, cy, rx, ry, rgb, k * share);
      }
    }
    // A lighthouse: its beam sweeps round (seen from the side it swings left
    // and right, longest when side-on) and flashes when it faces us.
    for (const lh of this.lighthouses) {
      const { length: L, direction, halfWidth: hwEnd, intensity, facing } = harborBeam(timeMs, W, H);
      const o = n * STRIDE;
      d.set([lh.x - L - 2, lh.y - hwEnd * 2.5 - 2, 2 * L + 4, hwEnd * 5 + L * 0.04 + 4], o);
      d.set([lh.x, lh.y, direction * L, hwEnd], o + 4);
      const warm = kelvin(3200), e = 0.5 * intensity;
      d.set([warm[0] * e, warm[1] * e, warm[2] * e, 1], o + 8);
      d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
      n++;
      const flash = 1.5 + 14 * Math.pow(facing, 12);
      put(lh.x, lh.y, dot * (1 + facing * 1.5), dot * (1 + facing * 1.5), warm, flash, 0);
    }
    lights.count = n;
    this.upload(lights);
    // The same lights as one row of emission along x (where they land on
    // screen), for the water's glitter; U19h: a second row holds it blurred
    // along the shore, the light the promenade throws on the towers' feet.
    if (this.lampRowData.length !== W * 8) this.lampRowData = new Float32Array(W * 8);
    const row = this.lampRowData.subarray(0, W * 4);
    writeLampRow(row, d, n, STRIDE, dot, disp);
    const pool = this.lampRowData.subarray(W * 4);
    pool.set(row);
    blurRow(pool, W, H * 0.018);
    // Scale the pool so that on average the towers' feet get the street light
    // they always had (uStreet), now brighter under lamps and dark in gaps.
    let mean = 0;
    for (let x = 0; x < W; x++) mean += 0.2126 * pool[x * 4]! + 0.7152 * pool[x * 4 + 1]! + 0.0722 * pool[x * 4 + 2]!;
    mean /= W;
    this.poolK = mean > 1e-6 ? 0.05 * (this.look.lampEnergy / 5) / mean : 0;
    const gl = this.gl;
    if (!this.lampRow) {
      this.lampRow = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.lampRow);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.lampRow);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, 2, 0, gl.RGBA, gl.FLOAT, this.lampRowData);
  }

  /** Firework sparks, shells and burst flashes as light. */
  private updateFireworks(frame: FrameResult): void {
    const fw = frame.firework;
    const geom = this.geom!;
    const total = fw ? fw.sparks.length + fw.rockets.length + fw.flashes.length * 2 : 0;
    const fx = this.fx = this.ensure(this.fx, total);
    fx.count = 0;
    if (!fw || !total) { this.stats.sparks = 0; return; }
    this.fxBehind = !fw.foreground;
    const z = fw.foreground ? 0 : 0.95;
    const rgb = this.color(fw.color);
    const pitch = Math.max(0.8, fw.pitchY * geom.scaleY);
    const d = fx.data;
    let n = 0;
    const at = (x: number, y: number): [number, number] => [geom.offsetX + x * geom.scaleX, geom.horizon - y * geom.scaleY];
    const spark = (sp: { x: number; y: number; a: number; r: number }, hot: boolean) => {
      if (sp.a <= 0.01) return;
      const [x, y] = at(sp.x, sp.y);
      const half = Math.max(0.4, pitch * 0.29 * sp.r);
      const halo = pitch * 0.9 * sp.r;
      const e = Math.min(1, sp.a) * 2.6;
      const ext = Math.max(half + 1, halo * 2.2);
      const o = n * STRIDE;
      d.set([x - ext, y - ext, ext * 2, ext * 2], o);
      d.set([x, y, half, halo], o + 4);
      d.set([rgb[0] * e, rgb[1] * e, rgb[2] * e, 2], o + 8);
      d.set([0, 0.1, hot ? 0.6 * e : 0, 0], o + 12);
      d.set([0, 0, 0, z], o + 16); d.set([0, 0, 0, 0], o + 20);
      n++;
    };
    for (const sp of fw.rockets) spark(sp, true);
    for (const sp of fw.sparks) spark(sp, sp.r >= 1);
    for (const f of fw.flashes) {
      if (f.a <= 0.01) continue;
      const [x, y] = at(f.x, f.y);
      const r = Math.max(4, f.r * geom.scaleX);
      const put = (rad: number, e: number, c: RGB) => {
        const o = n * STRIDE;
        d.set([x - rad * 2.2, y - rad * 2.2, rad * 4.4, rad * 4.4], o);
        d.set([x, y, rad, rad], o + 4);
        d.set([c[0] * e, c[1] * e, c[2] * e, 0], o + 8);
        d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, z], o + 16); d.set([0, 0, 0, 0], o + 20);
        n++;
      };
      put(r * 0.55, Math.min(1, f.a) * 0.45, rgb);
      put(Math.max(1, r * 0.09), Math.min(1, f.a * f.a) * 4, [1, 1, 1]);
    }
    fx.count = n;
    this.upload(fx);
    this.stats.sparks = n;
  }

  /** Rain, snow and fog for this frame (screen space, like the 2D renderer). */
  private updateWeather(field: WeatherField, timeMs: number, W: number, H: number, cam: CameraTransform, disp: LayerTransform, horizonScr: number): void {
    const theme = this.theme;
    const parts = weatherParticlesAt(field, timeMs, W, H, WEATHER_STYLES[theme.id], cam);
    const rain = field.kind === "light-rain" || field.kind === "heavy-rain";
    const g = this.geom!;
    const rects: Bounds[] = this.displayRects.map((r) =>
      transformBounds({ minX: r.x, minY: r.top, maxX: r.x + r.w, maxY: r.top + r.h }, disp, W / 2, g.horizon));
    const farB = this.farParticles = this.ensure(this.farParticles, parts.length);
    const nearB = this.nearParticles = this.ensure(this.nearParticles, parts.length);
    farB.count = 0; nearB.count = 0;
    const density = .35 + .65 * field.intensity;
    const style = WEATHER_STYLES[theme.id];
    parts.forEach((p, i) => {
      const over = p.depth !== 0 && particleOverDisplay(p, rects, rain, H);
      let alpha: number, hw: number, ax: number, ay: number, bx: number, by: number;
      if (rain) {
        if (over && i % 2 === 0) return;
        const depthOpacity = p.depth === undefined ? 1 : WEATHER_DEPTHS[p.depth].opacity * style.opacity;
        alpha = (over ? .22 * DISPLAY_WEATHER_ALPHA : field.kind === "heavy-rain" ? .30 : .22) * density * depthOpacity;
        hw = rainStrokeWidth(p, H) / 2;
        ax = p.x; ay = p.y; bx = p.x - p.len * .1; by = p.y + p.len;
      } else {
        alpha = over ? p.alpha * DISPLAY_WEATHER_ALPHA : p.alpha;
        hw = p.radius;
        ax = bx = p.x; ay = by = p.y;
      }
      const b = p.depth === 0 ? farB : nearB;
      const o = b.count * STRIDE, pad = hw + 2;
      const d = b.data;
      d.set([Math.min(ax, bx) - pad, Math.min(ay, by) - pad, Math.abs(bx - ax) + pad * 2, Math.abs(by - ay) + pad * 2], o);
      d.set([ax, ay, bx, by], o + 4);
      d.set([hw, Math.min(1, alpha), rain ? 0 : 1, 0], o + 8);
      d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
      b.count++;
    });
    this.upload(farB); this.upload(nearB);
    this.stats.particles = farB.count + nearB.count;
    // fog: the back pass veils the skyline, a half pass sits over the
    // towers but behind their windows
    const fog = this.fog = this.ensure(this.fog, field.fogBands.length * 2);
    fog.count = 0;
    for (const pass of [1, 0.5]) {
      for (const band of field.fogBands) {
        const cy = band.y * H + (horizonScr - H * .78) * .65 + H * band.drift * Math.sin(timeMs * .00035);
        const hh = band.h * H;
        const o = fog.count * STRIDE, d = fog.data;
        d.set([0, cy - hh / 2, W, hh], o);
        d.set([cy, hh, band.alpha * pass, pass], o + 4);
        d.set([0, 0, 0, 0], o + 8); d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
        fog.count++;
      }
    }
    this.upload(fog);
  }

  /** The painted near shore: its texture (once per scene) and quad. */
  private updateForeground(fg: GlForeground | null, k: number, H: number): void {
    const gl = this.gl;
    if (!fg) { if (this.fgBatch) this.fgBatch.count = 0; if (this.fgLights) this.fgLights.count = 0; return; }
    if (this.fgKey !== fg.key || !this.fgTex) {
      this.fgTex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.fgTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      // Upload at the render scale and within the texture limit: the padded
      // shore of a 4K frame is wider than many GPUs' 4096 px textures.
      const cw = fg.canvas.width, ch = fg.canvas.height;
      const ts = foregroundTextureSize(cw, ch, k, this.ctx.maxSide);
      let src: unknown = fg.canvas;
      if (ts.w !== cw || ts.h !== ch) {
        const c = scratchCanvas(ts.w, ts.h);
        const cx = c?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
        if (!c || !cx) throw new Error("no canvas to scale the foreground texture");
        cx.imageSmoothingEnabled = true;
        cx.imageSmoothingQuality = "high";
        cx.drawImage(fg.canvas as CanvasImageSource, 0, 0, ts.w, ts.h);
        src = c;
      }
      for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) { /* clear earlier errors */ }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
      const err = gl.getError();
      // texImage2D reports failure as a GL error, not an exception: make it
      // one, so CanvasRenderer hands the show to Canvas 2D.
      if (err !== gl.NO_ERROR) throw new Error(`foreground texture upload failed (GL error 0x${err.toString(16)}, ${ts.w}x${ts.h})`);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.fgKey = fg.key;
    }
    const b = this.fgBatch = this.ensure(this.fgBatch, 1);
    b.data.fill(0, 0, STRIDE);
    b.data.set([fg.x0 * k, fg.y0 * k, fg.canvas.width * k, fg.canvas.height * k], 0);
    b.count = 1;
    this.upload(b);
    // the promenade lamps burn (their halo is painted; the bloom is ours)
    const L = this.fgLights = this.ensure(this.fgLights, fg.lamps.length);
    L.count = 0;
    const c = tripletLinear(fg.lampRgb), e = 2.5 + 4 * fg.shoreLight;
    const r = Math.max(0.8, H * 0.0028);
    for (const l of fg.lamps) {
      const o = L.count * STRIDE, d = L.data;
      const x = l.x * k, y = l.y * k;
      d.set([x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4], o);
      d.set([x, y, r, r], o + 4);
      d.set([c[0] * e, c[1] * e, c[2] * e, 0], o + 8);
      d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
      L.count++;
    }
    this.upload(L);
  }

  private common(set: Setter, W: number, H: number, timeMs: number, horizon: number, hazeK: number): void {
    const th = this.theme;
    set("uRes", W, H);
    set("uHorizon", horizon);
    set("uTime", timeMs / 1000);
    const top = hexLinear(th.sky.top), up = hexLinear(th.sky.upper), hz = hexLinear(th.sky.horizon);
    set("uSkyTop", ...top); set("uSkyUpper", ...up); set("uSkyHorizon", ...hz);
    const haze = tripletLinear(th.haze.rgb);
    const hk = th.haze.alpha * 0.4 * hazeK;
    set("uHaze", haze[0] * hk, haze[1] * hk, haze[2] * hk);
    const sc = kelvin(this.look.lampKelvin[0] ?? 2200);
    const sk = 0.05 * (this.look.lampEnergy / 5);
    set("uStreet", sc[0] * sk, sc[1] * sk, sc[2] * sk);
  }

  // ------------------------------------------------------------ frame
  render(f: GlFrameInput): GlOutput | null {
    if (this.destroyed || this.ctx.lost) return null;
    const gl = this.gl;
    if (gl.isContextLost()) { this.ctx.lost = true; disableGl("the GPU context was lost"); return null; }
    this.pollGpu();
    const { w: W, h: H, k } = glRenderSize(f.width, f.height, this.ctx.maxSide);
    const { city, frame, theme, quality } = f;
    const timeMs = f.timeMs;
    const key = `${theme.id}|${W}x${H}`;
    if (key !== this.key || city !== this.city || f.clearTopRows !== this.clearTopRows) {
      this.clearTopRows = f.clearTopRows;
      this.setScene(city, theme, W, H);
      this.key = key;
      this.city = city;
    }
    this.stats.scale = k;
    const geom = this.geom!, look = this.look;
    const horizon = geom.horizon;
    const disp: LayerTransform = { s: f.display.s, tx: f.display.tx * k, ty: f.display.ty * k };
    const horizonScr = horizon + disp.ty;
    const life = ART_DIRECTION[theme.id].nightLife;
    const bustle = Math.max(0, Math.min(1, f.bustle));
    // the bustling prologue lights the far city and its sky more
    const hazeK = 0.7 + 0.6 * Math.max(bustle, life.skyGlow);
    const farK = 0.6 + 0.8 * Math.max(bustle, life.distant);
    const fogW = f.weather.kind === "fog" ? f.weather.intensity : 0;
    const waves = weatherWaveForce(f.weather);
    const taps = quality === 0 ? 8 : quality === 1 ? 5 : 3;
    const levels = quality === 0 ? 6 : quality === 1 ? 5 : 4;
    const lightField = quality < 2;
    const ident = (set: Setter) => { set("uLayer", 1, 0, 0); set("uAnchor", W / 2, horizon); };
    const layer = (set: Setter) => { set("uLayer", disp.s, disp.tx, disp.ty); set("uAnchor", W / 2, horizon); };
    const tint = tripletLinear(ART_DIRECTION[theme.id].weatherRgb);

    this.updateWindows(frame, bustle);
    this.updateLights(timeMs, W, H, horizon, disp);
    this.updateFireworks(frame);
    this.updateWeather(f.weather, timeMs, W, H, f.camera, disp, horizonScr);
    this.updateForeground(f.foreground, k, H);
    // U19i: what passes through the night (none in Minimal Noir, no traffic)
    const passing = look.traffic > 0 && life.traffic > 0;
    this.air = this.pointBatch(this.air, passing ? aircraftAt(cityGeometrySeed(city), timeMs, W, H) : []);
    const boat = passing ? boatFrameAt(cityGeometrySeed(city), timeMs, W, H, horizon) : null;
    this.boat = this.pointBatch(this.boat, boat?.lights ?? []);
    // Limit the street scale by width in portrait shots.
    const train = city.blueprint?.theme.id === "winter-letter";
    const shot = city.blueprint?.composition;
    const rail = shot?.rail;
    if (passing || rail) {
      const scaleH = Math.min(H, W * 0.8);
      const street = passing ? transit(timeMs, W, scaleH, horizon, this.signalX, W / 2 - disp.tx / disp.s) : [];
      if (shot?.rail) street.push(...stationFronts(shot, geom, W, H));
      this.transit = this.strokes(this.transit, street);
      if (passing && f.foreground && !train) this.shoreTraffic = this.strokes(this.shoreTraffic, promenade(timeMs, W, scaleH, f.foreground.shoreTop * k, this.strideSeed));
    }
    if (train && f.foreground) {
      this.shoreTraffic = this.strokes(this.shoreTraffic, winterTrain(timeMs, W, H, f.foreground.shoreTop * k));
    }
    if (rail) this.skyrail = this.strokes(this.skyrail, neonRail(rail, timeMs, W, H));
    this.beginTimer();

    // 1. light field: emitters, occluded by the towers in front of them
    let set: Setter;
    if (lightField) {
      // Never sample the emission target while writing it.
      this.tex(2, this.t("irr"));
      this.bind(this.t("E"));
      gl.clearColor(0, 0, 0, 1); gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.disable(gl.BLEND);
      set = this.use("bld"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set); this.int("bld", "uMode", 1);
      this.draw(this.buildings);
      set = this.use("win"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set); this.int("win", "uMode", 1); set("uDetail", 0);
      set("uLateRoom", ...this.lateRoom);
      this.draw(this.windows);
      gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      set = this.use("light"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
      gl.disable(gl.DEPTH_TEST);
      this.draw(this.lights);
      if (this.fxBehind) gl.enable(gl.DEPTH_TEST);
      this.draw(this.fx);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
      gl.disable(gl.BLEND);
      // …blurred into the light that falls on nearby walls
      this.down(this.t("E"), this.t("e1"), -1); this.down(this.t("e1"), this.t("e2"), -1); this.down(this.t("e2"), this.t("e3"), -1);
      this.up(this.t("e3"), this.t("e2"), this.t("u2"), 1); this.up(this.t("u2"), this.t("e1"), this.t("irr"), 1);
    } else {
      this.bind(this.t("irr"));
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // 2. scene
    const S = this.t("S");
    this.bind(S);
    gl.clearColor(0, 0, 0, 1); gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    set = this.use("sky"); this.common(set, W, H, timeMs, horizon, hazeK);
    const m = theme.moon, mr = Math.max(2, H * 0.03) * m.radius;
    const mc = hexLinear(m.color);
    set("uMoon", W * m.x, H * m.y, mr, m.visible ? 1 : 0);
    set("uMoonColor", mc[0] * look.moonEnergy, mc[1] * look.moonEnergy, mc[2] * look.moonEnergy);
    set("uMoonPhase", m.phase); set("uMoonHalo", m.haloAlpha);
    set("uStars", theme.stars.count, theme.stars.maxAlpha);
    set("uCloud", theme.clouds.alpha, 1, 0, 0);
    set("uCloudTint", ...hexLinear(theme.clouds.tint));
    set("uWest", ...this.districts.subarray(0, 4));
    set("uEast", ...this.districts.subarray(4));
    set("uFarK", farK);
    set("uSeed", (cityGeometrySeed(city) % 997) * 0.173);
    this.fullscreen();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    set = this.use("far"); this.common(set, W, H, timeMs, horizon, hazeK); ident(set); set("uFarK", farK);
    this.draw(this.far);
    if (this.air?.count) {
      // an aircraft, behind every tower (they are drawn over it)
      gl.blendFunc(gl.ONE, gl.ONE);
      set = this.use("light"); this.common(set, W, H, timeMs, horizon, hazeK); ident(set);
      this.draw(this.air);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    this.tex(0, this.t("irr"));
    if (this.fog?.count) {
      set = this.use("fog"); this.common(set, W, H, timeMs, horizonScr, hazeK); ident(set); set("uTint", ...tint);
      this.drawRange(this.fog, 0, this.fog.count / 2);
    }
    if (this.farParticles?.count) {
      set = this.use("particle"); this.common(set, W, H, timeMs, horizonScr, hazeK); ident(set);
      this.int("particle", "uIrr", 0); set("uTint", ...tint);
      this.draw(this.farParticles);
    }
    if (rail) {
      set = this.use("street"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
      this.draw(this.skyrail);
    }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    set = this.use("bld"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
    this.int("bld", "uMode", 0); this.int("bld", "uIrr", 0);
    set("uAmbient", look.ambient); set("uSpill", look.spill); set("uFog", look.fog * (1 + 1.5 * fogW));
    set("uCrown", ...look.crown); set("uCrownEnergy", look.crownEnergy);
    set("uLightRight", theme.moon.x > 0.5 ? 1 : 0);
    set("uBeacon", ...hexLinear(theme.aviationColor));
    const acc = life.edge > 0 ? tripletLinear(life.edgeRgb) : look.crown;
    set("uAccent", acc[0], acc[1], acc[2]);
    set("uLifts", passing ? 1 : 0);
    set("uSnow", theme.id === "winter-letter" ? 1 : 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lampRow);
    this.int("bld", "uLampRow", 1);
    set("uPoolK", this.poolK);
    this.draw(this.buildings);
    if (this.fog?.count) {
      gl.disable(gl.DEPTH_TEST);
      set = this.use("fog"); this.common(set, W, H, timeMs, horizonScr, hazeK); ident(set); set("uTint", ...tint);
      this.drawRange(this.fog, this.fog.count / 2, this.fog.count / 2);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.disable(gl.BLEND);
    set = this.use("win"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
    this.int("win", "uMode", 0); this.int("win", "uIrr", 0);
    // At low quality the emission pass is skipped. Use the cleared light
    // field there so last frame's reflections cannot survive a quality drop.
    this.tex(2, this.t(lightField ? "E" : "irr"));
    this.int("win", "uNeighbour", 2);
    set("uSpill", look.spill); set("uFog", look.fog * (1 + 1.5 * fogW)); set("uDetail", quality === 2 ? 0.6 : 1);
    set("uLateRoom", ...this.lateRoom);
    this.draw(this.windows);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    set = this.use("light"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
    this.draw(this.lights);
    if (passing || rail) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      set = this.use("street"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
      this.draw(this.transit);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.use("light");
    }
    if (this.fxBehind) gl.enable(gl.DEPTH_TEST);
    this.draw(this.fx);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.disable(gl.BLEND);

    // 3. water (below the screen horizon), the rest of the frame copied
    const C = this.t("C");
    this.bind(C);
    this.tex(0, S);
    set = this.use("water"); this.common(set, W, H, timeMs, horizonScr, hazeK); this.int("water", "uScene", 0);
    set("uMoonPath", W * m.x, city.blueprint?.composition.moon ? mr : 0);
    set("uWaterTop", ...hexLinear(theme.water.top)); set("uWaterBottom", ...hexLinear(theme.water.bottom));
    // The water shader runs in screen pixels, the boat in the city layer.
    if (boat) {
      const x = W / 2 + (boat.x - W / 2) * disp.s + disp.tx;
      const y = horizonScr + (boat.y - horizon) * disp.s;
      set("uBoat", x, y, boat.dir * boat.scale * disp.s * H / 720, boat.fade);
    } else set("uBoat", 0, 0, 0, 0);
    set("uSquash", Math.max(0.35, theme.water.squash));
    set("uReflect", look.reflect * theme.water.reflectionAlpha / 0.45);
    set("uRough", look.rough * (1 + 0.6 * waves));
    this.int("water", "uTaps", taps);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lampRow);
    this.int("water", "uLampRow", 1);
    set("uLampDot", Math.max(0.9, H * 0.0021) * disp.s);
    this.fullscreen();

    // 4. a boat on the water, the near shore, then the near rain or snow
    gl.enable(gl.BLEND);
    if (this.boat?.count) {
      gl.blendFunc(gl.ONE, gl.ONE);
      set = this.use("light"); this.common(set, W, H, timeMs, horizon, hazeK); layer(set);
      this.draw(this.boat);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (f.foreground && this.fgBatch?.count && this.fgTex) {
      const fg = f.foreground;
      set = this.use("fg"); this.common(set, W, H, timeMs, horizon, hazeK);
      set("uLayer", fg.layer.s, fg.layer.tx * k, fg.layer.ty * k); set("uAnchor", fg.ax * k, fg.ay * k);
      this.tex(0, this.fgTex); this.int("fg", "uTex", 0);
      this.draw(this.fgBatch);
      if (passing || train) {
        set = this.use("street"); this.common(set, W, H, timeMs, horizon, hazeK);
        set("uLayer", fg.layer.s, fg.layer.tx * k, fg.layer.ty * k); set("uAnchor", fg.ax * k, fg.ay * k);
        this.draw(this.shoreTraffic);
      }
      if (this.fgLights?.count) {
        gl.blendFunc(gl.ONE, gl.ONE);
        set = this.use("light"); this.common(set, W, H, timeMs, horizon, hazeK);
        set("uLayer", fg.layer.s, fg.layer.tx * k, fg.layer.ty * k); set("uAnchor", fg.ax * k, fg.ay * k);
        this.draw(this.fgLights);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    }
    if (this.nearParticles?.count) {
      this.tex(0, this.t("irr"));
      set = this.use("particle"); this.common(set, W, H, timeMs, horizonScr, hazeK); ident(set);
      this.int("particle", "uIrr", 0); set("uTint", ...tint);
      this.draw(this.nearParticles);
    }
    gl.disable(gl.BLEND);

    // 5. bloom
    const bloomK = 0.2 * Math.max(0, f.bloom);
    if (bloomK > 0) {
      this.down(C, this.t("b1"), 1.0);
      for (let l = 2; l <= levels; l++) this.down(this.t(`b${l - 1}`), this.t(`b${l}`), -1);
      this.up(this.t(`b${levels}`), this.t(`b${levels - 1}`), this.t(`ub${levels - 1}`), 1);
      // tight levels are kept faint: light scatters wide, it does not fill
      // the gaps between a letter's panes
      const fine = [0, 0.25, 0.55, 0.85, 1, 1];
      for (let l = levels - 2; l >= 1; l--) this.up(this.t(`ub${l + 1}`), this.t(`b${l}`), this.t(`ub${l}`), 1, fine[l]);
    }

    // 6. final, into the bottom-left W×H of the shared drawing buffer
    this.bufferPeak = this.ctx.fit(W, H, this.bufferPeak);
    this.bind(null, W, H);
    this.tex(0, C); this.tex(1, this.t("ub1"));
    set = this.use("final"); this.common(set, W, H, timeMs, horizon, hazeK);
    this.int("final", "uScene", 0); this.int("final", "uBloom", 1);
    set("uExposure", look.exposure); set("uBloomK", bloomK);
    set("uVignette", look.vignette); set("uGrain", quality === 2 ? 0 : look.grain);
    set("uShadowTint", ...look.shadowTint);
    this.fullscreen();
    this.endTimer();
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.fenceAt = now();
    gl.flush();
    return { source: this.ctx.canvas, sx: 0, sy: this.ctx.drawingHeight - H, sw: W, sh: H };
  }

  private drawRange(b: Batch, first: number, count: number): void {
    if (!count) return;
    const gl = this.gl;
    gl.bindVertexArray(b.vao);
    // instanced attributes cannot start at an offset in WebGL2 without
    // rebinding: re-point them at the first instance
    if (first) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
      for (let i = 0; i < b.stride / 4; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, b.stride * 4, first * b.stride * 4 + i * 16);
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    if (first) for (let i = 0; i < b.stride / 4; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, b.stride * 4, i * 16);
    gl.bindVertexArray(null);
  }

  private down(src: Target, dst: Target, threshold: number): void {
    this.bind(dst);
    this.tex(0, src);
    const set = this.use("down");
    this.int("down", "uSrc", 0);
    set("uTexel", 1 / src.w, 1 / src.h);
    set("uThreshold", threshold);
    this.fullscreen();
  }
  private up(small: Target, base: Target, dst: Target, mix: number, baseK = 1): void {
    this.bind(dst);
    this.tex(0, small); this.tex(1, base);
    const set = this.use("up");
    this.int("up", "uSrc", 0); this.int("up", "uBase", 1);
    set("uTexel", 1 / small.w, 1 / small.h);
    set("uMix", mix);
    set("uBaseK", baseK);
    this.fullscreen();
  }

  // ------------------------------------------------------------ GPU load
  private timing = false;
  private beginTimer(): void {
    const t = this.ctx.timer;
    this.timing = false;
    if (!t || this.queries.length > 3) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(t.TIME_ELAPSED_EXT, q);
    this.queries.push(q);
    this.timing = true;
  }
  private endTimer(): void {
    if (!this.timing) return;
    this.gl.endQuery(this.ctx.timer.TIME_ELAPSED_EXT);
    this.timing = false;
  }
  /** Read back what the GPU reported about earlier frames. */
  private pollGpu(): void {
    const gl = this.gl;
    if (this.fence) {
      const busy = gl.clientWaitSync(this.fence, 0, 0) === gl.TIMEOUT_EXPIRED;
      const waited = now() - this.fenceAt;
      // A frame drawn long ago (a paused show, a hidden tab) says nothing
      // about the GPU's speed now.
      this.gpuBusy = busy && waited <= BUSY_STALE_MS;
      this.gpuBusyMs = this.gpuBusy ? Math.min(waited, BUSY_MAX_MS) : 0;
      gl.deleteSync(this.fence);
      this.fence = null;
    }
    this.pollTimingValidity();
  }

  /** Also used after the final benchmark draw/readback, without consuming a fence. */
  pollTimingValidity(): void {
    if (this.destroyed || this.ctx.lost) return;
    const gl = this.gl;
    const t = this.ctx.timer;
    if (!t) return;
    // The context is shared: another scene may already have consumed the flag.
    const stale = this.timerEpoch !== disjointEpoch;
    const result = pollTimerQueries(gl, t, this.queries, this.gpuMs, stale);
    this.gpuMs = result.ms;
    if (result.disjoint) disjointEpoch++;
    this.timerEpoch = disjointEpoch;
    if (stale || result.disjoint) {
      this.gpuBusy = false;
      this.gpuBusyMs = 0;
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.ctx.lost) return;
    const gl = this.gl;
    for (const t of this.targets.values()) this.freeTarget(t);
    this.targets.clear();
    for (const b of [this.buildings, this.windows, this.far, this.lights, this.fx, this.farParticles, this.nearParticles, this.fog, this.fgBatch, this.fgLights, this.skyrail, this.transit, this.shoreTraffic, this.air, this.boat]) this.freeBatch(b);
    if (this.lampRow) gl.deleteTexture(this.lampRow);
    if (this.fgTex) gl.deleteTexture(this.fgTex);
    if (this.fence) gl.deleteSync(this.fence);
    for (const q of this.queries) gl.deleteQuery(q);
    this.queries = [];
  }
}
