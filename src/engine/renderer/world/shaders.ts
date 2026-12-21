// U26f · Shaders. The rendering techniques are U26e's (one instanced draw,
// a pane-light atlas, sqrt-encoded RGBA8, a three-level glow chain); the
// scene is in world space, the sky and water follow the real camera ray,
// and every hue arrives in `look[]` (look.ts).
import { neonMaterials } from "./neonShaders";
import { noirMaterials } from "./noirShaders";
import { harborAir, harborMaterials, harborVertex, harborWater } from "./harborShaders";
import { lookDefines, LOOK_SLOTS } from "./look";
import { roomScale } from "./lights";
import { FAR, NEAR } from "./camera";

/** Parts the U26c bench can switch off one at a time (`?cost=world`).
 *  Every part is on unless set to false. Same keys as U26e. */
export interface Costs {
  /** Ray-marched room depth, curtains and desks behind lit panes. */
  rooms: boolean;
  /** Sky gradient and neighbouring skyline approximated in the glazing. */
  glass: boolean;
  /** World-space ripples and the reprojected reflection on the river. */
  water: boolean;
  /** The three-level downsample chain and its glow in the composite. */
  bloom: boolean;
  /** The fullscreen sky pass with stars, moon and baked clouds. */
  sky: boolean;
}
export const COST_KEYS = ["rooms", "glass", "water", "bloom", "sky"] as const satisfies readonly (keyof Costs)[];
const DEFINES: Record<keyof Costs, string> = { rooms: "NO_ROOMS", glass: "NO_GLASS", water: "NO_WATER", bloom: "NO_BLOOM", sky: "NO_SKY" };
/** Compile-time switches, so a part that is off costs nothing on the GPU. */
export function withCosts(src: string, costs: Partial<Costs>): string {
  const lines = COST_KEYS.filter((k) => costs[k] === false).map((k) => `#define ${DEFINES[k]}\n`).join("");
  const end = src.indexOf("\n") + 1;
  return src.slice(0, end) + lines + src.slice(end);
}

const DEPTH_A = ((FAR + NEAR) / (FAR - NEAR)).toFixed(6);
const DEPTH_B = (-2 * FAR * NEAR / (FAR - NEAR)).toFixed(4);

// Fullscreen triangle. `ray` is the unnormalised world-space view ray.
export const full = `#version 300 es
uniform mat3 basis;
uniform vec4 lens; // focal.xy, shift.xy
out vec2 uv;
out vec3 ray;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,1.,1.);
  ray=transpose(basis)*vec3((uv*2.-1.-lens.zw)/lens.xy,1.);
}`;

const common = `#version 300 es
precision highp float;
out vec4 pixel;
uniform float winter;
uniform float noir;
#define quiet max(winter,noir)
uniform vec3 look[${LOOK_SLOTS.length}];
${lookDefines}uniform vec4 street; // lamp spacing, lamp z, message plane z, near bank z
float lampOffset(float x){return mod(x,street.x)-.5*street.x;}
float sq(float x){return x*x;}
float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
`;

// Bake a wide cloud field once. Green and blue hold tileable wave slopes.
export const clouds = common + `
in vec2 uv;
vec2 slope(vec2 count){
  vec2 p=uv*count, f=fract(p), i=floor(p), j=mod(i+1.,count);
  vec2 w=f*f*f*(f*(f*6.-15.)+10.);
  float a=hash(i), b=hash(vec2(j.x,i.y)), c=hash(vec2(i.x,j.y)), d=hash(j);
  return 30.*f*f*(1.-f)*(1.-f)*vec2(mix(b-a,d-c,w.y),mix(c-a,d-b,w.x));
}
void main(){
  vec2 p=uv*vec2(12,17);
  p.y+=noise(p*.53)*2.9;
  float f=0., a=.52;
  for(int i=0;i<6;i++){ f+=noise(p)*a; a*=.505; p=p*2.08+3.71; }
  vec2 gradient=slope(vec2(19,15))+.68*slope(vec2(39,29))+.42*slope(vec2(87,63));
  pixel=vec4(f,.5+.29*gradient,1.);
}`;

