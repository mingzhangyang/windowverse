// U26f · WebGL2 renderer for the world-space city. Eleven draws per
// frame: solids (instanced, the city and the near shore), sky, five glow reductions, two passes that
// widen the glow again, and the composite with the river and edge smoothing. RGBA8 scene in sqrt(linear / 4), 24-bit depth,
// both multisampled. One renderer per canvas; setCity swaps data and resize swaps render targets only.
import { createRain } from "./rain";
import { createSnow } from "./snow";
import { createSparks, type SkyView } from "./sparks";
import type { Skin } from "./skin";
import { trainOffset } from "./train";
import type { City } from "../../city/city";
import type { FrameResult } from "../renderer";
import { Camera, type View } from "./camera";
import type { Track } from "./track";

/** A named shot, or a track that poses the camera from the show clock. */
export type Shot = View | Track;
import { beaconDirection } from "./harbor";
import { Lights } from "./lights";
import { lookFromTheme, type Look } from "./look";
import { SLOW_MS } from "./pacer";
import * as shader from "./shaders";
import { withCosts, type Costs } from "./shaders";
import { atlasWidth, buildWorld, nearBankZ, paneRect, stride, type World } from "./world";
export type { Costs, View };

// Four indexed vertices per face, counter-clockwise from outside.
function cube() {
  const vertices: number[] = [], indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const start = vertices.length / 6;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const v = [0, 0, 0], n = [0, 0, 0];
      n[axis] = sign; v[axis] = sign * 0.5;
      v[(axis + 1) % 3] = a * sign * 0.5; v[(axis + 2) % 3] = b * 0.5;
      vertices.push(...v, ...n);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint8Array(indices) };
}

/** Samples to a pixel of a w × h frame. Above 2560 × 1600 a line is pixels
 *  wide, and four samples would take a quarter of a gigabyte at 4K. */
export const samplesFor = (w: number, h: number): number => w * h > 2560 * 1600 ? 2 : 4;

/** The glow setting a new letter starts with; the bloom was tuned at it. */
const DEFAULT_GLOW = .8;

/** Compile, wait and start in one call (experiments, context restore). */
export function createRenderer(canvas: HTMLCanvasElement, costs: Partial<Costs> = {}) {
  return beginRenderer(canvas, costs).finish();
}

/** Start compiling without waiting. Drivers with KHR_parallel_shader_compile
 *  work off the main thread: poll `compiled`, then call `finish` once.
 *  `player`: frames are copied off the canvas as soon as they are drawn, so
 *  the browser may drop the buffer afterwards.
 *  `accept`: throws to turn the context down before anything is compiled. */
