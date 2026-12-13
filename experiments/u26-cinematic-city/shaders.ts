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
flat out vec4 box;
const vec2 corners[6] = vec2[](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
void main() {
  uv = corners[gl_VertexID % 6];
  int face = gl_VertexID / 6;
  side = float(face);
  box = rect;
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

const noise = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float field(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
`;

export const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in vec4 meta;
flat in vec4 lamp;
flat in float side;
flat in vec4 box;
uniform bool panes, interior, glass;
uniform float time;
uniform vec2 size;
uniform vec3 camera;
out vec4 color;
${noise}
void main() {

  vec2 pos = (box.xy + uv*box.zw) * (720./size.y);
  vec2 dims = box.zw * (720./size.y);
  float rand = hash(box.xy);
  vec3 gold = vec3(1.,.66,.29);
  vec3 cold = vec3(.36,.61,.91);
  float height = 1.-pos.y/562.;
  float edge = min(uv.x,1.-uv.x)*dims.x;
  float y = uv.y*dims.y;
  float z = meta.x;
  float fog = meta.z;
  vec3 c;
  if (panes) {
    bool text = lamp.a < 0.;
    float energy = abs(lamp.a);
    // A few cold offices among the tungsten apartments. Window variation
    // stays fixed in world space when the camera moves.
    vec3 tint = rand > .79 ? vec3(.47,.78,1.) : lamp.rgb * mix(vec3(1.,.7,.39),vec3(1.),rand*1.2);
    c = vec3(.023,.044,.084) * (.58+rand*.68);
    if (interior && !text) {
      float curtain = smoothstep(.03,.19,uv.x) * (1.-smoothstep(.75,.99,uv.x));
      float blind = 1.-.5*step(uv.y,fract(rand*11.)*.62);
      float light = mix(.56,1.14,curtain) * blind;
      if (rand < .4) light *= .55+.45*smoothstep(.04,.18,abs(uv.x-.48));
      energy *= light*(1.-.56*smoothstep(.72,.98,uv.y));
      c += cold*.034*(1.-smoothstep(.04,.3,uv.y));
    }
    c += tint*energy;
    if (text) c = lamp.rgb * min(energy*1.065,1.) * (1.-.037*uv.y);
  } else {
    c = vec3(.032,.048,.093)+cold*height*.145;
    if (side > 0.) {
      c *= .52;
      vec2 bay = fract(vec2(uv.x*7.,pos.y/7.));
      c += cold*.075*step(.88,bay.x);
      if (bay.x>.25 && bay.y>.28 && hash(floor(vec2(uv.x*7.,pos.y/7.)))>.81)
        c += gold*.38;
    } else {
      // Slim bronze mullions and reflected light along the outer bays.
      float rib = 1.-smoothstep(.03,.14,abs(fract(uv.x*8.)-.5));
      c += cold*(.025*rib+.08*exp(-edge*.39));
      c += gold*.52*exp(-edge*.74)*(.32+.68*uv.y);
    }
    if (meta.w == 1.) {
      float rib = fract(uv.x*max(3.,floor(dims.x/4.)));
      c += gold*(.145+.82*step(.55,rib))*(.16+.84*uv.y);
    } else if (meta.w == 4.) {
      c = vec3(.032,.057,.092)+gold*.56*exp(-y*1.32);
      c += gold*.16*step(.75,fract(uv.x*10.));
    } else if (meta.w == 2.) c = cold*.54;
    else if (meta.w == 3.) {
      if (length(uv-.5)>.49) discard;
      c = vec3(1.,.14,.045)*(.75+.25*sin(time*3.));
    } else {
      c += gold*(.72*exp(-1.05*y)+.12*exp(-y*.24));
      c += cold*.24*exp(-abs(y-3.)*1.5);
    }
  }
  if (glass && side == 0. && (!panes || lamp.a >= 0.)) {
    float x = pos.x + camera.y*.42 * 720./size.y;
    float panel = field(vec2(floor(pos.x/7.),.4));
    float gleam = field(vec2(x*.019+pos.y*.003,pos.y*.004));
    c += cold * (pow(gleam,3.)*.125 + panel*.028)*(.35+height);
    c += gold*.14*pow(panel,4.)*smoothstep(.37,.62,1.-height);
  }
  vec3 haze = mix(vec3(.32,.23,.23),vec3(.19,.28,.45),smoothstep(.0,.46,height));
  color = vec4(mix(c,haze,fog*.68), clamp((z-1.)*1.25,0.,1.));
}`;

export const screen = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0.,1.);
}`;

export const composite = `#version 300 es
precision highp float;
uniform sampler2D scene, atlas;
uniform float waterline, time;
uniform vec2 travel;
uniform bool spill, waves, exposure, focus, bloom;
out vec4 color;
${noise}
const vec2 sheet = vec2(1536.,768.);
const vec3 amber = vec3(1.,.58,.21);
float fbm(vec2 p) {
  float v = 0., amp = .52;
  for (int i=0; i<6; i++) {
    v += amp*field(p);
    p = mat2(1.64,1.27,-1.27,1.64)*p + 8.3;
    amp *= .49;
  }
  return v;
}
vec3 sky(vec2 p) {
  p.x -= travel.x*.075;
  vec2 v = p * vec2(1280.,720.);
  vec2 moon = v - vec2(1050.,607.);
  float d = length(moon);
  float u = 1.-p.y;
  vec3 c = mix(vec3(.009,.025,.076),vec3(.123,.238,.407),smoothstep(-.09,.59,u));
  c = mix(c,vec3(.69,.344,.247),smoothstep(.30,.72,u));
  c += vec3(.37,.26,.24) * exp(-3.5*abs(.53-u)-.004*abs(v.x-259.));
  c += vec3(.26,.48,.71)*(.67*exp(-d*.007)+.6*exp(-d*.03));
  // Subpixel star discs with stable centroids and gentle scintillation.
  vec2 tile = floor(v/24.);
  float a = hash(tile);
  vec2 star = fract(v/24.)-vec2(.15+.7*hash(tile+.8),.15+.7*hash(tile+1.6));
  c += vec3(.83,.91,1.)*step(.57,a)*(.66+.23*sin(9.*a+time*.7))
       *exp(-dot(star,star)*mix(2600.,390.,pow(a,8.)));
  if (d<30.) {
    vec2 q = moon/28.;
    float z = sqrt(max(0.,1.-dot(q,q)));
    float maria = fbm(q*3.8+z*.55);
    float detail = .76+.24*smoothstep(.36,.61,maria)+.082*field(q*26.);
    vec3 disc = vec3(1.,.947,.805)*detail*(.96+.18*z-.21*q.x);
    c = mix(c,disc,1.-smoothstep(27.,28.4,d));
  }
  c += vec3(1.,.78,.48)*.27*exp(-abs(d-28.)*.105);
  // Strata of vapour shear at different speeds. Silver light is strongest
  // along the thin moon-facing fringes; the low deck catches the city glow.
  vec2 st = vec2(v.x*.005-time*.021,v.y*.024);
  st.y += .81*field(st*.43)+.18*sin(st.x*1.8)+.42*fbm(st*1.42);
  float n = fbm(st);
  float high = fbm(st*vec2(1.67,2.1)+vec2(time*.023,4.1));
  float cloud = smoothstep(.432,.68,n*.72+high*.28);
  float silver = exp(-d*.008);
  vec3 light = mix(vec3(.15,.205,.32),vec3(.78,.456,.36),smoothstep(.18,.62,u));
  light += silver*vec3(.39,.52,.57);
  float edge = smoothstep(.49,.56,n)-smoothstep(.54,.69,n);
  vec3 vapor = light*(.18+.48*high+.49*edge)+vec3(.1,.082,.079)*edge;
  c = mix(c,vapor,cloud*(.86-.59*exp(-d*.013)));
  c += silver*vec3(.14,.18,.24)*smoothstep(.44,.65,high);
  return c;
}

// The same city texture and quay are seen in the air and in the river.
vec3 cityAt(vec2 p, float lod) {
  vec4 s = textureLod(scene,p,lod);
  vec3 c = s.rgb;
  float y = (p.y-waterline)*720.;
  if (s.a > .99) {
    c = sky(p);
    if (y<415.) {
      vec2 coord = vec2(128.+(p.x-travel.x*.35)*1280.,428.-y);
      vec4 far = textureLod(atlas,coord/sheet,focus ? .77 : .0);
      c = c*(1.-far.a*.82)+far.rgb*.82;
      c += vec3(.28,.147,.069)*exp(-y*.009);
    }
  } else {
    if (focus) c = mix(c,textureLod(scene,p,1.35).rgb,s.a*.44);
    float room = max(0.,1.-max(c.r,max(c.g,c.b)));
    if (spill) c += max(textureLod(scene,p,1.).rgb-.16,0.)*.19*room;
    if (bloom) {
      vec3 halo = textureLod(scene,p,2.).rgb*.195 + textureLod(scene,p,4.).rgb*.36;
      c += max(halo-.051,0.)*room;
    }
    c += vec3(.20,.095,.03)*exp(-max(y,0.)*.022);
  }
  if (y<78.) {
    float x = 640.+((p.x-.5)-travel.x*1.15)*1280./travel.y;
    vec4 coast = textureLod(atlas,vec2(128.+x,520.-y)/sheet,lod);
    c = c*(1.-coast.a)+coast.rgb;
    float pools = field(vec2(x*.027,1.));
    c += amber*exp(-abs(y-15.)*.041)*(.09+.31*pools*pools);
    for (int i=0;i<2;i++) {
      float dir = i==0 ? 1. : -1.;
      float lane = x-dir*time*(i==0 ? 31. : 23.);
      float stepX = i==0 ? 101. : 146.;
      float car = mod(lane,stepX)-stepX*(.3+.36*hash(vec2(floor(lane/stepX),dir)));
      vec2 q = vec2(car,y-10.-dir*1.48);
      vec3 lamp = i==0 ? vec3(.69,.9,1.) : vec3(1.,.09,.016);
      c *= 1.-.8*(1.-smoothstep(4.,6.,abs(car)))*(1.-smoothstep(1.,2.9,abs(q.y-1.)));
      q.x -= dir*4.;
      c += lamp*(1.15*exp(-dot(q,q)*.6)+.6*exp(-length(q*vec2(.43,1.))*.46));
      q.x += dir*8.;
      c += vec3(1.,.06,.008)*exp(-dot(q,q)*.67);
    }
  }
  return c;
}

// A harbour launch. Bow, illuminated cabin, glints and V-shaped wake
// use one position so they remain together during a dolly or a seek.
vec3 launch(vec3 water, vec2 q, float slope) {
  if (q.x < -38. || q.x > 206. || abs(q.y)>47.) return water;
  float trail = max(q.x-12.,0.);
  float wake = abs(abs(q.y)-.073*trail-slope*5.);
  water += vec3(.46,.62,.77)*exp(-wake*.74-trail*.018)*smoothstep(-18.,13.,q.x);
  if (q.y>0.) {
    float dx = q.x+slope*(6.+q.y*1.3);
    float glow = exp(-q.y*.094)*(.48+.47*sin(q.y*2.4+slope*17.));
    water += amber*glow*(1.-smoothstep(12.,22.,abs(dx)));
    water += vec3(.92,.085,.015)*glow*exp(-abs(dx+19.)*.27);
  }
  q.y += .62*sin(time*2.);
  if (q.y<0. && q.y> -6. && q.x<27.+q.y*.42 && q.x> -21.+q.y*1.17)
    water = q.y< -4.9 ? vec3(.57,.34,.16) : vec3(.036,.067,.11);
  if (q.y< -6. && q.y> -13. && abs(q.x)<17.) {
    water = vec3(.094,.108,.14);
    if (q.y> -11.5 && q.y< -7. && fract((q.x+17.)/4.25)>.28) water = vec3(1.,.83,.44);
  }
  if (abs(q.x+8.)<.7 && q.y> -21. && q.y< -13.) water = vec3(.06,.07,.1);
  water += amber*.45*exp(-.29*length(vec2(q.x*.29,q.y+9.)));
  water += vec3(1.,.09,.028)*1.9*exp(-.68*length(q+vec2(20.,6.)));
  water += vec3(.73,.89,1.)*1.5*exp(-.82*length(q+vec2(8.,21.)));
  return water;
}

vec3 river(vec2 p, float depth) {
  vec2 v = p*vec2(1280.,720.);
  float row = depth*720.;
  // Short, overlapping capillary ripples across a longer, travelling swell.
  vec2 q = vec2(v.x*.052, 77.*log(1.+row*.031));
  float swell = field(q*vec2(.16,.32)+vec2(time*.47,time*.83));
  float ripple = field(q+vec2(-time*.84, time*1.56)+swell*2.);
  float chop = field(q*vec2(1.87,2.29)+vec2(time*1.72,-time*.97));
  float slope = waves ? .57*ripple+.29*chop+.14*swell-.5 : 0.;
  float dx = slope*(.002+depth*.158);
  vec2 sampleAt = vec2(p.x+dx,waterline+abs(depth*1.95 + slope*(.005+depth*.53)));
  vec3 mirror = cityAt(sampleAt, .38+depth*3.);
  // A second, glancing reflection stretches quay lights into broken
  // vertical streaks. Sample only the road and lamp strip.
  vec2 road = vec2(p.x+dx*1.65, waterline+(.004+abs(slope)*.062));
  vec3 streak = cityAt(road, .35+depth*3.1);
  float glitter = waves ? smoothstep(.55,.8,ripple*.67+chop*.33) : .12;
  vec3 water = mix(vec3(.034,.066,.093),vec3(.008,.021,.052),depth*4.);
  water += mirror*(.73+glitter*.38)*exp(-3.5*depth);
  water += max(streak-.16,0.)*(.27+glitter*1.4)*exp(-7.*depth);
  water += vec3(.18,.26,.47)*glitter*(.24+.53*exp(-abs(p.x-.82)*25.));
  float boatX = 1440.-mod(259.+time*20.,1600.)+travel.x*1710.;
  return launch(water,vec2(v.x-boatX,row-58.),slope);
}

void main() {
  vec2 size = vec2(textureSize(scene,0));
  vec2 p = gl_FragCoord.xy/size;
  float depth = waterline-p.y;
  vec3 c = depth>0. ? river(p,depth) : cityAt(p,0.);
  if (p.y<.315) {
    vec2 nearUV = vec2(128.+(p.x-travel.x*2.45)*1280.,768.-720.*p.y);
    vec4 bank = textureLod(atlas,nearUV/sheet,focus ? 1.08 : 0.);
    c = c*(1.-bank.a)+bank.rgb;
  }
  if (exposure) {
    float peak = max(c.r,max(c.g,c.b));
    c *= 1.13/(1.+.145*peak);
    vec2 corner = (p-.5)*vec2(1.,1.14);
    c *= 1.-.52*dot(corner,corner);
    c += vec3(.025,.013,.008)*smoothstep(.28,.69,peak);
  }
  c += (hash(gl_FragCoord.xy)-.5)*.012;
  color = vec4(c,1.);
}`;
