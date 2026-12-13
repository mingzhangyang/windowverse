import { hashSeed, roofEnvelope, type City } from "../../src/engine/city/city";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import type { LayerTransform } from "../../src/engine/renderer/camera";
import { hexToRgb } from "../../src/engine/renderer/renderMath";
import { sculptSkyline } from "../../src/engine/renderer/gl/glSkyline";
import { paintLayers } from "./layers";
import * as shaders from "./shaders";

export const defaults = {
  interior: true, glass: true, spill: true, waves: true, exposure: true, focus: true, bloom: true,
};
export type Effects = typeof defaults;

export function instances(city: City, source: SceneGeom, clear: ReadonlyMap<string, number>) {
  // The production sculptor mutates the projection. Keep the reference
  // pane map intact so the contrast test never silently drops samples.
  const geom = { ...source, winGeom:new Map(source.winGeom),
    buildingRects:new Map([...source.buildingRects].map(([id,r]) => [id,{...r}])) };
  const shapes = sculptSkyline(city, "midnight-gold", geom, clear);
  const walls: number[] = [], panes: number[] = [], keys: string[] = [];
  for (const b of city.buildings) {
    const r = geom.buildingRects.get(b.id)!;
    const z = b.isDisplay ? 1 : 1.15 + (.55 - b.depth) * 1.3;
    const haze = geom.haze.get(b.id)!;
    const display = Number(b.isDisplay);
    const extrusion = Math.min(.22, r.w / geom.horizon * .49);
    const meta = [z, extrusion, haze, display];
    const wall = (x:number, y:number, w:number, h:number, kind=0) => {
      if (h > 0 && w > 0) walls.push(x,y,w,h,z,extrusion*w/r.w,haze,kind);
    };
    let { x,w } = r;
    const { top } = r;
    const shape = shapes.get(b.id);
    if (!shape) wall(x,top,w,r.h);
    else {
      const [left,right,mid,base] = shape;
      wall(x,base,w,geom.horizon-base);
      // Stair-step sloping shoulders, always rounding away from the
      // reserved bays. Keep a continuous wall behind every retained pane.
      const slope = mid === top;
      const tiers = slope ? 6 : mid > top ? 2 : 1;
      let bottom = base;
      for (let i=1;i<=tiers;i++) {
        const edge = slope ? base-(base-top)*i/tiers : i===tiers ? top : mid;
        const cut = slope ? (i-1)/tiers : i;
        x = r.x + left*cut;
        w = r.w - (left+right)*cut;
        wall(x,edge,w,bottom-edge);
        bottom = edge;
      }
    }
    const unit = geom.horizon/562;
    const style = hashSeed(b.id + city.seed) % 5;
    const crown = b.decoRoof?.kind;
    // Group the tallest accents on the centre spire. Alternate low
    // mechanical penthouses, lanterns and open colonnades on the flanks.
    const spire = b.isDisplay && b.antennaHeight > 0;
    const setback = crown === "finial" || spire;
    const rise = Math.max((b.decoRoof?.rise ?? (roofEnvelope(b)-b.height))*geom.scaleY,
      unit*(b.isDisplay ? 16 : 5)) * (b.isDisplay || setback ? 1 : .45+.14*style);
    const tiers = setback ? [.75,.54,.32,.16,.065]
      : b.isDisplay ? (style%2 ? [.89,.63,.45] : [.71,.49,.22])
      : style === 0 ? [.67] : style === 1 ? [.97,.94] : style === 2 ? [.71,.27] : [.77,.55,.4];
    let y = top;
    for (const [i,scale] of tiers.entries()) {
      const dh = rise/tiers.length;
      y -= dh;
      const offset = !b.isDisplay && style===2 ? .1*w : 0;
      const lit = setback || b.isDisplay || style===3 || i===0 && style===1;
      wall(x+w*(1-scale)/2+offset,y,w*scale,dh,lit ? 1 : 4);
    }
    if (spire || crown === "finial" || style===2) {
      const mast = unit*(spire ? 35 : 12);
      const cx = x + w*(!b.isDisplay && style===2 ? .6 : .5);
      wall(cx-unit*.7,y-mast,unit*1.4,mast,2);
      wall(cx-unit*2,y-mast-unit*2,unit*4,unit*4,3);
    }
    for (const win of b.windows) {
      const key = `${b.id}:${win.row}:${win.col}`;
      const r = geom.winGeom.get(key);
      if (!r) continue;
      panes.push(r.x, r.y, r.w, r.h, ...meta);
      keys.push(key);
    }
  }
  return { walls: new Float32Array(walls), panes: new Float32Array(panes), keys };
}

export function createCity(gl: WebGL2RenderingContext, city: City, geom: SceneGeom, clear: ReadonlyMap<string, number>) {
  const { walls, panes, keys } = instances(city, geom, clear);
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
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete city texture");
    const raster = gl.createFramebuffer()!;
    const surface = gl.createRenderbuffer()!;
    cleanup.push(() => gl.deleteFramebuffer(raster), () => gl.deleteRenderbuffer(surface));
    gl.bindFramebuffer(gl.FRAMEBUFFER, raster);
    gl.bindRenderbuffer(gl.RENDERBUFFER, surface);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, surface);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete city target");

    const atlas = gl.createTexture()!;
    cleanup.push(() => gl.deleteTexture(atlas));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintLayers(city.seed));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(post.p);
    gl.uniform1i(post.uniform("atlas"),1);
    gl.uniform1i(post.uniform("scene"),0);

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
        lights[i*4+3] = lamp.isText ? -lamp.brightness : Math.sqrt(lamp.brightness) * scale * 1.45;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, dynamic);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lights);
      gl.bindFramebuffer(gl.FRAMEBUFFER, raster);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(mesh.p);
      gl.uniform2f(mesh.uniform("size"), w, h);
      gl.uniform1f(mesh.uniform("horizon"), geom.horizon);
      gl.uniform3f(mesh.uniform("camera"), camera.s, camera.tx, camera.ty);
      gl.uniform1f(mesh.uniform("time"), ms / 1000);
      gl.uniform1i(mesh.uniform("glass"), +fx.glass);
      gl.uniform1i(mesh.uniform("interior"), +fx.interior);
      gl.uniform1i(mesh.uniform("panes"), 0);
      gl.bindVertexArray(buildings);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, walls.length / 8);
      gl.uniform1i(mesh.uniform("panes"), 1);
      gl.bindVertexArray(windows);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, keys.length);

      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(post.p);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const name of ["spill","waves","exposure","focus","bloom"] as const) {
        gl.uniform1i(post.uniform(name), +fx[name]);
      }
      gl.uniform2f(post.uniform("travel"), camera.tx / w, camera.s);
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