// Only where the depth buffer is still empty. Stars, moon and clouds are
// fixed to directions, so they hold still through lens shifts and turns.
export const sky = common + harborAir + `
uniform vec3 eye;
in vec2 uv;
in vec3 ray;
uniform sampler2D vapor;
uniform vec4 moon; // direction, angular radius
uniform vec3 night; // halo, stars, seconds
void main(){
  vec3 dir=normalize(ray);
  float e=dir.y;
  float az=atan(dir.x,-dir.z);
  vec3 c=mix(skyHorizon,skyUpper,smoothstep(.0,.22,e));
  c=mix(c,skyTop,smoothstep(.16,.62,e));
  c+=hazeTone*.75*exp(-max(e,0.)*16.);
  float r=length(dir-moon.xyz);
  float halo=night.x/(1.+125.*r*r);
  c+=cool*.6*skyHorizon.b*halo*14.*(1.-.78*winter);
  vec2 grid=vec2(az,e)*57.;
  float k=hash(floor(grid));
  vec2 star=fract(grid)-vec2(.2+.6*k,.2+.6*hash(floor(grid)+.58));
  c+=vec3(.9)*night.y*smoothstep(.82,1.,k)*exp(-dot(star,star)*246.)*.35*smoothstep(.02,.12,e);
  if(r<moon.w*1.1) {
    vec2 q=(dir-moon.xyz).xy;
    float crater=noise(q*185.)*.42+noise(q*352.)*.24;
    c=mix(moonTone*(1.-crater*.47),c,smoothstep(moon.w*.88,moon.w*.93,r));
  }
  float f=texture(vapor,vec2(az*.23+.5+night.z*.001,clamp(e*.84+.36,.002,.998))).r;
  if(winter>.5) f=mix(f,.56,.18);
  f*=1.-.6*noir;
  float edge=smoothstep(.41,.54,f)-smoothstep(.54,.65,f);
  vec3 cloud=mix(hazeTone*1.1,skyUpper*1.4,smoothstep(.04,.3,e));
  c=mix(c,(cloud+cool*halo*.04)*(.28+edge*.89),smoothstep(.45,.72,f)*.81*(1.-.8*noir)*smoothstep(-.02,.05,e));
  if(beacon.y>0.){
    c=mix(c,skyHorizon,.51*sweep.z*exp(-max(0.,e)*4.));
    c+=harborAirlight(eye,dir,8000.);
  }
  pixel=vec4(.5*sqrt(max(c,vec3(0.))),1.);
}`;

export const solidVS = `#version 300 es
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 center;
layout(location=3) in vec4 dimensions;
layout(location=4) in vec4 grid;
layout(location=5) in vec4 windowInfo;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform float trainX;
flat out vec4 shape, cells, pane;
flat out vec3 n;
flat out int kind;
out vec3 pos, local;
void main(){
  kind=int(center.w);
  shape=dimensions; cells=grid; pane=windowInfo;
  n=normal; local=vertex*dimensions.xyz;
  // Collapse the top edge for gables or spires, then shear the
  // snow/roof slab. Transform face normals by the inverse transpose.
  bool winterPart=kind>=12 && kind<20;
  if(winterPart){
    if(vertex.y>0.) local.xz*=1.-grid.xy;
    local.y+=dot(local.xz,grid.zw);
    n.y+=dot(abs(n.xz)*grid.xy,dimensions.xz)*.5/dimensions.y;
    n.xz-=n.y*grid.zw;
    n=normalize(n);
  }
  ${harborVertex}
  pos=center.xyz+local;
  if(winterPart) pos.x+=trainX*windowInfo.x;
  if(kind>=30) pos+=vec3(1.,windowInfo.y,0.)*trainX*windowInfo.x;
  vec3 view=basis*(pos-eye);
  gl_Position=vec4(view.xy*lens.xy+lens.zw*view.z,${DEPTH_A}*view.z${DEPTH_B},view.z);
}`;

