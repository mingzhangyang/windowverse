// A word too long for the facades blooms above the roofs instead (U7). The
// world city plans it over its own wide skyline; here it is fitted into the
// sky this frame shape shows and drawn as light behind the towers.
import type { FireworkBounds } from "../fireworks";
import type { FrameResult } from "../renderer";
import { linear } from "./look";
import type { Camera } from "./camera";
import { FAR, NEAR } from "./depth";
import type { Program } from "./snow";

/** The sky above the message plane that a resting frame shows. */
export interface SkyView { x: number; half: number; top: number }
export interface SkyFit { scale: number; x: number; y: number; toX: number; toY: number }

/** Place `b` (world units) in `view`: centred, never enlarged, inside 84% of
 *  the width and below the top edge, so the letter's push keeps it whole. */
export function fitSky(b: FireworkBounds, view: SkyView): SkyFit {
  const w = Math.max(1, b.maxX - b.minX), h = Math.max(1, b.maxY - b.minY);
  const scale = Math.min(1, view.half * 1.68 / w, view.top * .55 / h);
  const x = (b.minX + b.maxX) / 2, y = (b.minY + b.maxY) / 2;
  return { scale, x, y, toX: view.x, toY: Math.min(y, view.top * .9 - h * scale / 2) };
}

const vertex = `#version 300 es
layout(location=0) in vec4 spark; // centre, radius of the glow, energy
layout(location=1) in float hot;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform vec2 plane; // z of the word, distance it stands behind it for depth
out vec2 q;
flat out float energy, heat;
void main(){
  q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  energy=spark.w; heat=hot;
  vec3 v=basis*(vec3(spark.xy+q*spark.z,plane.x)-eye);
  float z=v.z+plane.y;
  gl_Position=vec4(v.xy*lens.xy+lens.zw*v.z,(${(FAR+NEAR)/(FAR-NEAR)}-${2*FAR*NEAR/(FAR-NEAR)}/z)*v.z,v.z);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 q;
flat in float energy, heat;
uniform vec3 ink;
out vec4 pixel;
void main(){
  float d=length(q);
  if(d>1.) discard;
  float soft=fwidth(d), core=1.-smoothstep(.15-soft,.15+soft,d);
  vec3 light=ink*(core+.07*exp(-d*d*9.)*(1.-d))+vec3(heat)*core;
  pixel=vec4(.5*sqrt(light*energy),0.);
}`;

const STRIDE = 5;

/** One instanced draw. The renderer owns the program and the buffer. */
export function createSparks(gl: WebGL2RenderingContext, program: Program, release: (() => void)[]) {
  const sparks = program(vertex, fragment);
  const buffer = gl.createBuffer()!, vao = gl.createVertexArray()!;
  release.push(() => gl.deleteBuffer(buffer), () => gl.deleteVertexArray(vao));
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [i, size] of [[0, 4], [1, 1]] as const) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);
  return (cam: Camera, lens: readonly number[], fw: NonNullable<FrameResult["firework"]>, view: SkyView, K: number, z: number): void => {
    const b = fw.bounds;
    const fit = fitSky({ minX: b.minX * K, maxX: b.maxX * K, minY: b.minY, maxY: b.maxY }, view);
    const data: number[] = [];
    const put = (x: number, y: number, r: number, energy: number, hot: number) => {
      if (energy > .01) data.push(fit.toX + (x * K - fit.x) * fit.scale, fit.toY + (y - fit.y) * fit.scale, r * fit.scale, energy, hot);
    };
    const pitch = fw.pitchY * 1.95;
    for (const s of fw.rockets) put(s.x, s.y, pitch * s.r, Math.min(1, s.a) * 1.7, .3);
    for (const s of fw.sparks) put(s.x, s.y, pitch * s.r, Math.min(1, s.a) * 1.7, s.r >= 1 ? .12 : 0);
    for (const s of fw.flashes) put(s.x, s.y, Math.max(8, s.r * K), Math.min(1, s.a) * .9, 0);
    if (!data.length) return;
    sparks.use();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.uniformMatrix3fv(sparks.loc("basis"), false, cam.basis);
    gl.uniform3fv(sparks.loc("eye"), cam.eye);
    gl.uniform4f(sparks.loc("lens"), lens[0]!, lens[1]!, lens[2]!, lens[3]!);
    gl.uniform2f(sparks.loc("plane"), z, fw.foreground ? -20 : 260);
    gl.uniform3f(sparks.loc("ink"), ...linear(fw.color));
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / STRIDE);
    gl.bindVertexArray(null);
  };
}
