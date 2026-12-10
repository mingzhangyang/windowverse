// U19b · Light-first prototype — WebGL2 driver.
//
// Same inputs as the production renderer (the engine's City, FrameResult
// and theme; computeSceneGeometry for every on-screen rectangle), so a
// frame here and a frame there show the same city, the same letters at
// the same pixels. What differs is how light is made:
//
//   1. light buffer (¼ res): every emitter (letter panes, rooms, lamps),
//      occluded by the towers in front, blurred into an irradiance field;
//   2. scene (full res, HDR): sky, far city, towers lit by the moon, the
//      sky AND that irradiance field (letters light their own mullions),
//      windows with interior-mapped rooms, street lamps and traffic;
//   3. water: the HDR scene mirrored and broken by waves into columns;
//   4. bloom pyramid on what is actually bright;
//   5. one tone map, grade, native-resolution grain and dither.
import type { City, Building } from "../../src/engine/city/city";
import { mulberry32 } from "../../src/engine/city/city";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import type { Theme } from "../../src/engine/themes/themes";
import { computeSceneGeometry, type SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { DEPTH_PROFILES, distantHeight } from "../../src/engine/renderer/cinematography";
import { FACADE_DIRECTION } from "../../src/engine/themes/facadeDirection";
import * as SH from "./shaders";
import { cssLinear, hexLinear, kelvin, lookFor, tripletLinear, type Look, type RGB } from "./look";

const STRIDE = 24; // floats per instance: aRect + aA..aE
const ATTRS = ["aCorner", "aRect", "aA", "aB", "aC", "aD", "aE"] as const;

interface Target { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number; depth?: WebGLRenderbuffer }
interface Batch { vao: WebGLVertexArrayObject; buf: WebGLBuffer; data: Float32Array; count: number }
type Prog = { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> };

const ROOF: Record<string, number> = { flat: 0, spire: 1, antenna: 2, stepped: 3, crown: 4 };
const DECO: Record<string, number> = { setback: 5, lantern: 6, finial: 7 };
const MOONLIT: Record<string, number> = { needle: 8, chamfer: 9, terrace: 10 };
const NEON: Record<string, number> = { cantilever: 11, blade: 12, split: 13 };
const WINTER: Record<string, number> = { gable: 14, hip: 15 };

/** The theme's own roof (data from the city plan), as a shader code and its
 *  rise in px. Facing −1 is encoded as +100. */
function roofCode(b: Building, scaleY: number): { kind: number; R: number } {
  if (b.decoRoof) return { kind: DECO[b.decoRoof.kind] ?? 5, R: b.decoRoof.rise * scaleY };
  if (b.moonlitRoof) return { kind: MOONLIT[b.moonlitRoof.kind] ?? 9, R: b.moonlitRoof.rise * scaleY };
  if (b.neonRoof) return { kind: (NEON[b.neonRoof.kind] ?? 13) + (b.neonRoof.facing < 0 ? 100 : 0), R: b.neonRoof.rise * scaleY };
  if (b.winterRoof) return { kind: WINTER[b.winterRoof.kind] ?? 14, R: b.winterRoof.rise * scaleY };
  if (b.harborRoof) return { kind: b.harborRoof.kind === "lighthouse" ? 18 : b.harborRoof.bays === 3 ? 17 : 16, R: b.harborRoof.rise * scaleY };
  return { kind: ROOF[b.roof] ?? 0, R: 0 };
}
const MATERIAL: Record<string, number> = { glass: 0, concrete: 1, metal: 2 };

export interface LightFirstStats { windows: number; buildings: number; lights: number; gpuMs?: number }

export class LightFirstRenderer {
  readonly gl: WebGL2RenderingContext;
  private progs = new Map<string, Prog>();
  private quad: WebGLBuffer;
  private fsVao: WebGLVertexArrayObject;
  private targets = new Map<string, Target>();
  private key = "";
  private geom: SceneGeom | null = null;
  private look!: Look;
  private theme!: Theme;
  private buildings!: Batch;
  private windows!: Batch;
  private far!: Batch;
  private lights!: Batch;
  private winKeys: string[] = [];
  private winMeta: { display: boolean; fade: number }[] = [];
  private lamps: { x: number; y: number; r: number; rgb: RGB }[] = [];
  private cars: { lane: number; offset: number; speed: number; e: number }[] = [];
  private lighthouses: { x: number; y: number; w: number }[] = [];
  private span = 0;
  private ext = 0;
  private colorCache = new Map<string, RGB>();
  private lampRow: WebGLTexture | null = null;
  private lampRowData = new Float32Array(4);
  stats: LightFirstStats = { windows: 0, buildings: 0, lights: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL2 unavailable");
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("EXT_color_buffer_float unavailable");
    this.gl = gl;
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.fsVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.fsVao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.program("sky", SH.FULLSCREEN_VS, SH.SKY_FS);
    this.program("far", SH.RECT_VS, SH.FAR_FS);
    this.program("bld", SH.RECT_VS, SH.BUILDING_FS);
    this.program("win", SH.RECT_VS, SH.WINDOW_FS);
    this.program("light", SH.RECT_VS, SH.LIGHT_FS);
    this.program("water", SH.FULLSCREEN_VS, SH.WATER_FS);
    this.program("down", SH.FULLSCREEN_VS, SH.DOWN_FS);
    this.program("up", SH.FULLSCREEN_VS, SH.UP_FS);
    this.program("final", SH.FULLSCREEN_VS, SH.FINAL_FS);
  }

  // ------------------------------------------------------------ GL plumbing
  private program(name: string, vs: string, fs: string): void {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) ?? "";
        const lines = src.split("\n");
        const m = log.match(/0:(\d+)/);
        const at = m ? Number(m[1]) : 0;
        throw new Error(`${name} shader: ${log}\n${lines.slice(Math.max(0, at - 3), at + 2).join("\n")}`);
      }
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    ATTRS.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name} link: ${gl.getProgramInfoLog(p)}`);
    this.progs.set(name, { p, u: new Map() });
  }

  private use(name: string): (u: string, ...v: number[] | [Float32Array]) => void {
    const gl = this.gl;
    const prog = this.progs.get(name)!;
    gl.useProgram(prog.p);
    return (u, ...v) => {
      let loc = prog.u.get(u);
      if (loc === undefined) { loc = gl.getUniformLocation(prog.p, u); prog.u.set(u, loc); }
      if (loc === null) return;
      const n = v.length;
      if (n === 1) gl.uniform1f(loc, v[0] as number);
      else if (n === 2) gl.uniform2f(loc, v[0] as number, v[1] as number);
      else if (n === 3) gl.uniform3f(loc, v[0] as number, v[1] as number, v[2] as number);
      else if (n === 4) gl.uniform4f(loc, v[0] as number, v[1] as number, v[2] as number, v[3] as number);
    };
  }
  private int(name: string, u: string, v: number): void {
    const prog = this.progs.get(name)!;
    this.gl.uniform1i(this.gl.getUniformLocation(prog.p, u), v);
  }

  private target(name: string, w: number, h: number, depth = false): Target {
    const gl = this.gl;
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const old = this.targets.get(name);
    if (old && old.w === w && old.h === h) return old;
    if (old) { gl.deleteFramebuffer(old.fbo); gl.deleteTexture(old.tex); if (old.depth) gl.deleteRenderbuffer(old.depth); }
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
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`target ${name} incomplete: ${st}`);
    const t = { fbo, tex, w, h, depth: rb };
    this.targets.set(name, t);
    return t;
  }

  private bind(t: Target | null): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
  }
  private tex(unit: number, t: Target): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
  }

  private batch(count: number): Batch {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    const data = new Float32Array(Math.max(1, count) * STRIDE);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf, data, count };
  }
  private upload(b: Batch): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.count * STRIDE);
  }
  private draw(b: Batch): void {
    if (!b.count) return;
    const gl = this.gl;
    gl.bindVertexArray(b.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
    gl.bindVertexArray(null);
  }
  private fullscreen(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.fsVao);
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
    this.geom = geom;
    this.theme = theme;
    this.look = lookFor(theme);
    const look = this.look;
    const horizon = geom.horizon;
    const fd = FACADE_DIRECTION[theme.id];
    // Far to near: the alpha-blended roof edges composite in order; the
    // depth buffer keeps each tower's windows behind the towers in front.
    const order = [...city.buildings].sort((a, b) => a.depth - b.depth);
    const n = order.length;
    const zOf = new Map<string, number>();
    order.forEach((b, i) => zOf.set(b.id, 0.9 - 0.8 * (i / Math.max(1, n - 1))));

    // buildings
    this.lighthouses = [];
    this.buildings = this.batch(n);
    order.forEach((b, i) => {
      const r = geom.buildingRects.get(b.id)!;
      const mat = (b.isDisplay ? fd.displayMaterial : fd.cityMaterial) ?? b.material;
      const tone = theme.materials[mat];
      const sideW = Math.min(r.w * 0.18, Math.max(H * 0.003, b.depth * H * 0.018));
      const rise = Math.min(r.h * 0.17, r.w * 0.2);
      const { kind: roofKind, R } = roofCode(b, geom.scaleY);
      const generic = roofKind >= 3 ? rise * 1.7 : roofKind === 1 ? rise * 0.6 + Math.min(r.w * 0.9, r.h * 0.22) : r.w * 0.14;
      const roofExt = R > 0 ? R * 1.3 + r.w * 0.25 : generic;
      if (b.harborRoof?.kind === "lighthouse") this.lighthouses.push({ x: r.x + r.w * 0.5, y: r.top - R * 0.865, w: r.w });
      const antenna = b.antennaHeight > 0 ? b.antennaHeight * geom.scaleY : 0;
      const top = r.top - roofExt - antenna - 6;
      const d = this.buildings.data, o = i * STRIDE;
      const wt = hexLinear(tone.top), wb = hexLinear(tone.bottom);
      d.set([r.x - 2 - r.w * 0.25, top, r.w * 1.5 + sideW + 4, horizon + 1 - top], o);
      d.set([r.x, r.top, r.w, r.h], o + 4);                                         // aA face
      d.set([roofKind, antenna, (i * 7.31 + city.seed * 0.001) % 97, b.isDisplay ? 1 : 0], o + 8); // aB
      d.set([wt[0], wt[1], wt[2], b.floors], o + 12);                               // aC
      d.set([wb[0], wb[1], wb[2], zOf.get(b.id)!], o + 16);                          // aD (z)
      d.set([sideW, geom.haze.get(b.id) ?? 0, MATERIAL[mat] ?? 1, R], o + 20);       // aE
    });
    this.upload(this.buildings);

    // windows: static part now, light state per frame
    const keys: string[] = [];
    const meta: { display: boolean; fade: number }[] = [];
    let count = 0;
    for (const b of order) for (const w of b.windows) if (geom.winGeom.has(`${b.id}:${w.row}:${w.col}`)) count++;
    this.windows = this.batch(count);
    let i = 0;
    for (const b of order) {
      const mat = (b.isDisplay ? fd.displayMaterial : fd.cityMaterial) ?? b.material;
      const gx = b.windowGapX * geom.scaleX, gy = b.windowGapY * geom.scaleY;
      const fr = Math.max(0.5, Math.min(gx, gy) * 0.4);
      const z = zOf.get(b.id)! - 1e-4;
      for (const w of b.windows) {
        const key = `${b.id}:${w.row}:${w.col}`;
        const sw = geom.winGeom.get(key);
        if (!sw) continue;
        const d = this.windows.data, o = i * STRIDE;
        d.set([sw.x - fr, sw.y - fr, sw.w + 2 * fr, sw.h + 2 * fr], o);
        d.set([0, 0, 0, 0], o + 4);
        d.set([0, (w.ambientSeed % 1000) + w.row * 0.37 + w.col * 1.71, b.isDisplay ? 1 : 0, MATERIAL[mat] ?? 1], o + 8);
        d.set([fr, geom.haze.get(b.id) ?? 0, 0, 0], o + 12);
        d.set([0, 0, 0, z], o + 16);
        d.set([0, 0, 0, 0], o + 20);
        keys.push(key);
        meta.push({ display: b.isDisplay, fade: sw.fade });
        i++;
      }
    }
    this.winKeys = keys;
    this.winMeta = meta;

    // far city
    const art = ART_DIRECTION[theme.id];
    const plan = planDistantSkyline(city.seed, W / H, art).sort((a, b) => a.tier - b.tier);
    this.far = this.batch(plan.length);
    const silM = theme.farSkyline.match(/rgba?\(([^)]+)\)/);
    const silParts = silM ? silM[1]!.split(",").map(Number) : [10, 17, 32, 0.85];
    const sil = tripletLinear(silParts.slice(0, 3).join(","));
    const silA = silParts[3] ?? 1;
    const warm = tripletLinear(art.distantLightRgb);
    const cool = art.bustle.coolShare > 0 ? hexLinear(art.bustle.cool) : warm;
    const restrained = theme.id === "minimal-noir" ? 0.4 : 1;
    plan.forEach((b, k) => {
      const x = b.x * W, w = b.width * W;
      const h = Math.min(horizon * 0.44, distantHeight(b, DEPTH_PROFILES[theme.id], W / H) * H);
      const d = this.far.data, o = k * STRIDE;
      d.set([x, horizon - h, w, h + 1], o);
      d.set([b.tier, (k * 13.7) % 101, b.tier === 0 ? 0.55 : 0.25, (b.tier === 0 ? 0.22 : 0.34) * restrained], o + 4);
      d.set([sil[0], sil[1], sil[2], silA * (b.tier === 0 ? 0.75 : 1)], o + 8);
      d.set([warm[0] * 1.3, warm[1] * 1.3, warm[2] * 1.3, 0], o + 12);
      d.set([cool[0], cool[1], cool[2], 0.99], o + 16);
      d.set([0, 0, 0, 0], o + 20);
    });
    this.upload(this.far);

    // street lamps along the waterline, and the traffic beneath them
    const rnd = mulberry32(`${city.seed}|u19b-street|${theme.id}`);
    const dot = Math.max(0.9, H * 0.0021);
    this.ext = Math.max(40, W * 0.08);
    this.span = W + 2 * this.ext;
    const keep = [...geom.buildingRects.entries()].filter(([id]) => order.find((b) => b.id === id)?.isDisplay).map(([, r]) => r);
    const kMin = Math.min(...keep.map((r) => r.x)), kMax = Math.max(...keep.map((r) => r.x + r.w));
    this.lamps = [];
    if (look.lampEnergy > 0) {
      const spacing = H * look.lampSpacing;
      for (let x = -this.ext + rnd() * spacing; x < W + this.ext; x += spacing * (0.7 + rnd() * 0.6)) {
        const k = look.lampKelvin[Math.floor(rnd() * look.lampKelvin.length)]!;
        const under = x > kMin && x < kMax ? 0.45 : 1;
        const e = look.lampEnergy * (0.55 + 0.45 * rnd()) * under;
        const c = kelvin(k);
        this.lamps.push({ x, y: horizon - H * 0.0068, r: dot * 0.75, rgb: [c[0] * e, c[1] * e, c[2] * e] });
      }
    }
    this.cars = [];
    if (look.traffic > 0) {
      const nCars = Math.round(this.span / (H * 0.06) * look.traffic);
      for (let c = 0; c < nCars; c++) {
        this.cars.push({ lane: rnd() < 0.5 ? 0 : 1, offset: rnd() * this.span, speed: H * (0.018 + 0.02 * rnd()), e: 0.6 + 0.4 * rnd() });
      }
    }
    this.lights = this.batch(this.lamps.length * 2 + this.cars.length * 2 + this.lighthouses.length * 2 + 4);

    // targets
    this.target("E", W / 4, H / 4, true);
    this.target("e1", W / 8, H / 8); this.target("e2", W / 16, H / 16); this.target("e3", W / 32, H / 32);
    this.target("u2", W / 16, H / 16); this.target("irr", W / 8, H / 8);
    this.target("S", W, H, true);
    this.target("C", W, H);
    for (let l = 1; l <= 6; l++) { this.target(`b${l}`, W / 2 ** l, H / 2 ** l); if (l < 6) this.target(`ub${l}`, W / 2 ** l, H / 2 ** l); }
    this.stats = { windows: count, buildings: n, lights: this.lamps.length + this.cars.length * 2 };
  }

  // ------------------------------------------------------------ per frame
  private updateWindows(frame: FrameResult): void {
    const d = this.windows.data, look = this.look;
    for (let i = 0; i < this.winKeys.length; i++) {
      const o = i * STRIDE;
      const fw = frame.lit.get(this.winKeys[i]!);
      if (!fw || fw.brightness <= 0.005) { d[o + 4] = 0; d[o + 5] = 0; d[o + 6] = 0; d[o + 7] = 0; d[o + 8] = 0; continue; }
      const c = this.color(fw.color);
      let e: number;
      if (fw.isText) e = look.textEnergy * fw.brightness;
      else {
        const b = fw.brightness;
        const tone = b < 0.7 ? 0.7 * Math.pow(b / 0.7, 0.42) : b;
        const m = this.winMeta[i]!;
        e = look.roomEnergy * tone * m.fade * (m.display ? 0.3 : 1);
      }
      d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = e;
      d[o + 8] = fw.isText ? 2 : 1;
    }
    this.upload(this.windows);
  }

  private updateLights(timeMs: number, H: number, horizon: number): void {
    const d = this.lights.data;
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
      put(x - dot * 0.55, y, dot * 0.5, dot * 0.4, rgb, k);
      put(x + dot * 0.55, y, dot * 0.5, dot * 0.4, rgb, k);
    }
    // A lighthouse: its beam sweeps round (seen from the side it swings left
    // and right, longest when side-on) and flashes when it faces us.
    for (const lh of this.lighthouses) {
      const th = (timeMs / 1000) * (Math.PI * 2 / 8);
      const sn = Math.sin(th), cs = Math.cos(th);
      const L = Math.abs(sn) * this.canvas.width * 0.32 + 1;
      const o = n * STRIDE, hwEnd = H * 0.012;
      d.set([lh.x - L - 2, lh.y - hwEnd * 2.5 - 2, 2 * L + 4, hwEnd * 5 + L * 0.04 + 4], o);
      d.set([lh.x, lh.y, sn >= 0 ? L : -L, hwEnd], o + 4);
      const warm = kelvin(3200), e = 0.5 * (0.35 + 0.65 * Math.abs(sn));
      d.set([warm[0] * e, warm[1] * e, warm[2] * e, 1], o + 8);
      d.set([0, 0, 0, 0], o + 12); d.set([0, 0, 0, 0], o + 16); d.set([0, 0, 0, 0], o + 20);
      n++;
      const flash = 1.5 + 14 * Math.pow(Math.max(0, cs), 12);
      put(lh.x, lh.y, dot * (1 + Math.max(0, cs) * 1.5), dot * (1 + Math.max(0, cs) * 1.5), warm, flash, 0);
    }
    this.lights.count = n;
    this.upload(this.lights);
    // the same lights as one row of emission along x, for the water's glitter
    const W = this.canvas.width;
    if (this.lampRowData.length !== W * 4) this.lampRowData = new Float32Array(W * 4);
    const row = this.lampRowData;
    row.fill(0);
    for (let k = 0; k < n; k++) {
      const o = k * STRIDE;
      const cx = d[o + 4]!, rx = d[o + 6]!, ry = d[o + 7]!;
      if (d[o + 12] !== 1 || d[o + 11]! > 0.5) continue;  // waterline points only
      if (ry > rx || rx > dot * 2) continue;              // not the flat pools
      const r = d[o + 8]!, g0 = d[o + 9]!, b = d[o + 10]!;
      for (let x = Math.max(0, Math.floor(cx - rx * 2.5)); x <= Math.min(W - 1, Math.ceil(cx + rx * 2.5)); x++) {
        const u = (x + 0.5 - cx) / rx;
        const g = Math.exp(-u * u * 2);
        row[x * 4] = row[x * 4]! + r * g;
        row[x * 4 + 1] = row[x * 4 + 1]! + g0 * g;
        row[x * 4 + 2] = row[x * 4 + 2]! + b * g;
      }
    }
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
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, 1, 0, gl.RGBA, gl.FLOAT, row);
  }

  private common(set: (u: string, ...v: number[]) => void, W: number, H: number, timeMs: number): void {
    const th = this.theme, g = this.geom!;
    set("uRes", W, H);
    set("uHorizon", g.horizon);
    set("uTime", timeMs / 1000);
    const top = hexLinear(th.sky.top), up = hexLinear(th.sky.upper), hz = hexLinear(th.sky.horizon);
    set("uSkyTop", ...top); set("uSkyUpper", ...up); set("uSkyHorizon", ...hz);
    const haze = tripletLinear(th.haze.rgb);
    const hk = th.haze.alpha * 0.4;
    set("uHaze", haze[0] * hk, haze[1] * hk, haze[2] * hk);
    const sc = kelvin(this.look.lampKelvin[0] ?? 2200);
    const sk = 0.05 * (this.look.lampEnergy / 5);
    set("uStreet", sc[0] * sk, sc[1] * sk, sc[2] * sk);
  }

  render(city: City, frame: FrameResult, theme: Theme, timeMs: number): void {
    const gl = this.gl;
    const W = this.canvas.width, H = this.canvas.height;
    const key = `${city.seed}|${theme.id}|${W}x${H}|${city.buildings.length}`;
    if (key !== this.key) { this.setScene(city, theme, W, H); this.key = key; }
    const geom = this.geom!, look = this.look;
    const horizon = geom.horizon;
    this.updateWindows(frame);
    this.updateLights(timeMs, H, horizon);
    const t = (n: string) => this.targets.get(n)!;

    // 1. light buffer: emitters, occluded by the towers in front of them
    this.bind(t("E"));
    gl.clearColor(0, 0, 0, 1); gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.disable(gl.BLEND);
    let set = this.use("bld"); this.common(set, W, H, timeMs); this.int("bld", "uMode", 1);
    this.draw(this.buildings);
    set = this.use("win"); this.common(set, W, H, timeMs); this.int("win", "uMode", 1); set("uDetail", 0);
    this.draw(this.windows);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    set = this.use("light"); this.common(set, W, H, timeMs);
    this.draw(this.lights);
    gl.disable(gl.BLEND);
    // …blurred into the light that falls on nearby walls
    this.down(t("E"), t("e1"), -1); this.down(t("e1"), t("e2"), -1); this.down(t("e2"), t("e3"), -1);
    this.up(t("e3"), t("e2"), t("u2"), 1); this.up(t("u2"), t("e1"), t("irr"), 1);

    // 2. scene
    const S = t("S");
    this.bind(S);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    set = this.use("sky"); this.common(set, W, H, timeMs);
    const m = theme.moon, mr = Math.max(2, H * 0.03) * m.radius;
    const mc = hexLinear(m.color);
    set("uMoon", W * m.x, H * m.y, mr, m.visible ? 1 : 0);
    set("uMoonColor", mc[0] * look.moonEnergy, mc[1] * look.moonEnergy, mc[2] * look.moonEnergy);
    set("uMoonPhase", m.phase); set("uMoonHalo", m.haloAlpha);
    set("uStars", theme.stars.count, theme.stars.maxAlpha);
    set("uCloud", theme.clouds.alpha, 1, 0, 0);
    set("uCloudTint", ...hexLinear(theme.clouds.tint));
    set("uSeed", (city.seed % 997) * 0.173);
    this.fullscreen();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    set = this.use("far"); this.common(set, W, H, timeMs);
    this.draw(this.far);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    this.tex(0, t("irr"));
    set = this.use("bld"); this.common(set, W, H, timeMs);
    this.int("bld", "uMode", 0); this.int("bld", "uIrr", 0);
    set("uAmbient", look.ambient); set("uSpill", look.spill); set("uFog", look.fog);
    set("uCrown", ...look.crown); set("uCrownEnergy", look.crownEnergy);
    set("uLightRight", theme.moon.x > 0.5 ? 1 : 0);
    set("uBeacon", ...hexLinear(theme.aviationColor));
    const life = ART_DIRECTION[theme.id].nightLife;
    const acc = life.edge > 0 ? tripletLinear(life.edgeRgb) : look.crown;
    set("uAccent", acc[0], acc[1], acc[2]);
    set("uSnow", theme.id === "winter-letter" ? 1 : 0);
    this.draw(this.buildings);
    gl.disable(gl.BLEND);
    set = this.use("win"); this.common(set, W, H, timeMs);
    this.int("win", "uMode", 0); this.int("win", "uIrr", 0);
    set("uSpill", look.spill); set("uFog", look.fog); set("uDetail", 1);
    this.draw(this.windows);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    set = this.use("light"); this.common(set, W, H, timeMs);
    this.draw(this.lights);
    gl.disable(gl.BLEND);

    // 3. water
    const C = t("C");
    this.bind(C);
    this.tex(0, S);
    set = this.use("water"); this.common(set, W, H, timeMs); this.int("water", "uScene", 0);
    set("uWaterTop", ...hexLinear(theme.water.top)); set("uWaterBottom", ...hexLinear(theme.water.bottom));
    set("uSquash", Math.max(0.35, theme.water.squash)); set("uReflect", look.reflect * theme.water.reflectionAlpha / 0.45);
    set("uRough", look.rough);
    set("uQuay", H - H * 0.022, H - H * 0.034, H * 0.03, 0);
    this.gl.activeTexture(this.gl.TEXTURE1);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.lampRow);
    this.int("water", "uLampRow", 1);
    set("uLampDot", Math.max(0.9, H * 0.0021));
    this.fullscreen();

    // 4. bloom
    this.down(C, t("b1"), 1.0);
    for (let l = 2; l <= 6; l++) this.down(t(`b${l - 1}`), t(`b${l}`), -1);
    this.up(t("b6"), t("b5"), t("ub5"), 1);
    // tight levels are kept faint: light scatters wide, it does not fill
    // the gaps between a letter's panes
    const fine = [0, 0.25, 0.55, 0.85, 1];
    for (let l = 4; l >= 1; l--) this.up(t(`ub${l + 1}`), t(`b${l}`), t(`ub${l}`), 1, fine[l]);

    // 5. final
    this.bind(null);
    this.tex(0, C); this.tex(1, t("ub1"));
    set = this.use("final"); this.common(set, W, H, timeMs);
    this.int("final", "uScene", 0); this.int("final", "uBloom", 1);
    set("uExposure", look.exposure); set("uBloomK", 0.2 * look.bloom);
    set("uVignette", look.vignette); set("uGrain", look.grain);
    set("uShadowTint", ...look.shadowTint);
    this.fullscreen();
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

  /** Building lookup for tests and the viewer. */
  get geometry(): SceneGeom | null { return this.geom; }
  static order(city: City): Building[] { return [...city.buildings].sort((a, b) => a.depth - b.depth); }
}