// Kinds: 1 message glass, 2 punched stone, 3 crown tier, 4 lit trim and
// lamp heads, 5 far district, 6 ground, 7 dark structure, 8 tree,
// 9 bronze pier and cornice, 10 shopfront, 11 river surface,
// 12 masonry, 13 slate, 14 snow, 15 metal, 16 glazing,
// 17 carriage, 18 cabin light, 19 door. Harbour materials start at 20,
// the neon guideway's at 30.
export const solidFS = common + harborAir + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye;
uniform sampler2D lamps;
uniform float bustle;
void main(){
  if(kind==11){ pixel=vec4(.5*sqrt(waterDeep),0.); return; }
  vec2 wall=vec2(n.x==0.?local.x:local.z, -local.y);
  vec2 span=vec2(n.x==0.?shape.x:shape.z,shape.y);
  vec2 p=wall+span*.5;
  float edge=span.x-abs(wall.x)*2.;
  float moonLit=max(0.,dot(n,vec3(.7,.58,.18)));
  float ground=1.-smoothstep(0.,65.,pos.y);
  float top=step(.5,n.y);
  float haze=clamp((street.z-pos.z-100.)*.00082,0.,.78);
  vec3 c=wallTone*(.57+moonLit*1.3)*(1.-.77*ground);
  ${noirMaterials}${neonMaterials}${harborMaterials} if(kind==14){
    // Moonlit powder, darker packed snow under the overhangs. Use the
    // surface normal for the key and two noise scales for wind ripples.
    vec2 st=local.xz+local.y*vec2(.53,.37);
    float drift=.78+.31*noise(st*.11)+.13*noise(st*.74);
    float skyWeight=max(0.,n.y);
    c=(cool*(.052+.079*skyWeight)+mix(cool,vec3(1.),.52)*.29*moonLit)*drift;
    c*=.62+.38*smoothstep(-.7,.2,n.y);
    c+=accent*.025*ground;
  } else if(kind==12 || kind==13){
    float patina=noise(wall*.22);
    c+=(kind==12?stoneTone:wallTone)*(.35+.96*moonLit+.34*patina);
    c*=.53+.47*smoothstep(0.,5.,p.y);
  } else if(kind==15 || kind==16){
    float rim=1.-abs(dot(n,normalize(eye-pos)));
    c+=cool*(.018*moonLit+.08*sq(rim)+(kind==16?.032:.002));
  } else if(kind==17){
    c=mix(stoneTone,accent*vec3(.36,.073,.12),shape.w)*(.46+.84*moonLit);
  } else if(kind==18){
    float drape=smoothstep(-.48,-.17,wall.x/span.x);
    c=warmRoom*shape.w*(.54+.32*drape+.27*wall.y/span.y);
    if(shape.w<0.) c=accent*vec3(1.,.04,.03);
    if(shape.w>2.) c=mix(accent,vec3(1.),.77)*shape.w;
  } else if(kind==19){
    c=stoneTone*(.75+.9*moonLit)+cool*.032*exp(-edge*2.);
  } else if(kind==4) c=accent*shape.w;
  else if(kind==8) {
    vec2 branch=local.xy/shape.xy;
    float leaves=noise(pos.xy*.65);
    float outline=length(branch)+.16*(noise(pos.xy*.19)-.5)+.12*(leaves-.5);
    if(outline>.44 || n.z<.5) discard;
    c=wallTone*.4*(.36+leaves+moonLit);
    c+=accent*.14*sq(leaves)*smoothstep(.17,.45,outline)*smoothstep(-.4,.32,branch.y-branch.x);
  } else if(kind==7 && shape.w>0.){
    // Stone retaining wall, light falling off below the coping.
    vec2 tile=fract(vec2(pos.x/13.+floor(p.y*.24)*.5,p.y*.24));
    float seam=step(.06,tile.x)*step(.17,tile.y);
    c+=stoneTone*(.28+.72*seam);
    c+=accent*(.48*exp(-p.y*.65)+.17/(1.+sq(lampOffset(pos.x)*.19)))*(.36+.64*seam)*(1.-.85*noir);
  } else if(kind==7) {
    c+=accent*(.014+.12*moonLit+.18*exp(-max(0.,80.-pos.y)*.18));
  } else if(kind==6){
    vec2 d=vec2(lampOffset(pos.x),pos.z-street.y);
    float pool=1./(1.+dot(d,d)*.043);
    vec2 tile=fract(pos.xz/vec2(9.,6.));
    float near=step(street.w-20.,pos.z);
    c+=wallTone*(.32+(1.-near)*smoothstep(-90.,0.,pos.z))+accent*(.82*pool*(1.-near)+.11*exp(-abs(pos.z-street.y)*.14))*(1.-.9*noir);
    c*=.65+.35*step(.07,min(tile.x,tile.y));
    if(quiet>.5) c=c*.51+cool*(.042+.051*noise(pos.xz*.063))*(1.-.47*near);
  } else if(kind==9) {
    float high=smoothstep(.3,.95,pos.y/span.y);
    float bevel=exp(-edge*1.85);
    c+=shape.w*(accent*(.032+.31*bevel+.081*moonLit)+cool*.084*high);
    c+=accent*shape.w*(.5*exp(-p.y*.042)+.24*ground);
  } else if(top>.5){
    c+=cool*(.025+.095*step(3.0,float(kind))*exp(-edge*.61));
  } else if(kind==10){
    float bay=p.x/6.;
    vec2 q=vec2(fract(bay),p.y/span.y);
    float room=hash(vec2(floor(bay),shape.w));
    float frame=smoothstep(.08,.21,min(q.x,1.-q.x));
    float lamp=exp(-sq((q.y-.37)*5.));
    vec3 tone=mix(warmRoom*vec3(1.,.5,.3),cool,step(.78,fract(shape.w+room*.3)));
    c+=tone*frame*step(.23,q.y)*(.16+lamp*.6+room*.2)*(.27+room);
    c*=1.-.62*step(.6,q.y)*step(room,q.x);
  } else if(kind==3) {
    float bay=abs(fract(wall.x/5.5+.5)-.5);
    float flute=1.-smoothstep(.1,.27,bay);
    float height=p.y/span.y;
    float beacon=sq(1.-abs(wall.x)/span.x*1.9);
    float glow=.14+.72*beacon+.52*exp(-edge*.22);
    c+=accent*glow*((.065+flute*.76)*(.28+height)+.4*exp(-p.y*.61));
    c*=.64+.36*n.z;
  } else if((kind==1||kind==2) && n.z>.5){
    vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw;
    vec2 id=floor(cell+.5);
    vec2 origin=cells.xy+id*cells.zw;
    vec2 size=pane.xy;
    vec2 q=p-origin-size*.5;
    vec2 dist=abs(q)-size*.5;
    float sd=max(dist.x,dist.y);
    float aa=max(.02,.52*fwidth(sd));
    float inside=1.-smoothstep(-aa,aa,sd);
    bool valid=id.x>=0.&&id.x<pane.z&&id.y>=0.&&id.y<shape.w;
    int index=valid?int(pane.w+id.y*pane.z+id.x):0;
    vec4 data=texelFetch(lamps,ivec2(index&255,index>>8),0);
    float power=valid?round(data.a*255.):0.;
    bool text=power>=128.;
    vec3 ink=data.rgb*data.rgb;
    vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
    float panel=hash(id+pane.w);
#ifdef NO_GLASS
    float openSky=0.;
    vec3 glass=wallTone*.3;
#else
    // A neighbouring skyline in the glazing: columns share a reflected
    // elevation, each pane tilts slightly.
    float u=ray.x*19.;
    vec2 key=vec2(floor(u),shape.z);
    float column=mix(hash(key),hash(key+vec2(1,0)),smoothstep(.37,.63,fract(u)));
    float openSky=smoothstep(-.045,.08,-ray.y+.115-.21*column+.026*panel);
    float sheen=sq(sin(9.*ray.x+ray.y*1.2+.09*panel));
    vec3 glass=wallTone*.3+cool*.098*openSky*(.24+.76*sheen);
    glass+=accent*.038*sq(column)*(1.-openSky);
#endif
    // A bronze rib every fourth column: a filtered line, so a close-up
    // resolves it instead of magnifying a soft ramp. Same mean as the ramp.
    float bay=abs(fract(cell.x*.25+.125)-.5);
    float ribAA=max(.004,fwidth(bay));
    float rib=smoothstep(.456-ribAA,.456+ribAA,bay);
    float ledge=smoothstep(.25,.49,cell.y-id.y);
    float uplight=exp(-p.y*.033)+.62*exp(-pos.y*.05);
    if(kind==1) {
      c+=cool*.042*openSky+stoneTone*.5*ledge;
    } else {
      c+=stoneTone*(.44+moonLit+ledge*.58);
      c*=.56+.44*smoothstep(-.48,.05,cell.y-id.y);
      glass*=.63;
    }
    if(quiet>.5){
      // Deep window reveals under snowy sills. Keep the display facade
      // quiet behind text; neighbouring dwellings catch more sky.
      c=wallTone*.64+stoneTone*(.33+.47*ledge+.18*panel);
      c*=.59+.41*smoothstep(-.48,.12,cell.y-id.y);
      glass*=kind==1?.25:.57;
    } else c+=accent*(.043+.47*uplight)*rib;
    c*=.66+.34*smoothstep(2.,11.,edge);
    if(beacon.y>0.) {
      c=wallTone*(.68+.5*ledge+.28*rib)+cool*.012*openSky;
      glass*=.39;
    }
    if(text) {
      // Keep coverage inside the luminous pane: the one-pixel street
      // between strokes stays dark, even obliquely.
      inside=1.-smoothstep(-min(1.5*aa,.44*size.x),0.,sd);
      float light=(power-128.)/127.;
      vec2 entry=q/size;
      float core=1.-smoothstep(.10,.54,length(entry*vec2(.71,1.)));
      vec3 source=mix(accent*3.45+.02,mix(accent,vec3(1.),.62)*4.,core);
      glass+=ink*source*light*(.87+.23*panel);
      c*=1.-.38*light;
      float sill=1.-smoothstep(.04,.24,abs(entry.y-.55));
      c+=accent*.102*light*sill*step(abs(entry.x),.5);
    } else if(power>0.){
      float suite=hash(vec2(floor(id.x/3.),id.y)+pane.w);
      float level=power/${roomScale.toFixed(1)};
      float intensity=level*(.36+1.06*suite)*(.64+.66*panel);
      vec2 entry=q/size;
#ifdef NO_ROOMS
      float shade=.8;
#else
      vec2 limit=(.5-sign(ray)*entry)/max(abs(ray),vec2(.001));
      float t=clamp(min(limit.x,limit.y),0.,.86);
      vec2 hit=entry+ray*t;
      float back=smoothstep(.64,.86,t);
      float ceiling=1.-smoothstep(-.37,.02+.18*panel,hit.y);
      float blind=smoothstep(.04,.28,abs(entry.x+.36-panel*.72));
      float desk=smoothstep(.04,.28,hit.y)*step(hit.x,panel-.28);
      float shade=(.41+.45*back+.93*ceiling)*(.38+.62*blind)*(1.-.73*desk);
#endif
      vec3 glow=ink*mix(warmRoom,vec3(1.,.97,.91),suite)*intensity;
      if(quiet>.5){
        glow=mix(glow,cool*intensity*.28,step(.88,suite));
        glass+=glow*shade*(kind==1?.094+.18*bustle:.64);
      } else glass+=glow*shade*(kind==1?.18+.34*bustle:.72);
      float sill=smoothstep(.26,.52,entry.y)*step(abs(entry.x),.56);
      c+=glow*(.049+.13*sill)/(1.+sq(2.*max(0.,sd)));
    }
    c=mix(c,glass,inside);
    if(beacon.y==0.){
      c+=accent*(.15*exp(-edge*.5)+.12*exp(-p.y*.15))*(1.-.92*quiet);
      float beam=1./(1.+sq((abs(wall.x)-span.x*.385)/(.024*span.x+.19*p.y)));
      c+=accent*(kind==1?.36:.14)*beam*exp(-p.y*.047)*(1.-quiet);
    }
    float dx=lampOffset(pos.x);
    c+=accent*(beacon.y>0.?.08:.28)*(1.-.9*noir)*ground/(1.+.009*(dx*dx+pos.y*pos.y));
  } else {
    // Far towers and side walls: lighting by floor and suite.
    vec2 bay=p/vec2(5.2+1.6*fract(shape.w),8.4);
    vec2 id=floor(bay);
    float suite=hash(vec2(floor(id.x*.25),id.y)+shape.x);
    float seed=hash(id+shape.x);
    vec2 border=abs(fract(bay)-.5);
    vec2 paneMask=1.-smoothstep(vec2(.19,.17),vec2(.45,.4),border);
    float mask=paneMask.x*paneMask.y;
    vec3 tone=mix(warmRoom*vec3(.87,.84,.65),cool*.75,step(.62,fract(suite*3.1+shape.w)));
    c+=tone*mask*smoothstep(.78,.97,suite*.73+seed*.41)*(.06+.26*seed);
    c+=cool*(.064*exp(-edge*.42)+.024*moonLit);
    if(kind<=2){
      float rib=step(.8,fract(bay.x*.25));
      c+=accent*(.37*exp(-p.y*.053)+.025)*rib;
      c+=accent*.1*ground*exp(-abs(local.z)*.044);
    }
  }
  if(quiet>.5){
    if(kind==5) c*=.66;
    c=mix(c,skyUpper*1.4+hazeTone*ground*.38,haze);
  } else if(beacon.y==0.) c=mix(c,skyHorizon*1.1+accent*.088*ground,haze);
  else {
    if(kind==5) c*=.38;
    if(kind==2 || kind==1) c*=n.z>.5 ? 1. : .38;
    if(kind==6 && pos.z<0.) c*=.38;
    if(kind==6 && pos.z>=street.w){
      float depth=pos.z-street.w;
      vec2 courses=vec2(pos.x/28.+floor(depth/13.)*.5,depth/13.);
      vec2 edge=min(fract(courses),1.-fract(courses));
      float seam=smoothstep(.004,.024,min(edge.x,edge.y));
      float wet=.61+.17*hash(floor(courses))+.22*noise(pos.xz*.092);
      float dist=mod(local.x-62.+72.5,145.)-72.5;
      float light=.22/(1.+sq(dist*.084)+sq((depth-14.)*.042));
      c=(cool*.036*exp(-depth*.009)+accent*light)*wet*(.59+.41*seam);
    }
    if(kind==28) haze=0.;
    c=mix(c,skyHorizon*1.24,haze*smoothstep(0.,1900.,-pos.z));
    if(kind==7 || kind==4) c*=.38;
    float fog=exp(-max(pos.y,0.)*.013)*sweep.z*smoothstep(200.,1450.,length(pos-eye));
    c=mix(c,skyHorizon,(kind==1?.18:.58)*fog);
    if(pos.y>270. || pos.z<-200.) c+=harborAirlight(eye,normalize(pos-eye),length(pos-eye));
  }
  // Alpha: 1 city, .5 near promenade (not mirrored), 0 river surface.
  pixel=vec4(sqrt(max(c,vec3(0.)))*.5,pos.z>street.w-30.?.5:1.);
}`;

export const reduce = common + `
in vec2 uv;
uniform sampler2D source;
uniform vec2 delta;
void main(){
  vec2 d=delta;
  vec4 c=texture(source,uv+d)+texture(source,uv-d)
    +texture(source,uv+vec2(d.x,-d.y))+texture(source,uv+vec2(-d.x,d.y));
  pixel=vec4(max(vec3(0.),c.rgb*.25-.044*step(.9,c.a*.25)),c.a*.25);
}`;

export const finish = common + harborAir + `
in vec2 uv;
in vec3 ray;
uniform sampler2D scene, small, mediumGlow, wideGlow, weather;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform float seconds;
// Close-up shade around the opening pane: uv centre, strength, frame aspect.
uniform vec4 spot;
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
vec3 surface(){
  vec3 view=normalize(ray);
  vec3 hit=eye+ray*((${(-7).toFixed(1)}-eye.y)/min(-.0001,ray.y));
  float reach=max(0.,hit.z);
  vec2 st=hit.xz;
  st.x+=st.y*.47;
  st.y+=st.x*.12;
  vec2 a=texture(weather,st/vec2(621,176)+seconds*vec2(.008,-.023)).gb-.5;
  vec2 b=texture(weather,(st+st.yx*vec2(.53,-.29)+a*7.)/vec2(320,87)-seconds*vec2(.014,.036)).gb-.5;
  vec2 slope=(a+.76*b)*(1.-.31*quiet);
  vec3 normal=normalize(vec3(slope.x*.077,1.,slope.y*.18));
  vec3 reflected=reflect(view,normal);
  vec3 city=vec3(0.);
#ifndef NO_WATER
  // Intersect the reflected ray with the message plane and reproject that
  // point, so reflections follow every camera move.
  float toPlane=(street.z-hit.z)/min(-.0001,reflected.z);
  vec3 v=basis*(hit+reflected*toPlane-eye);
  if(reflected.z<0. && v.z>1.){
    vec2 p=.5+.5*(v.xy/v.z*lens.xy+lens.zw);
    vec2 inner=1.-smoothstep(vec2(.48),vec2(.5),abs(p-.5));
    float visible=inner.x*inner.y;
    if(visible>0.){
      vec4 mirror=texture(scene,p);
#ifdef NO_BLOOM
      vec3 soft=vec3(.088);
#else
      vec3 soft=2.*texture(mediumGlow,p).rgb+.088;
#endif
      city=mix(soft*soft,4.*mirror.rgb*mirror.rgb,.225);
      city*=smoothstep(.54,.94,mirror.a)*visible;
    }
  }
#endif
  float grazing=clamp(1.+dot(view,normal),0.,1.);
  float fresnel=.027+.973*sq(sq(grazing))*grazing;
  vec3 water=mix(waterDeep,city+waterSheen,fresnel);
#ifndef NO_WATER
  // Break the row of quay lamps into vertical paths on the waves.
  vec2 direction=reflected.xy/max(.12,-reflected.z);
  float foot=hit.x+(hit.z-street.y)*direction.x;
  float offset=lampOffset(foot);
  float spread=2.8+reach*.016;
  float path=1./(1.+sq(offset/spread));
  float glint=sq(sq(max(0.,.39+1.26*slope.y)));
  float lampPower=exp(-reach*.0048)*(.57+.34*sin((foot-offset)*.041));
  if(beacon.y>0.) lampPower*=.36;
  water+=accent*lampPower*(1.-.52*winter)*(1.-.85*noir)*(.01+path*(.032+2.3*glint));
  water+=cool*.13*glint*(1.-.93*noir);
  ${harborWater}
#endif
  return water;
}
void main(){
  vec4 raw=texture(scene,uv);
  vec3 c;
#ifdef NO_BLOOM
  vec3 wide=vec3(0.), bloom=vec3(0.);
#else
  vec3 wide=texture(wideGlow,uv).rgb;
  vec3 bloom=texture(small,uv).rgb*.21+texture(mediumGlow,uv).rgb*.24+wide*.29;
#endif
  if(raw.a<.25){
#ifdef NO_WATER
    c=waterDeep;
#else
    c=surface();
#endif
    c+=accent*.21*wide.r*exp(-max(0.,-normalize(ray).y)*60.);
    // Snow blends into the deep-water placeholder before reflection.
    if(winter>.5) c+=max(vec3(0.),raw.rgb*raw.rgb*4.-waterDeep);
  }else{
    c=raw.rgb*raw.rgb*4.;
    c+=(bloom*bloom*1.16+bloom*accent*.123)*(1.-.34*winter);
  }
  vec2 a=uv-.5;
  c*=1.-.75*dot(a,a);
  vec3 shown=sqrt(aces(c));
  if(spot.z>0.){
    // Production's crop shade: clear at the pane, .72 at 42% of the
    // radius, .92 at its edge (0.48 of the longer side) and beyond.
    float d=length((uv-spot.xy)*vec2(spot.w,1.))/(.48*max(spot.w,1.));
    float shade=d<.42?.72*d/.42:mix(.72,.92,clamp((d-.42)/.58,0.,1.));
    shown=mix(shown,sqrt(aces(skyTop*.35)),shade*spot.z);
  }
  pixel=vec4(shown,1.);
}`;
