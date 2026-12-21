// U26f · WebGL2 renderer for the world-space city. Eleven draws per
// frame: solids (instanced, the city and the near shore), sky, five glow reductions, two passes that
// widen the glow again, and the composite with the river and edge smoothing. RGBA8 scene in sqrt(linear / 4), 16-bit depth,
// no multisampling. One renderer per canvas; setCity swaps data only.
import { createSnow } from "./snow";
import { trainOffset } from "./train";
import { neonTrainOffset } from "./neon";
import type { City } from "../../city/city";
import type { FrameResult } from "../renderer";
import { Camera, type View } from "./camera";
import type { Track } from "./track";

/** A named shot, or a track that poses the camera from the show clock. */
export type Shot = View | Track;
import { beaconDirection } from "./harbor";
import { Lights } from "./lights";
import { lookFromTheme, type Look } from "./look";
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

export function createRenderer(canvas: HTMLCanvasElement, costs: Partial<Costs> = {}) {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!context) throw Error("需要 WebGL2");
  const gl = context;
  const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
  const aspect = width / height;
  const release: (() => void)[] = [];
  function destroy() {
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    while (release.length) release.pop()!();
  }
  function program(vs: string, fs: string) {
    const p = gl.createProgram()!;
    release.push(() => gl.deleteProgram(p));
    for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      gl.attachShader(p, s); gl.deleteShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(s)!);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p)!);
    const slots = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(p),
      loc(key: string) {
        if (!slots.has(key)) slots.set(key, gl.getUniformLocation(p, key));
        return slots.get(key)!;
      },
    };
  }
  function texture(linear: boolean) {
    const t = gl.createTexture()!;
    release.push(() => gl.deleteTexture(t));
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, linear ? gl.LINEAR : gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(w: number, h: number, depth = false, levels = 1) {
    const t = texture(true);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    const f = gl.createFramebuffer()!;
    release.push(() => gl.deleteFramebuffer(f));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (depth) {
      const z = gl.createRenderbuffer()!;
      release.push(() => gl.deleteRenderbuffer(z));
      gl.bindRenderbuffer(gl.RENDERBUFFER, z);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    }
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

  function init() {
    const bake = program(shader.full, shader.clouds), sky = program(shader.full, shader.sky);
    const solid = program(shader.solidVS, withCosts(shader.solidFS, costs));
    const shore = program(shader.solidVS, withCosts(shader.shoreFS, costs));
    const reduce = program(shader.full, shader.reduce), post = program(shader.full, withCosts(shader.finish, costs));
    const drawSky = costs.sky !== false, bloom = costs.bloom !== false;
    const clouds = target(1024, 384, false, 11);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // Waves near the horizon are many times longer than wide on screen.
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(2, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    // Bind sets the viewport: a context reused after a rebuild keeps the
    // last viewport of the previous renderer, which would bake a corner only.
    gl.disable(gl.DEPTH_TEST);
    clouds.bind();
    bake.use(); triangle();
    sample(0, clouds.t);
    gl.generateMipmap(gl.TEXTURE_2D);
    const scene = target(width, height, true);
    const chain = [2, 4, 8, 16, 32].map((k) => target(Math.max(1, width / k | 0), Math.max(1, height / k | 0)));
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
    post.use();
    ["scene", "small", "mediumGlow", "wideGlow", "weather"].forEach((key, i) => gl.uniform1i(post.loc(key), i));
    const cam = new Camera();
    const stats = {
      instances: 0, panes: 0, draws: 0, upload: 0, triangles: 0,
      targetBytes: width * height * 6 + 4 * (clouds.w * clouds.h * 4 / 3 + chain.reduce((s, t) => s + t.w * t.h, 0)),
    };
    let world: World | undefined, lights: Lights | undefined, look: Look | undefined;
    let allocatedRows = 0;

    let snow: ReturnType<typeof createSnow> | undefined;
    function setCity(city: City) {
      const next = buildWorld(city);
      const nextLook = lookFromTheme(city.blueprint!.theme);
      if (next.winter) snow ??= createSnow(gl, program);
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
        gl.uniform2f(p.loc("night"), nextLook.moonHalo, nextLook.stars);
      }
    }

    function camera(shot: Shot, ms: number) {
      if (!world) throw Error("场景未就绪");
      return typeof shot === "function" ? shot(cam, aspect, ms) : cam.move(world, aspect, shot, ms);
    }

    function draw(frame: FrameResult, ms: number, view: Shot, reduced = false, weather?: { kind: string; intensity: number }) {
      if (!world || !lights || !look || !release.length) throw Error("场景未就绪");
      camera(view, ms);
      const time = reduced && (world.winter || world.neon || world.noir || world.beacon) ? 0 : ms;
      const direction = world.beacon ? beaconDirection(ms, reduced) : null;
      const fog = weather?.kind === "fog" ? weather.intensity : 0;
      const lens = [cam.focal[0]!, cam.focal[1]!, cam.shift[0]!, cam.shift[1]!] as const;
      lights.update(frame);
      sample(0, atlas);
      const rows = lights.end - lights.first;
      stats.upload = rows * atlasWidth * 4;
      if (rows) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lights.first, atlasWidth, rows, gl.RGBA, gl.UNSIGNED_BYTE, lights.bytes, lights.first * atlasWidth * 4);
      scene.bind();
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
        else if (world.neon) gl.uniform1f(p.loc("trainX"), neonTrainOffset(ms, reduced));
        gl.uniform1f(p.loc("traffic"), reduced ? 0 : ms * 0.001);
        if (direction) gl.uniform3f(p.loc("sweep"), ...direction, fog);
        gl.uniform3fv(p.loc("eye"), cam.eye);
        gl.uniformMatrix3fv(p.loc("basis"), false, cam.basis);
        gl.uniform4f(p.loc("lens"), ...lens);
        gl.uniform1f(p.loc("bustle"), frame.bustle ?? 0);
        gl.bindVertexArray(vao);
        gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0, count);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE);
      if (drawSky) {
        sky.use(); sample(0, clouds.t);
        if (direction) {
          gl.uniform3fv(sky.loc("eye"), cam.eye);
          gl.uniform3f(sky.loc("sweep"), ...direction, fog);
        }
        gl.uniformMatrix3fv(sky.loc("basis"), false, cam.basis);
        gl.uniform4f(sky.loc("lens"), ...lens);
        gl.uniform1f(sky.loc("seconds"), time * 0.001);
        triangle();
      }
      const strength = weather ? (weather.kind === "snow" ? weather.intensity : 0) : .8;
      const points = world.winter && snow ? snow(cam, lens, time, strength) : 0;
      gl.disable(gl.DEPTH_TEST);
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
      if (direction) gl.uniform3f(post.loc("sweep"), ...direction, fog);
      gl.uniform3fv(post.loc("eye"), cam.eye);
      gl.uniformMatrix3fv(post.loc("basis"), false, cam.basis);
      gl.uniform4f(post.loc("lens"), ...lens);
      gl.uniform1f(post.loc("seconds"), time * 0.001);
      const spot = typeof view === "function" ? view.spot(cam, aspect, ms) : null;
      gl.uniform4f(post.loc("spot"), spot?.[0] ?? 0, spot?.[1] ?? 0, spot?.[2] ?? 0, aspect);
      triangle();
      stats.draws = 2 + (shoreCount ? 1 : 0) + (drawSky ? 1 : 0) + (bloom ? chain.length + 2 : 0);
      stats.triangles = stats.instances * 12 + stats.draws - (shoreCount ? 2 : 1);
      if (points) stats.draws++;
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
    return { setCity, draw, paneRects, destroy, stats, cam, gl, width, height, get world() { return world; } };
  }
  try { return init(); } catch (error) { destroy(); throw error; }
}
export type WorldRenderer = ReturnType<typeof createRenderer>;
