// Rain falls through the same space as the city: each streak is a short line
// in the world, so near drops are long and quick, far ones a fine veil, and
// towers hide what falls behind them. A drop's number and the show clock
// describe its path completely, even after a seek.
import type { Camera } from "./camera";
import { FAR, NEAR } from "./depth";
import type { Program } from "./snow";
import type { World } from "./world";

const vertex = `#version 300 es
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens, message; // message facade: left, right, top, plane
uniform float seconds, pixels, strength;
out vec2 q;
out float opacity;
float rand(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return float(x) / 4294967296.;
}
void main(){
  uint id=uint(gl_InstanceID)*4u;
  float size=rand(id+3u);
  vec3 fall=vec3(.11,1.,0.);
  float height=mod(1250.*rand(id+1u)-seconds*(620.+320.*size),1250.);
  vec3 p=vec3(3000.*rand(id)-1020.,0.,2250.*rand(id+2u)-650.)+fall*height;
  q=vec2(gl_VertexID&1,gl_VertexID>>1);
  vec3 v=basis*(p+fall*(16.+24.*size)*q.y-eye);
  float across=.42*pixels/max(60.,v.z), wide=max(across,1.3);
  float frame=2.*pixels/lens.x;
  gl_Position=vec4(v.xy*lens.xy+lens.zw*v.z+vec2((q.x-.5)*2.*wide/frame*v.z,0.),
    ${(FAR+NEAR)/(FAR-NEAR)}*v.z-${2*FAR*NEAR/(FAR-NEAR)},v.z);
  opacity=strength*(.24+.3*size)*min(1.,across/1.3)*smoothstep(90.,260.,v.z)*(1.-smoothstep(1000.,1900.,v.z));
  // Hold back over the lines of text: only what is seen through this drop counts.
  vec3 seen=eye+(p-eye)*(eye.z-message.w)/max(1.,eye.z-p.z);
  if(p.z>message.w && seen.x>message.x && seen.x<message.y && seen.y>0. && seen.y<message.z) opacity*=.4;
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 q;
in float opacity;
out vec4 pixel;
void main(){
  float edge=q.x*2.-1.;
  pixel=vec4(.44,.49,.57,opacity*(1.-edge*edge)*smoothstep(1.,.35,q.y)*smoothstep(0.,.12,q.y));
}`;

/** One instanced draw without buffers. The renderer owns the program. */
export function createRain(gl: WebGL2RenderingContext, program: Program) {
  const rain = program(vertex, fragment);
  return (cam: Camera, lens: readonly number[], world: World, ms: number, amount: number): void => {
    rain.use();
    gl.uniformMatrix3fv(rain.loc("basis"), false, cam.basis);
    gl.uniform3fv(rain.loc("eye"), cam.eye);
    gl.uniform4f(rain.loc("lens"), lens[0]!, lens[1]!, lens[2]!, lens[3]!);
    gl.uniform4f(rain.loc("message"), world.textLeft, world.textRight, world.textTop, world.plane);
    gl.uniform1f(rain.loc("seconds"), ms * .001);
    gl.uniform1f(rain.loc("pixels"), gl.drawingBufferHeight * lens[1]! * .5);
    gl.uniform1f(rain.loc("strength"), .55 + .45 * amount);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(7600 * (.15 + .85 * amount)));
  };
}
