import { roofEnvelope, type City } from "../../src/engine/city/city";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import type { LayerTransform } from "../../src/engine/renderer/camera";
import { hexToRgb } from "../../src/engine/renderer/renderMath";
import * as shaders from "./shaders";

export const defaults = {
  interior: true, glass: true, spill: true, waves: true, exposure: true, focus: true, bloom: true,
};
export type Effects = typeof defaults;

export function instances(city: City, geom: SceneGeom) {
  const walls: number[] = [], panes: number[] = [], keys: string[] = [];
  for (const b of city.buildings) {
    const { x, top, w, h } = geom.buildingRects.get(b.id)!;
    const z = b.isDisplay ? 1 : 1.15 + (.55 - b.depth) * 1.3;
    const haze = geom.haze.get(b.id)!;
    const display = Number(b.isDisplay);
    const extrusion = Math.min(.18, w / geom.horizon * .34);
    const meta = [z, extrusion, haze, display];
    walls.push(x, top, w, h, ...meta);
    // Deco plots reserve extra headroom for fireworks. Only extrude
    // their authored crown, never the full obstacle envelope.
    const rise = (b.decoRoof?.rise ?? (roofEnvelope(b) - b.height)) * geom.scaleY;
    if (rise > 0) {
      const tiers = b.antennaHeight ? [1.5] : b.decoRoof?.kind === "finial"
        ? [.65*w, .42*w, .19*w, 1.5] : b.decoRoof?.kind === "lantern"
        ? [.72*w, .5*w, .5*w] : [.8*w, .61*w, .38*w];
      const step = rise / tiers.length;
      tiers.forEach((width, i) => walls.push(x + (w-width)/2, top-(i+1)*step, width, step,
        z, extrusion * width/w, haze, display));
    }
    for (const win of b.windows) {
      const key = `${b.id}:${win.row}:${win.col}`;
      const r = geom.winGeom.get(key)!;
      panes.push(r.x, r.y, r.w, r.h, ...meta);
      keys.push(key);
    }
  }
  return { walls: new Float32Array(walls), panes: new Float32Array(panes), keys };
}

export function createCity(gl: WebGL2RenderingContext, city: City, geom: SceneGeom) {
  const { walls, panes, keys } = instances(city, geom);
  const lights = new Float32Array(keys.length * 4);
  const colors = new Map<string, number[]>();
  const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
  const cleanup: (() => void)[] = [];
  const destroy = () => { while (cleanup.length) cleanup.pop()!(); };

  function program(vs: string, fs: string) {
    const p = gl.createProgram()!;
    cleanup.push(() => gl.deleteProgram(p));
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader)!);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)!);
    const locations = new Map<string, WebGLUniformLocation | null>();
    const uniform = (name: string) => {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name));
      return locations.get(name)!;
    };
    return { p, uniform };
  }

  function buffer(data: Float32Array, dynamic = false) {
    const b = gl.createBuffer()!;
    cleanup.push(() => gl.deleteBuffer(b));
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    return b;
  }
  function attribute(index: number, stride: number, offset: number) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, 4, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(index, 1);
  }
  function batch(data: Float32Array) {
    const vao = gl.createVertexArray()!;
    cleanup.push(() => gl.deleteVertexArray(vao));
    gl.bindVertexArray(vao);
    buffer(data);
    attribute(0, 32, 0);
    attribute(1, 32, 16);
    return vao;
  }

  try {
    const mesh = program(shaders.vertex, shaders.fragment);
    const post = program(shaders.screen, shaders.composite);
    const buildings = batch(walls), windows = batch(panes);
    const dynamic = buffer(lights, true);
    attribute(2, 0, 0);
    gl.bindVertexArray(null);

    const target = gl.createFramebuffer()!;
    const scene = gl.createTexture()!;
    const depth = gl.createRenderbuffer()!;
    cleanup.push(() => gl.deleteFramebuffer(target), () => gl.deleteTexture(scene), () => gl.deleteRenderbuffer(depth));
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.bindTexture(gl.TEXTURE_2D, scene);
    gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete city target");

    function draw(frame: FrameResult, camera: LayerTransform, ms: number, fx: Effects) {
      if (gl.isContextLost()) throw Error("WebGL2 context lost");
      lights.fill(0);
      for (let i = 0; i < keys.length; i++) {
        const lamp = frame.lit.get(keys[i]!);
        if (!lamp) continue;
        let rgb = colors.get(lamp.color);
        if (!rgb) {
          rgb = hexToRgb(lamp.color).map(c => c / 255);
          colors.set(lamp.color, rgb);
        }
        const scale = panes[i*8+7] ? .31 + .6 * (frame.bustle ?? 0) : 1;
        lights.set(rgb, i * 4);
        lights[i*4+3] = lamp.isText ? -lamp.brightness : Math.sqrt(lamp.brightness) * scale;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, dynamic);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lights);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(mesh.p);
      gl.uniform2f(mesh.uniform("size"), w, h);
      gl.uniform1f(mesh.uniform("horizon"), geom.horizon);
      gl.uniform3f(mesh.uniform("camera"), camera.s, camera.tx, camera.ty);
      gl.uniform1i(mesh.uniform("glass"), +fx.glass);
      gl.uniform1i(mesh.uniform("interior"), +fx.interior);
      gl.uniform1i(mesh.uniform("panes"), 0);
      gl.bindVertexArray(buildings);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, walls.length / 8);
      gl.uniform1i(mesh.uniform("panes"), 1);
      gl.bindVertexArray(windows);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, keys.length);

      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(post.p);
      if (fx.focus || fx.spill || fx.bloom) gl.generateMipmap(gl.TEXTURE_2D);
      for (const name of ["spill","waves","exposure","focus","bloom"] as const) {
        gl.uniform1i(post.uniform(name), +fx[name]);
      }
      gl.uniform1f(post.uniform("waterline"), 1 - (geom.horizon + camera.ty) / h);
      gl.uniform1f(post.uniform("time"), ms / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const bufferBytes = walls.byteLength + panes.byteLength + lights.byteLength;
    return { draw, destroy, bufferBytes, windows: keys.length };
  } catch (error) {
    destroy();
    throw error;
  }
}
