// Screen-space fronts are lifted onto planes at distance z. Perspective
// division restores the authored pane grid exactly at the reference pose.
export const vertex = `#version 300 es
layout(location=0) in vec4 rect;
layout(location=1) in vec4 info; // z, extrusion, haze, display
layout(location=2) in vec4 light;
uniform vec2 size;
uniform float horizon;
uniform vec3 camera;
uniform bool panes;
out vec2 uv;
flat out vec4 meta;
flat out vec4 lamp;
flat out float side;
const vec2 corners[6] = vec2[](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
void main() {
  uv = corners[gl_VertexID % 6];
  int face = gl_VertexID / 6;
  side = float(face);
  meta = info;
  lamp = light;
  vec2 anchor = vec2(size.x * .5, horizon);
  vec2 st = face == 0 ? uv : vec2(float(face-1), uv.y);
  float z = info.x + (face == 0 ? 0. : uv.x * info.y);
  vec2 world = (rect.xy + st * rect.zw - anchor) * info.x;
  vec2 p = (world * camera.x + camera.yz) + anchor * z;
  // Monotonic clip depth. LEQUAL lets a pane sit on its own wall.
  gl_Position = vec4((p / size * 2. - z) * vec2(1,-1), z - 1.6, z);
}`;

export const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in vec4 meta;
flat in vec4 lamp;
flat in float side;
uniform bool panes, interior, glass;
out vec4 color;
void main() {
  float fog = meta.z;
  vec3 c = mix(vec3(.102,.166,.238), vec3(.037,.065,.112), uv.y);
  if (panes) {
    bool text = lamp.a < 0.;
    float energy = abs(lamp.a);
    if (interior && !text) {
      // Recessed sill, curtain and a cool ceiling band.
      energy *= .63 + .37 * smoothstep(.04,.4,uv.x) * (1.-smoothstep(.68,.96,uv.y));
      c += vec3(.015,.022,.03) * (1.-smoothstep(.1,.28,uv.y));
    }
    // Leave headroom for bright strokes instead of clipping individual channels.
    c = text ? lamp.rgb * min(energy,.98) : c * .32 + lamp.rgb * energy;
  } else {
    if (side > 0.) {
      c *= .46;
      c += .028 * step(.8,fract(uv.x*9.));
    }
    float edge = min(uv.x,1.-uv.x);
    vec3 brass = vec3(.86,.56,.22);
    c += brass * .27 * (1.-smoothstep(0.,.012,edge));
    // Lit cornices stay about two pixels high even on shallow setbacks.
    float roof = uv.y / max(fwidth(uv.y),.0001);
    c += brass * (1.-smoothstep(.45,2.,roof)) * (.64+.36*step(.5,fract(uv.x*18.)));
    float base = (1.-uv.y) / max(fwidth(uv.y),.0001);
    c += brass * exp(-.34*base) * step(.7,fract(uv.x*23.));
  }
  if (glass && (!panes || lamp.a >= 0.)) {
    float stripe = fract(gl_FragCoord.x*.006 - gl_FragCoord.y*.002 + meta.x);
    c += vec3(.035,.05,.074) * smoothstep(.68,1.,stripe);
  }
  color = vec4(mix(c,vec3(.24,.30,.39),fog), clamp((meta.x-1.)*1.25,0.,1.));
}`;

export const screen = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0.,1.);
}`;

export const composite = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform float waterline, time;
uniform bool spill, waves, exposure, focus, bloom;
out vec4 color;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec3 sky(vec2 p, float aspect) {
  vec3 c = mix(vec3(.008,.031,.09),vec3(.21,.27,.36),pow(1.-p.y,1.5));
  vec2 v = p * vec2(aspect,1.);
  float d = length(v - vec2(.82*aspect,.86));
  c += vec3(1.,.94,.76) * (.82*(1.-smoothstep(.023,.025,d))+.23*exp(-24.*d));
  vec2 grid = v * 54.;
  c += .58 * step(.963,hash(floor(grid))) * (1.-smoothstep(.01,.09,length(fract(grid)-.5)));
  return c;
}
void main() {
  vec2 size = vec2(textureSize(scene,0));
  vec2 p = gl_FragCoord.xy / size;
  float depth = waterline - p.y;
  bool water = depth > 0.;
  if (water) {
    p.y = waterline + depth / .55;
    if (waves) {
      float row = gl_FragCoord.y;
      float ripple = sin(row*.65+time*1.6+p.x*33.) + sin(row*.23-time+p.x*51.);
      p += vec2(ripple,hash(vec2(row,floor(p.x*80.)))-.5) * (.002+.042*depth);
    }
  }
  vec4 s = textureLod(scene,p,0.);
  vec3 c = s.a > .99 ? sky(p,size.x/size.y) : s.rgb;
  if (focus && s.a < .99) c = mix(c,textureLod(scene,p,1.5).rgb,s.a*.64);
  float headroom = 1.-max(c.r,max(c.g,c.b));
  if (spill && s.a < .99) c += max(textureLod(scene,p,1.).rgb-.18,0.)*.21 * headroom;
  if (bloom) {
    vec3 halo = textureLod(scene,p,2.).rgb*.29 + textureLod(scene,p,4.).rgb*.25;
    c += max(halo-.054,0.)*headroom;
  }
  if (water) c = vec3(.023,.055,.096) + c * .52 * exp(-5.*depth);
  if (exposure) c = 1.12*c / (1.+.15*max(c.r,max(c.g,c.b)));
  color = vec4(c,1.);
}`;
