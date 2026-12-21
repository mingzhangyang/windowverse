// Snow shares the solid pass's projection and depth buffer. A flake's ID and
// the show clock completely describe its trajectory, even after a seek.
import { type Camera, FAR, NEAR } from "./camera";

type Program = (vs: string, fs: string) => {
  use(): void;
  loc(key: string): WebGLUniformLocation | null;
};

const vertex = `#version 300 es
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform float seconds, pixels, strength;
out float opacity, softness;

float rand(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return float(x) / 4294967296.;
}

void main(){
  uint id=uint(gl_VertexID)*5u;
  float seed=rand(id+3u), size=rand(id+4u);
  float sway=seconds*(.53+.38*seed)+seed*45.;
  vec3 p=vec3(
    mod(3000.*rand(id)+seconds*4.+7.*sin(sway),3000.)-950.,
    mod(1250.*rand(id+1u)-seconds*(14.+18.*size),1250.),
    2250.*rand(id+2u)-650.+3.*cos(.72*sway));
  vec3 v=basis*(p-eye);
  gl_Position=vec4(v.xy*lens.xy+lens.zw*v.z,
    ${(FAR+NEAR)/(FAR-NEAR)}*v.z-${2*FAR*NEAR/(FAR-NEAR)},v.z);

  // Continuous defocus and extinction, with a cap on near-camera fill.
  softness=1.-smoothstep(170.,720.,v.z);
  float diameter=(1.9+3.2*size)*pixels/max(120.,v.z);
  gl_PointSize=clamp(diameter*(1.+.55*softness),2.,16.);
  float fade=smoothstep(80.,225.,v.z)*(1.-smoothstep(850.,1900.,v.z));
  float edges=smoothstep(0.,14.,p.y)*(1.-smoothstep(1170.,1250.,p.y));
  opacity=strength*fade*edges*(.21+.3*seed)*(1.-.41*softness)*min(1.,diameter*.5);
}`;

const fragment = `#version 300 es
precision highp float;
in float opacity, softness;
out vec4 pixel;
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  float falloff=max(0.,1.-dot(q,q));
  float coverage=mix(falloff,falloff*falloff*falloff,softness);
  pixel=vec4(.45,.5,.56,opacity*coverage);
}`;

/** One point draw. The renderer owns the program and releases it on destroy. */
export function createSnow(gl: WebGL2RenderingContext, program: Program) {
  const snow = program(vertex, fragment);
  return (cam: Camera, lens: readonly number[], ms: number, intensity: number): number => {
    if (!(intensity > 0)) return 0;
    const strength = Math.min(1, intensity);
    const count = Math.round(6400 * (.35 + .65 * strength));
    snow.use();
    gl.uniformMatrix3fv(snow.loc("basis"), false, cam.basis);
    gl.uniform3fv(snow.loc("eye"), cam.eye);
    gl.uniform4f(snow.loc("lens"), lens[0]!, lens[1]!, lens[2]!, lens[3]!);
    gl.uniform1f(snow.loc("seconds"), ms * .001);
    gl.uniform1f(snow.loc("pixels"), gl.drawingBufferHeight * lens[1]! * .5);
    gl.uniform1f(snow.loc("strength"), Math.sqrt(strength));
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    // Keep the water flag in scene.a for the reflection pass.
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    return count;
  };
}