export function beginRenderer(canvas: HTMLCanvasElement, costs: Partial<Costs> = {}, player = false, accept?: (gl: WebGL2RenderingContext) => void) {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: !player });
  if (!context) throw Error("需要 WebGL2");
  const gl = context;
  accept?.(gl);
  let width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
  let aspect = width / height;
  const release: (() => void)[] = [];
  /** Programs whose link result has not been read yet: reading it blocks. */
  let unread: { p: WebGLProgram; shaders: WebGLShader[] }[] = [];
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  function check() {
    for (const { p, shaders } of unread) {
      if (gl.isContextLost() || gl.getProgramParameter(p, gl.LINK_STATUS)) continue;
      throw Error(shaders.map((s) => gl.getShaderInfoLog(s)).find(Boolean) ?? gl.getProgramInfoLog(p) ?? "link failed");
    }
    unread = [];
  }
  function destroy() {
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    while (release.length) release.pop()!();
  }
  function program(vs: string, fs: string) {
    const p = gl.createProgram()!;
    release.push(() => gl.deleteProgram(p));
    const shaders = ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const).map(([kind, src]) => {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      gl.attachShader(p, s); gl.deleteShader(s);
      return s;
    });
    gl.linkProgram(p);
    unread.push({ p, shaders });
    const slots = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(p),
      loc(key: string) {
        if (!slots.has(key)) slots.set(key, gl.getUniformLocation(p, key));
        return slots.get(key)!;
      },
    };
  }
  function texture(linear: boolean, owned = release) {
    const t = gl.createTexture()!;
    owned.push(() => gl.deleteTexture(t));
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, linear ? gl.LINEAR : gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  /** `owned`: collects the disposers of a target that a resize replaces. */
  function target(w: number, h: number, levels = 1, owned = release) {
    const t = texture(true, owned);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    const f = gl.createFramebuffer()!;
    owned.push(() => gl.deleteFramebuffer(f));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete render target");
    return { t, w, h, bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); } };
  }
  function buffer(kind: number) {
    const b = gl.createBuffer()!;
    release.push(() => gl.deleteBuffer(b));
    gl.bindBuffer(kind, b);
    return b;
  }
  function sample(slot: number, t: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, t);
  }
  function triangle() { gl.drawArrays(gl.TRIANGLES, 0, 3); }

  type Scenery = Record<"sky" | "solid" | "shore" | "post", ReturnType<typeof program>>;
  /** A skin shares the programs whose source it leaves alone. */
  const scenery = (s: Skin["shaders"], own?: Scenery): Scenery => ({
    sky: own && s.sky === shader.sky ? own.sky : program(shader.full, s.sky),
    solid: program(s.solidVS, withCosts(s.solidFS, costs)),
    shore: own && s.shoreFS === shader.shoreFS ? own.shore : program(s.solidVS, withCosts(s.shoreFS, costs)),
    post: own && s.finish === shader.finish ? own.post : program(shader.full, withCosts(s.finish, costs)),
  });
  const bake = program(shader.full, shader.clouds), plain = scenery(shader);
  const reduce = program(shader.full, shader.reduce);
  const skins = new Map<Skin, typeof plain>();
  function programs(skin?: Skin) {
    if (!skin) return plain;
    let own = skins.get(skin);
    if (!own) skins.set(skin, own = scenery(skin.shaders, plain));
    return own;
  }
  /** Can every program so far be read without waiting for the driver? */
  const compiled = () => !parallel || gl.isContextLost() || unread.every(({ p }) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR));

  function init() {
    check();
    const drawSky = costs.sky !== false, bloom = costs.bloom !== false;
    const clouds = target(1024, 384, 11);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // Bind sets the viewport: a context reused after a rebuild keeps the
    // last viewport of the previous renderer, which would bake a corner only.
    gl.disable(gl.DEPTH_TEST);
    clouds.bind();
    bake.use(); triangle();
    sample(0, clouds.t);
    gl.generateMipmap(gl.TEXTURE_2D);
    const sized: (() => void)[] = [];
    release.push(freeSized);
    function freeSized() { while (sized.length) sized.pop()!(); }
    /** Where the world is drawn: several samples to a pixel, or an edge jumps
     *  by whole pixels as the camera drifts, and a cornice or a pier, a pixel
     *  or two wide, blinks along its whole length. */
    function sampled() {
      const f = gl.createFramebuffer()!;
      sized.push(() => gl.deleteFramebuffer(f));
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      // 24 bits: at the letter's distance 16 would step by half a unit,
      // as much as thin trim stands out from its wall.
      for (const [format, slot] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
        const b = gl.createRenderbuffer()!;
        sized.push(() => gl.deleteRenderbuffer(b));
        gl.bindRenderbuffer(gl.RENDERBUFFER, b);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samplesFor(width, height), format, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, b);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete render target");
      return {
        bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, width, height); },
        /** Average the samples into `to`; nothing of them is kept. */
        resolve(to: ReturnType<typeof target>) {
          // Tile-based GPUs need not write either buffer back to memory.
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
          to.bind();
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f);
          gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
        },
      };
    }
    function allocate() {
      freeSized();
      return {
        edges: sampled(),
        scene: target(width, height, 1, sized),
        chain: [2, 4, 8, 16, 32].map((k) => target(Math.max(1, width / k | 0), Math.max(1, height / k | 0), 1, sized)),
      };
    }
    let { edges, scene, chain } = allocate();
    const targetBytes = () => width * height * 4 * (1 + 2 * samplesFor(width, height)) + 4 * (clouds.w * clouds.h * 4 / 3 + chain.reduce((s, t) => s + t.w * t.h, 0));
    const atlas = texture(false);
    const mesh = cube();
    const corners = buffer(gl.ARRAY_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const batch = buffer(gl.ARRAY_BUFFER);
    function layout() {
      const vao = gl.createVertexArray()!;
      release.push(() => gl.deleteVertexArray(vao));
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      for (let i = 0; i < 2; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
      }
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(i + 2);
        gl.vertexAttribDivisor(i + 2, 1);
      }
      return vao;
    }
    gl.bindVertexArray(null);
    const faces = buffer(gl.ELEMENT_ARRAY_BUFFER);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    const cityArray = layout(), shoreArray = layout();
    /** WebGL2 has no base instance: each range has its own offsets. */
    function range(vao: WebGLVertexArrayObject, first: number) {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch);
      for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i + 2, 4, gl.FLOAT, false, stride * 4, first * stride * 4 + i * 16);
      gl.bindVertexArray(null);
    }
    let { sky, solid, shore, post } = plain;
    const cam = new Camera();
    const stats = {
      instances: 0, panes: 0, draws: 0, upload: 0, triangles: 0,
      targetBytes: targetBytes(),
    };
    const rates = new Map<Skin | undefined, number>();
    let world: World | undefined, lights: Lights | undefined, look: Look | undefined;
    let allocatedRows = 0;

    /** A new drawing-buffer size: only the size-dependent targets change. */
    function resize(w: number, h: number) {
      if (w === width && h === height) return;
      canvas.width = w; canvas.height = h;
      width = gl.drawingBufferWidth; height = gl.drawingBufferHeight;
      aspect = width / height;
      ({ edges, scene, chain } = allocate());
      stats.targetBytes = targetBytes();
    }

    // Compiled when a letter first needs them; `expect` starts early.
    let snow: ReturnType<typeof createSnow> | undefined;
    let rain: ReturnType<typeof createRain> | undefined;
    let sparks: ReturnType<typeof createSparks> | undefined;
    /** This show will write in the sky or has falling weather: let the driver
     *  compile now instead of holding up the frame that first needs it. */
    function expect(words: boolean, kind: string) {
      if (words) sparks ??= createSparks(gl, program, release);
      if (kind === "snow") snow ??= createSnow(gl, program);
      else if (kind.endsWith("rain")) rain ??= createRain(gl, program);
    }
    /** The sky at the message plane for a camera without a track. */
    const skyView = (plane: number): SkyView => {
      const d = cam.eye[2]! - plane;
      return { x: cam.eye[0]!, half: d / cam.focal[0]!, top: cam.eye[1]! + (1 - cam.shift[1]!) * d / cam.focal[1]! };
    };
    function setCity(city: City, next = buildWorld(city)) {
      const nextLook = (next.skin?.look ?? lookFromTheme)(city.blueprint!.theme);
      ({ sky, solid, shore, post } = programs(next.skin));
      check();
      post.use();
      ["scene", "small", "mediumGlow", "wideGlow", "weather"].forEach((key, i) => gl.uniform1i(post.loc(key), i));
      world = next; look = nextLook;
      lights = new Lights(next.indices);
      stats.instances = next.instances.length / stride;
      stats.panes = next.indices.size;
      gl.bindBuffer(gl.ARRAY_BUFFER, batch);
      gl.bufferData(gl.ARRAY_BUFFER, next.instances, gl.STATIC_DRAW);
      range(cityArray, 0); range(shoreArray, next.shoreStart);
      sample(0, atlas);
      const rows = lights.rows;
      if (allocatedRows < rows) {
        allocatedRows = rows;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, atlasWidth, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, lights.bytes);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, atlasWidth, rows, gl.RGBA, gl.UNSIGNED_BYTE, lights.bytes);
      }
      for (const p of [sky, solid, shore, post]) {
        p.use();
        gl.uniform1f(p.loc("winter"), Number(next.winter));
        gl.uniform1f(p.loc("noir"), Number(next.noir));
        gl.uniform3f(p.loc("beacon"), next.beacon?.x ?? 0, next.beacon?.y ?? 0, next.beacon?.z ?? 0);
        gl.uniform3fv(p.loc("look"), nextLook.palette);
        gl.uniform4f(p.loc("street"), next.lampSpacing, next.lampZ, next.plane, nearBankZ);
        gl.uniform4fv(p.loc("moon"), nextLook.moon);
        gl.uniform3f(p.loc("night"), nextLook.moonHalo, nextLook.stars, nextLook.moonPhase);
      }
    }

    function camera(shot: Shot, ms: number) {
      if (!world) throw Error("场景未就绪");
      return typeof shot === "function" ? shot(cam, aspect, ms) : cam.move(world, aspect, shot, ms);
    }

    /** `weather`: left out, each city keeps the weather it was designed in.
     *  `glow`: the letter's glow setting, 0–1. */
    function draw(frame: FrameResult, ms: number, view: Shot, reduced = false, weather?: { kind: string; intensity: number }, glow = DEFAULT_GLOW) {
      if (!world || !lights || !look || !release.length) throw Error("场景未就绪");
      camera(view, ms);
      const time = reduced && (world.winter || world.noir || world.beacon || world.skin?.uniforms) ? 0 : ms;
      const kind = weather?.kind ?? (world.winter ? "snow" : "clear"), amount = Math.min(1, weather?.intensity ?? .8);
      const wet = kind === "heavy-rain" ? amount : kind === "light-rain" ? amount * .45 : 0;
      // Rain and snow carry some mist of their own; winter's sky has it already.
      const mist = kind === "fog" ? amount : kind === "snow" ? (world.winter ? 0 : .3 * amount) : .7 * wet;
      const sweep = [...(world.beacon ? beaconDirection(ms, reduced) : [0, 0]), mist] as [number, number, number];
      const lens = [cam.focal[0]!, cam.focal[1]!, cam.shift[0]!, cam.shift[1]!] as const;
      lights.update(frame);
      sample(0, atlas);
      const rows = lights.end - lights.first;
      stats.upload = rows * atlasWidth * 4;
      if (rows) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lights.first, atlasWidth, rows, gl.RGBA, gl.UNSIGNED_BYTE, lights.bytes, lights.first * atlasWidth * 4);
      edges.bind();
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      if (drawSky) gl.clear(gl.DEPTH_BUFFER_BIT);
      else {
        // Without the sky pass, clear to the upper sky in the scene encoding.
        const up = look.palette.subarray(5 * 3, 6 * 3);
        gl.clearColor(0.5 * Math.sqrt(up[0]!), 0.5 * Math.sqrt(up[1]!), 0.5 * Math.sqrt(up[2]!), 1);
        gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      }
      const shoreCount = stats.instances - world.shoreStart;
      for (const [p, vao, count] of [[solid, cityArray, world.shoreStart], [shore, shoreArray, shoreCount]] as const) {
        if (!count) continue;
        p.use();
        if (world.winter) gl.uniform1f(p.loc("trainX"), trainOffset(ms, reduced, world.textWidth));
        world.skin?.uniforms?.(gl, p.loc, world, time);
        gl.uniform1f(p.loc("traffic"), reduced ? 0 : ms * 0.001);
        gl.uniform3f(p.loc("sweep"), ...sweep);
        gl.uniform3fv(p.loc("eye"), cam.eye);
        gl.uniformMatrix3fv(p.loc("basis"), false, cam.basis);
        gl.uniform4f(p.loc("lens"), ...lens);
        gl.uniform2f(p.loc("fine"), 2 / width, 2 / height);
        gl.uniform1f(p.loc("bustle"), frame.bustle ?? 0);
        gl.bindVertexArray(vao);
        gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0, count);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE);
      if (drawSky) {
        sky.use(); sample(0, clouds.t);
        gl.uniform3fv(sky.loc("eye"), cam.eye);
        gl.uniform3f(sky.loc("sweep"), ...sweep);
        gl.uniformMatrix3fv(sky.loc("basis"), false, cam.basis);
        gl.uniform4f(sky.loc("lens"), ...lens);
        gl.uniform1f(sky.loc("seconds"), time * 0.001);
        world.skin?.uniforms?.(gl, sky.loc, world, time);
        triangle();
      }
      const fw = frame.firework, falling = kind === "snow" || wet > 0;
      let extra = 0;
      if (fw || falling) {
        expect(!!fw, kind);
        check();
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        // Light adds up; flakes and drops cover. Both keep the marks in
        // scene.a for the reflection pass.
        if (fw && sparks) {
          gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE);
          sparks(cam, lens, fw, typeof view === "function" ? view.sky(aspect) : skyView(world.plane), world.scale, world.plane);
          extra++;
        }
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        if (kind === "snow" ? snow?.(cam, lens, reduced ? 0 : ms, amount) : wet) {
          if (wet) rain?.(cam, lens, world, reduced ? 0 : ms, wet);
          extra++;
        }
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }
      gl.disable(gl.DEPTH_TEST);
      edges.resolve(scene);
      reduce.use();
      let src = scene;
      if (bloom) for (const dst of chain) {
        dst.bind(); sample(0, src.t);
        gl.uniform2f(reduce.loc("delta"), 0.75 / src.w, 0.75 / src.h);
        triangle(); src = dst;
      }
      if (bloom) {
        // Fold the two coarsest levels back into the 1/8 one: a wide, soft
        // lobe without the blocks a direct 1/32 lookup would show.
        gl.enable(gl.BLEND);
        gl.blendColor(0, 0, 0, 0.55);
        gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
        for (const k of [3, 2]) {
          const from = chain[k + 1]!;
          chain[k]!.bind(); sample(0, from.t);
          gl.uniform2f(reduce.loc("delta"), 0.75 / from.w, 0.75 / from.h);
          triangle();
        }
        gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height);
      post.use(); sample(0, scene.t);
      for (let i = 0; i < 3; i++) sample(i + 1, chain[i]!.t);
      sample(4, clouds.t);
      gl.uniform3f(post.loc("sweep"), ...sweep);
      world.skin?.uniforms?.(gl, post.loc, world, time);
      gl.uniform1f(post.loc("wet"), wet);
      gl.uniform1f(post.loc("bloom"), (.35 + .65 * glow) / (.35 + .65 * DEFAULT_GLOW) * (1 + mist));
      gl.uniform3fv(post.loc("eye"), cam.eye);
      gl.uniformMatrix3fv(post.loc("basis"), false, cam.basis);
      gl.uniform4f(post.loc("lens"), ...lens);
      gl.uniform1f(post.loc("seconds"), time * 0.001);
      const spot = typeof view === "function" ? view.spot(cam, aspect, ms) : null;
      gl.uniform4f(post.loc("spot"), spot?.[0] ?? 0, spot?.[1] ?? 0, spot?.[2] ?? 0, aspect);
      triangle();
      stats.draws = 2 + (shoreCount ? 1 : 0) + (drawSky ? 1 : 0) + (bloom ? chain.length + 2 : 0);
      stats.triangles = stats.instances * 12 + stats.draws - (shoreCount ? 2 : 1);
      stats.draws += extra;
    }

    /** Screen rectangles of panes for the camera at (view, ms), in this
     *  canvas's pixels, for geometry-pinned contrast samples. */
    function paneRects(view: Shot, ms: number, keys: Iterable<string> = world?.indices.keys() ?? []) {
      camera(view, ms);
      const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
      for (const key of keys) {
        const r = paneRect(world!, key);
        if (!r) continue;
        const ym = (r.y0 + r.y1) / 2, xm = (r.x0 + r.x1) / 2;
        const l = cam.project(r.x0, ym, r.z, width, height), rt = cam.project(r.x1, ym, r.z, width, height);
        const t = cam.project(xm, r.y1, r.z, width, height), b = cam.project(xm, r.y0, r.z, width, height);
        if (l && rt && t && b) rects.set(key, { x: l.x, y: t.y, w: rt.x - l.x, h: b.y - t.y });
      }
      return rects;
    }
    const until = async (done: () => boolean, wait = 8) => { while (!done() && release.length && !gl.isContextLost()) await new Promise((r) => setTimeout(r, wait)); };
    /** Compile a skin's programs off the main thread, before its first frame. */
    async function warm(skin?: Skin) {
      programs(skin);
      await until(compiled);
    }
    /** Drivers finish a program only when it first draws. `first` asks for
     *  that frame where nobody sees it, once per skin; the page stays free
     *  until the GPU has it done. `next` then draws one with writing, which
     *  costs the most: the answer is what it takes in ms per pixel, 0 while
     *  unknown. Two at a time, and the best of three goes where the page,
     *  busy loading, or a GPU still waking up may have been in the way. */
    async function rehearse(skin: Skin | undefined, first: () => void, next?: () => void): Promise<number> {
      const known = rates.get(skin);
      if (known !== undefined) return known;
      rates.set(skin, 0);
      const done = async () => {
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
        gl.flush();
        await until(() => gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED, 0);
        gl.deleteSync(fence);
      };
      first();
      await done();
      let ms = Infinity;
      for (let i = 0; next && i < 3 && ms > SLOW_MS && !document.hidden; i++) {
        next();
        const from = performance.now();
        next();
        await done();
        ms = Math.min(ms, (performance.now() - from) / 2);
      }
      // A tab in the background is given no time to answer in.
      const rate = ms < Infinity && !document.hidden ? ms / (width * height) : 0;
      rates.set(skin, rate);
      return rate;
    }
    return {
      setCity, warm, rehearse, expect, draw, resize, paneRects, destroy, stats, cam, gl,
      get width() { return width; }, get height() { return height; }, get world() { return world; },
    };
  }
  return {
    gl, destroy,
    /** Can `finish` run without waiting for the driver? */
    get compiled() { return compiled(); },
    finish() { try { return init(); } catch (error) { destroy(); throw error; } },
  };
}
export type WorldRenderer = ReturnType<typeof createRenderer>;
