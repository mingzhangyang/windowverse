// U26f · Shaders. The rendering techniques are U26e's (one instanced draw,
// a pane-light atlas, sqrt-encoded RGBA8, a three-level glow chain); the
// scene is in world space, the sky and water follow the real camera ray,
// and every hue arrives in `look[]` (look.ts).
import {
  hills, quayLights, canopy, residentialMaterials, adjacentLight, reveals,
  residentialSide, ferryMaterials, riverSurface, nearLeaves,
} from "./waterfrontShaders";
import { neonMaterials } from "./neonShaders";
import { noirMaterials } from "./noirShaders";
import { harborAir, harborMaterials, harborVertex, harborWater } from "./harborShaders";
import { airMaterials, carVertex, district, foliage, promenade, snowfield, streets } from "./streetShaders";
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
uniform float noir, waterfront;
#define quiet max(winter,noir)
uniform vec3 look[${LOOK_SLOTS.length}];
${lookDefines}uniform vec4 street; // lamp spacing, lamp z, message plane z, near bank z
${quayLights}
float lampOffset(float x){return waterfront>.5?x-quayLight(x).x:mod(x,street.x)-.5*street.x;}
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
// Interleaved gradient noise, one 8-bit step wide. A fixed pattern, so the
// same frame is always the same pixels.
float dither(){return (fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;}
uniform vec4 moon; // direction, angular radius
uniform vec3 night; // halo, stars, phase of the moon
// Clear air in a direction: the sky pass, aerial perspective, the glazing
// and the river all read this one function, so they always agree.
vec3 air(vec3 dir){
  float e=max(dir.y,0.);
  vec3 c=mix(skyHorizon,skyUpper,smoothstep(.0,.22,e));
  c=mix(c,skyTop,smoothstep(.16,.62,e));
  c+=hazeTone*.34*exp(-e*13.);
  c+=accent*skyHorizon.b*.23*exp(-e*17.)*(1.-quiet);
  vec3 d=dir-moon.xyz;
  float r2=dot(d,d);
  float halo=night.x*(.54/(1.+62.*r2)+.8/(1.+900.*r2));
  return c+cool*skyHorizon.b*halo*4.6*(1.-.6*winter);
}
// What fog and driven rain are made of: the horizon's light and the city's.
vec3 fogTone(){return skyHorizon+hazeTone*.45+accent*.02*(1.-noir);}
`;

// Bake once, tileable in both axes: red is cloud density, green and blue
// hold wave slopes. The mip chain filters both.
export const clouds = common + `
in vec2 uv;
vec2 slope(vec2 count){
  vec2 p=uv*count, f=fract(p), i=floor(p), j=mod(i+1.,count);
  vec2 w=f*f*f*(f*(f*6.-15.)+10.);
  float a=hash(i), b=hash(vec2(j.x,i.y)), c=hash(vec2(i.x,j.y)), d=hash(j);
  return 30.*f*f*(1.-f)*(1.-f)*vec2(mix(b-a,d-c,w.y),mix(c-a,d-b,w.x));
}
float tiled(vec2 p,vec2 n){
  vec2 i=mod(floor(p),n), j=mod(i+1.,n), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(vec2(j.x,i.y)),f.x),mix(hash(vec2(i.x,j.y)),hash(j),f.x),f.y);
}
void main(){
  vec2 n=vec2(9,6), p=uv*n;
  p+=vec2(tiled(p+.7,n),tiled(p+3.1,n))*1.5;
  float f=0., a=.51;
  for(int i=0;i<7;i++){ f+=tiled(p,n)*a; a*=.5; p=p*2.+vec2(3,1); n*=2.; }
  vec2 gradient=slope(vec2(19,15))+.68*slope(vec2(39,29))+.42*slope(vec2(87,63));
  pixel=vec4(f,.5+.29*gradient,1.);
}`;

// Only where the depth buffer is still empty. Stars, moon and clouds are
// fixed to directions, so they hold still through lens shifts and turns.
export const sky = common + harborAir + `
uniform vec3 eye;
uniform mat3 basis;
uniform float seconds;
in vec2 uv;
in vec3 ray;
uniform sampler2D vapor;
float density(vec2 st){ return textureLod(vapor,st,0.).r; }
vec3 starField(vec3 dir,float scale,float rarity){
  vec2 grid=vec2(atan(dir.x,-dir.z),dir.y)*scale, id=floor(grid);
  float k=hash(id), tint=hash(id+7.3);
  vec2 q=fract(grid)-vec2(.2+.6*hash(id+.58),.2+.6*hash(id+3.17));
  // Magnitudes follow a steep curve: a few bright stars over many faint.
  float power=pow(max(0.,(k-rarity)/(1.-rarity)),9.);
  float size=scale*(.00036+.0003*power);
  vec3 tone=mix(vec3(1.,.8,.62),vec3(.72,.84,1.),tint);
  return tone*(.07+1.7*power)*step(rarity,k)*exp(-dot(q,q)/(size*size));
}
void main(){
  vec3 dir=normalize(ray);
  float e=dir.y;
  vec3 c=air(dir);
  vec3 stars=starField(dir,46.,.8);
  stars+=.55*starField(dir,97.,.66);
  // The disc is measured in the image plane, so an off-axis or shifted lens
  // keeps it round.
  vec3 v=basis*dir, m=basis*moon.xyz;
  vec2 q=v.xy/v.z-m.xy/max(.01,m.z);
  float r=m.z>0.&&moon.w>0.?length(q)/moon.w:9.;
  c+=stars*night.y*smoothstep(.015,.2,e)*smoothstep(1.,3.2,r);
  if(r<1.04){
    vec2 s=q/moon.w;
    float limb=sqrt(max(0.,1.-dot(s,s)));
    vec2 g=s/(.62+.38*limb);
    // Broad maria, then highland mottling and two rayed craters.
    vec2 m1=g+.22*vec2(noise(g*3.1+2.),noise(g*3.1+8.))-.11;
    float maria=exp(-3.6*dot(m1-vec2(-.34,.3),m1-vec2(-.34,.3)))+.8*exp(-9.*dot(m1-vec2(.3,.34),m1-vec2(.3,.34)))
      +.75*exp(-11.*dot(m1-vec2(.46,.02),m1-vec2(.46,.02)))+.6*exp(-7.*dot(m1-vec2(-.42,-.2),m1-vec2(-.42,-.2)));
    maria=smoothstep(.36,.95,maria*(.72+.5*noise(g*5.3+9.)));
    float rough=noise(g*9.)*.5+noise(g*21.)*.3+noise(g*43.)*.2;
    float ray1=exp(-dot(g-vec2(-.12,-.68),g-vec2(-.12,-.68))*30.);
    float ray2=exp(-dot(g-vec2(-.42,.12),g-vec2(-.42,.12))*90.);
    float albedo=(1.-.47*maria)*(.8+.34*rough)+.2*ray1+.16*ray2;
    // The terminator, and earthshine on the night side.
    float day=dot(vec3(s,limb),vec3(-sin(night.z),0.,cos(night.z)));
    c=mix(c,moonTone*.56*albedo*(.62+.38*limb)*mix(.05,1.,smoothstep(-.05,.3,day)),1.-smoothstep(.975,1.02,r));
  }
  // One cloud deck seen in perspective: banks flatten and close up towards
  // the horizon. Density towards the moon shades each bank's far side.
  float lift=max(e,0.)+.2;
  vec2 st=vec2(dir.x,dir.z)/lift*vec2(.115,.17)+vec2(.31+seconds*.0011,.08);
  float f=density(st)*.76+density(st*2.7+.37)*.24;
  vec2 to=normalize(moon.xz/(moon.y+.2)-dir.xz/lift+1e-4)*vec2(.011,.017);
  float beyond=density(st+to)*.76+density((st+to)*2.7+.37)*.24;
  if(winter>.5) f=mix(f,.56,.18);
  float cover=smoothstep(.43,.66,f)*(1.-.86*noir)*smoothstep(.015,.19,e);
  float thin=1.-smoothstep(.43,.62,f);
  float glow=night.x*(.8/(1.+26.*dot(dir-moon.xyz,dir-moon.xyz)));
  vec3 body=mix(hazeTone*.8+skyHorizon*.35,skyUpper*.95,smoothstep(.03,.34,e));
  float rim=clamp((f-beyond)*7.+.32,0.,1.);
  vec3 cloud=body*(.42+.5*rim)+cool*skyHorizon.b*glow*(1.1*rim+2.7*thin);
  c=mix(c,cloud,cover*.86);
  if(waterfront>.5){
    vec2 cirrus=vec2(dir.x*1.45,e*5.1-dir.x*.65)+seconds*.001;
    float wisps=.54*density(cirrus)+.29*density(2.7*cirrus)+.17*density(5.3*cirrus);
    c*=.7+.45*wisps;
    c+=hazeTone*.42*smoothstep(.5,.77,wisps);
  }
  ${hills}
  c=mix(c,fogTone(),sweep.z*(.22+.62*exp(-max(0.,e)*5.)));
  if(beacon.y>0.) c+=harborAirlight(eye,dir,8000.);
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),.75);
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
uniform float trainX, traffic, ferryOffset;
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
  if(kind>=53 && kind<=56) pos.x+=ferryOffset;
  ${carVertex}
  vec3 view=basis*(pos-eye);
  gl_Position=vec4(view.xy*lens.xy+lens.zw*view.z,${DEPTH_A}*view.z${DEPTH_B},view.z);
}`;

// Kinds: 1 message glass, 2 punched stone, 3 crown tier, 4 lit trim and
// lamp heads, 5 far district, 6 ground, 7 dark structure, 8 tree,
// 9 bronze pier and cornice, 10 shopfront, 11 river surface,
// 12 masonry, 13 slate, 14 snow, 15 metal, 16 glazing,
// 17 carriage, 18 cabin light, 19 door. Harbour materials start at 20,
// neon crowns at 30, noir masses at 40, street life at 50.
// Two programs share this source. SHORE holds the camera's own bank and the
// traffic, so the many window pixels never carry their materials.
export const solidFS = common + harborAir + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye;
uniform sampler2D lamps;
uniform float bustle;
uniform vec4 lens;
#define ROOM_SCALE ${roomScale.toFixed(1)}
${adjacentLight}
#ifdef SHORE
${foliage}
${canopy}
#endif
void main(){
  if(kind==11){ pixel=vec4(.5*sqrt(waterDeep),0.); return; }
  vec2 wall=vec2(n.x==0.?local.x:local.z, -local.y);
  vec2 span=vec2(n.x==0.?shape.x:shape.z,shape.y);
  vec2 p=wall+span*.5;
  float edge=span.x-abs(wall.x)*2.;
  float moonLit=max(0.,dot(n,vec3(.7,.58,.18)));
  float ground=1.-smoothstep(0.,65.,pos.y);
  float top=step(.5,n.y);
  // Extinction reaches one, so the ground dissolves into the sky behind it.
  float haze=1.-exp(-max(0.,street.z-pos.z-100.)*.00092);
  vec3 toEye=normalize(eye-pos);
  float roofEdge=min(shape.x*.5-abs(local.x),shape.z*.5-abs(local.z));
  vec3 c=wallTone*(.57+moonLit*1.3)*(1.-.77*ground);
#ifdef SHORE
  ${ferryMaterials} ${airMaterials} if(kind==8){
    vec2 q=local.xy/shape.xy;
    c=waterfront>.5?garden(q,pos,shape.w):leaves(q,pos,shape.w,moonLit);
  } else {
    ${snowfield}
    ${promenade}
  }
#else
  ${residentialMaterials} ${noirMaterials}${neonMaterials}${harborMaterials} ${district}if(kind==14){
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
  } else if(kind==4) {
    // Emitters: a hot core in the lamps; trim lights its edge, not its roof.
    c=accent*shape.w;
    if(shape.w>=1.6) c=mix(c,vec3(shape.w),.42*(1.-smoothstep(.0,.5,length(wall/span))));
    if(top>.5) c*=.1+.9*exp(-max(0.,roofEdge)*.9);
  }
  else if(kind==7 && shape.w>0.){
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
    ${streets}
  } else if(kind==9) {
    float high=smoothstep(.3,.95,pos.y/span.y);
    float bevel=exp(-edge*1.85);
    // Floodlit from the cornice and from the street, dim between them.
      float wash=.13+.95*exp(-p.y*.028)+.5*exp(-pos.y*.022);
      c+=shape.w*(accent*((.032+.31*bevel)*wash+.081*moonLit)+cool*.084*high);
    c+=accent*shape.w*(.5*exp(-p.y*.042)+.24*ground);
    if(top>.5){
      // Roof deck: gravel inside a lit parapet.
      c=wallTone*(.5+.5*moonLit)*(.8+.4*noise(pos.xz*.6))+cool*.02;
      c+=accent*shape.w*.34*exp(-max(0.,roofEdge)*.8);
    }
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
    // Limestone fluting under floodlights on the ledge below: hot at the
    // lamps, falling off upwards, with moonlight on the faces turned to it.
    float bay=abs(fract(wall.x/5.5+.5)-.5), soft=fwidth(wall.x)/5.5;
    float flute=1.-smoothstep(.16-soft,.24+soft,bay);
    float rise=shape.y*.5+local.y;
    float lampX=abs(fract(wall.x/11.+.5)-.5)*11.;
    float pool=exp(-rise*.21)*(.55+.9*exp(-sq(lampX)*.1));
    float wash=.09+.3*exp(-rise*.07)+.95*pool;
    vec3 light=mix(accent,vec3(1.,.93,.8),(.12+.4*pool)*(1.-quiet));
    c=(stoneTone*1.4+wallTone)*(.3+moonLit)+cool*.05*moonLit;
    c+=light*wash*(.3+.7*flute)*(.55+.45*n.z);
    c*=.7+.3*smoothstep(0.,.8,edge);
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
    // The far bank and its sky mirrored in the glazing. Each pane sits a
    // hair out of true, so the picture breaks along the mullions.
    float u=ray.x*13.+shape.x*.07;
    float column=mix(hash(vec2(floor(u),3.)),hash(vec2(floor(u)+1.,3.)),smoothstep(.42,.58,fract(u)));
    float rise=-ray.y+.018*(panel-.5);
    float openSky=smoothstep(-.03,.035,rise-.012-.1*column);
    float cosine=clamp(dot(toEye,n),0.,1.);
    float fresnel=.1+.9*sq(sq(1.-cosine))*(1.-cosine);
    vec3 mirrored=air(normalize(vec3(ray.x,max(0.,rise)+.02,1.)));
    float sheen=.72+.56*noise(vec2(ray.x*7.,rise*11.)+4.);
    vec3 glass=wallTone*.3+mirrored*openSky*(.25+2.6*fresnel)*sheen;
    glass+=(accent*.014*sq(column)+hazeTone*.05)*(1.-openSky);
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
    ${reveals}
    if(text) {
      // Keep coverage inside the luminous pane: the one-pixel street
      // between strokes stays dark, even obliquely.
      inside=1.-smoothstep(-min(1.5*aa,.44*size.x),0.,sd);
      float light=(power-128.)/127.;
      vec2 entry=q/size;
      float core=1.-smoothstep(.10,.54,length(entry*vec2(.71,1.)));
      vec3 source=mix(accent*3.45+.02,mix(accent,vec3(1.),.62)*4.,core);
      if(waterfront>.5){
        float shade=.68+.32*smoothstep(.04,.25,abs(entry.x-.56*panel+.28));
        float sash=.76+.24*smoothstep(.01,.09,abs(entry.x));
        vec3 lamp=mix(vec3(2.48,.86,.19),vec3(2.5,1.55,.52),panel);
        glass+=mix(ink,vec3(1.),.42)*lamp*light*shade*sash*(.88+.63*core);
        // A recessed warm sill and header with a darker thermal break.
        c+=mix(accent,ink,.22)*light*(.075+.17*smoothstep(-.35,.58,entry.y))*exp(-max(sd,0.)*1.1);
      } else glass+=ink*source*light*(.87+.23*panel);
      c*=1.-.38*light;
      float sill=1.-smoothstep(.04,.24,abs(entry.y-.55));
      c+=accent*.102*light*sill*step(abs(entry.x),.5);
    } else if(power>0.){
      float suite=hash(vec2(floor(id.x/3.),id.y)+pane.w);
      float level=power/ROOM_SCALE;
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
      vec3 glow=ink*mix(warmRoom,vec3(1.,.97,.91),suite*(waterfront>.5?.22:1.))*intensity;
      float seen=size.x/max(.0001,fwidth(p.x));
      float close=smoothstep(.03,.062,size.x*lens.x/max(1.,eye.z-pos.z));
      if(waterfront>.5) {
        // Suites light in small groups, leaving dark bands between them.
        float resident=smoothstep(.65,.93,suite);
        glow=mix(glow,warmRoom*intensity,.36)*mix(.024+1.21*resident,1.,max(close,bustle));
      }
      vec3 spill=glow;
      if(close>0.) {
        // Near enough to look in: someone at a desk, a lamp, drawn curtains.
        // The room slides behind the frame as the camera moves.
        vec2 room=vec2(entry.x+ray.x*.5,(entry.y+ray.y*.25)*size.y/size.x);
        if(waterfront>.5){
          room.x*=panel>.5?-1.:1.;
          room.x+=.17*(suite-.5);
          room.y*=1.48;
        }
        float px=1.5/seen, tall=.5*size.y/size.x;
        vec2 bulb=room-vec2(.17,.36);
        float light=1./(1.+dot(bulb,bulb)*9.);
        vec3 inside=vec3(.2+1.5*light);
        inside*=1.-.35*smoothstep(-.1,-.1-px,room.y+.52)*step(abs(room.x+.2),.13);
        float shadeH=clamp((room.y-.2)/.17,0.,1.);
        float lampshade=smoothstep(px,0.,abs(room.x-.17)-(.06+.07*shadeH))*step(.2,room.y)*step(room.y,.37);
        inside=mix(inside,vec3(3.4),lampshade);
        float person=min(length((room-vec2(-.13,.3))*vec2(1.12,1.))-.085,
          max(length((room-vec2(-.15,.72))*vec2(1.,.72))-.235,room.y-.72));
        if(waterfront>.5 && suite<.77){
          // Bookshelves, a blind, or an empty room. No repeated silhouette.
          person=1.;
          float shelves=step(room.x,-.08)*step(.78,fract(room.y*5.+panel));
          float slats=step(.81,fract(room.y*12.))*step(room.y,.03);
          inside*=1.-.58*(suite<.23?shelves:suite<.42?slats:0.);
        }
        inside=mix(inside,vec3(.075)+.42*exp(-abs(person)*42.)*step(-.13,room.x),smoothstep(px,-px,person));
        inside*=1.-.88*smoothstep(.66-px,.66+px,room.y);
        float hem=.31-.07*cos(room.y*1.7);
        if(waterfront>.5) hem+=.26*(panel-.5);
        float cloth=smoothstep(hem-px,hem+px,abs(entry.x));
        float fold=.62+.38*sin(abs(entry.x)*88.+2.*sin(entry.y*5.));
        inside=mix(inside,vec3(.3+.5*light)*fold,cloth*.93);
        vec2 bar=vec2(abs(entry.x),abs(entry.y+.24)*size.y/size.x);
        float sash=max(smoothstep(.462-px,.462+px,bar.x),smoothstep(tall-.05-px,tall-.05+px,abs(entry.y)*size.y/size.x));
        sash=max(sash,1.-smoothstep(.016,.016+px,min(bar.x,bar.y)));
        inside=mix(inside,vec3(.09),sash);
        glow=mix(glow,glow*inside/max(shade,.2)*(quiet>.5?4.2:2.1),close);
      }
      if(quiet>.5){
        glow=mix(glow,cool*intensity*.28,step(.88,suite));
        glass+=glow*shade*(kind==1?.094+.18*bustle:.64);
      } else glass+=glow*shade*(kind==1?.18+.34*bustle:.72);
      float sill=smoothstep(.26,.52,entry.y)*step(abs(entry.x),.56);
      c+=spill*(.049+.13*sill)/(1.+sq(2.*max(0.,sd)));
    }
    c=mix(c,glass,inside);
    if(beacon.y==0. && waterfront<.5){
      c+=accent*(.15*exp(-edge*.5)+.12*exp(-p.y*.15))*(1.-.92*quiet);
      float beam=1./(1.+sq((abs(wall.x)-span.x*.385)/(.024*span.x+.19*p.y)));
      c+=accent*(kind==1?.36:.14)*beam*exp(-p.y*.047)*(1.-quiet);
    }
    float dx=lampOffset(pos.x);
    c+=accent*(beacon.y>0.?.08:.28)*(1.-.9*noir)*ground/(1.+.009*(dx*dx+pos.y*pos.y));
  } else if(waterfront>.5 && kind==1){
    ${residentialSide}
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
    c+=tone*mask*smoothstep(.68,.95,suite*.73+seed*.41)*(.06+.26*seed);
    c+=cool*(.064*exp(-edge*.42)+.024*moonLit);
    if(kind<=2){
      float rib=step(.8,fract(bay.x*.25));
      c+=accent*(.37*exp(-p.y*.053)+.025)*rib;
      c+=accent*.1*ground*exp(-abs(local.z)*.044);
    }
  }
#endif
  vec3 farAir=haze>.004?air(normalize(vec3(-toEye.x,max(-toEye.y,.004),-toEye.z))):vec3(0.);
  if(waterfront>.5){
    if(kind==2 || kind==5) {
      float rib=fract(pos.x*.077);
      c=c*.52+cool*(.015+.023*noise(pos.xy*.024)+.016*step(.75,rib));
      c*=.77+.23*step(.16,rib);
      c+=cool*.019*step(.9,fract(pos.y*.108));
      haze=max(haze,.25);
    }
    c=mix(c,skyUpper*.88+hazeTone*.42,haze);
  } else if(quiet>.5){
    if(kind==5) c*=.66;
    c=mix(c,mix(skyUpper*1.4+hazeTone*ground*.38,farAir,smoothstep(.45,.95,haze)),haze);
  } else if(beacon.y==0.) {
    // City light scatters low between the blocks and thins with height.
    float murk=haze*(1.-haze)*exp(-max(0.,pos.y)*.014);
    c=mix(c,farAir,haze)+accent*.075*murk;
  }
  else {
    if(kind==5) c*=.38;
    if(kind==2 || kind==1) c*=n.z>.5 ? 1. : .38;
    if(kind==6 && pos.z<0.) c*=.38;
    if(kind==6 && pos.z>=street.w){ // harbour quay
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
    if(pos.y>270. || pos.z<-200.) c+=harborAirlight(eye,normalize(pos-eye),length(pos-eye));
  }
  // Fog lies on the water and thins with height; the message facades keep
  // most of their contrast.
  if(sweep.z>0.) {
    float fog=sweep.z*(1.-exp(-max(0.,length(pos-eye)-260.)*.0012))*(.22+.78*exp(-max(pos.y,0.)*.006));
    c=mix(c,fogTone(),(kind==1?.2:.86)*fog);
  }
  // Alpha: 1 city, .96 window grids (filtered here, so the composite leaves
  // them alone), .75 sky, .5 near promenade (not mirrored), 0 river surface.
  float mark=(kind==1||kind==2)&&n.z>.5?.96:1.;
  pixel=vec4(sqrt(max(c,vec3(0.)))*.5+dither(),pos.z>street.w-30.?.5:mark);
}`;

export const shoreFS = solidFS.replace("\n", "\n#define SHORE\n");

// Average light, not its encoding: thin bright strokes keep their energy.
export const reduce = common + `
in vec2 uv;
uniform sampler2D source;
uniform vec2 delta;
vec4 tap(vec2 d){vec4 t=texture(source,uv+d); return vec4(t.rgb*t.rgb,t.a);}
void main(){
  vec2 d=delta;
  vec4 c=.25*(tap(d)+tap(-d)+tap(vec2(d.x,-d.y))+tap(vec2(-d.x,d.y)));
  pixel=vec4(sqrt(c.rgb)+dither(),c.a);
}`;

export const finish = common + harborAir + `
in vec2 uv;
in vec3 ray;
uniform sampler2D scene, small, mediumGlow, wideGlow, weather;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform float seconds, wet, bloom; // rain on the water, glow setting
// Close-up shade around the opening pane: uv centre, strength, frame aspect.
uniform vec4 spot;
uniform vec3 riverfront; // ferry xz, centre of the waterfront
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
vec3 decode(vec3 c){return c*c*4.;}
vec2 onScreen(vec3 p){vec3 v=basis*(p-eye);return v.z>1.?.5+.5*(v.xy/v.z*lens.xy+lens.zw):vec2(-9.);}
${riverSurface}
// The river is a backdrop: one slow swell, one soft mirror, the quay lamps.
vec3 surface(vec3 rx,vec3 ry){
  vec3 view=normalize(ray);
  float down=min(-.0001,ray.y), t=(${(-7).toFixed(1)}-eye.y)/down;
  vec3 hit=eye+ray*t;
  float reach=max(0.,hit.z);
#ifdef NO_WATER
  return waterDeep;
#else
  // The pixel's footprint picks the mip, so far waves fade instead of sparkling.
  vec2 dx=(rx-ray*rx.y/down).xz*t, dy=(ry-ray*ry.y/down).xz*t;
  if(waterfront>.5) return mix(river(hit,view,dx,dy),fogTone(),.5*sweep.z*exp(-reach*.005));
  const vec2 tile=vec2(620,190);
  vec2 slope=(textureGrad(weather,hit.xz/tile+seconds*vec2(.006,-.014),2.*dx/tile,2.*dy/tile).gb-.5)*vec2(.035,.055)*(1.-.3*quiet)*(1.+1.5*wet);
  vec3 reflected=reflect(view,normalize(vec3(-slope.x,1.,-slope.y)));
  reflected.y=abs(reflected.y);
  vec3 image=air(reflected);
  // Water beyond the towers looks away from them and mirrors only sky.
  float facing=smoothstep(-4.,4.,hit.z-street.z);
  vec2 p=onScreen(hit+reflected*(street.z-hit.z)/min(-.05,reflected.z));
  vec2 inner=smoothstep(vec2(.5),vec2(.47),abs(p-.5));
  vec4 mirror=.35*texture(mediumGlow,p)+.65*texture(wideGlow,p);
  image=mix(image,.7*decode(mirror.rgb),facing*smoothstep(.55,.72,mirror.a)*inner.x*inner.y);
  float grazing=clamp(1.+view.y,0.,1.);
  vec3 water=waterDeep*.8+(image+waterSheen*.1)*(.05+.7*sq(sq(grazing))*grazing);
  // Quay lamps: faint columns toward the viewer.
  float foot=hit.x+(hit.z-street.y)*reflected.x/max(.12,-reflected.z);
  float path=1./(1.+sq(lampOffset(foot)/(2.4+reach*.022)));
  water+=accent*exp(-reach*.0052)*(beacon.y>0.?.36:1.)*(1.-.52*winter)*(1.-noir)*(.006+.07*path);
  ${harborWater}
  return mix(water,fogTone(),.5*sweep.z*exp(-reach*.005));
#endif
}
// Edge-directed smoothing of silhouettes. Window grids are already filtered
// in the solid pass and stay untouched. Alpha is carried along, so a river
// pixel on an edge knows how much of it the object covers.
vec4 silhouette(vec4 mid){
  vec2 px=1./vec2(textureSize(scene,0));
  vec4 nw=texture(scene,uv+px*vec2(-.5,.5)*1.4), ne=texture(scene,uv+px*vec2(.5,.5)*1.4);
  vec4 sw=texture(scene,uv+px*vec2(-.5,-.5)*1.4), se=texture(scene,uv+px*vec2(.5,-.5)*1.4);
  vec4 marks=abs(vec4(nw.a,ne.a,sw.a,se.a)-.96);
  if(abs(mid.a-.96)<.01 && max(max(marks.x,marks.y),max(marks.z,marks.w))<.01) return mid;
  const vec4 luma=vec4(.35,.6,.12,.3);
  float a=min(.7,dot(nw,luma)), b=min(.7,dot(ne,luma)), c=min(.7,dot(sw,luma)), d=min(.7,dot(se,luma)), m=min(.7,dot(mid,luma));
  float lo=min(m,min(min(a,b),min(c,d))), hi=max(m,max(max(a,b),max(c,d)));
  if(hi-lo<max(.018,hi*.09)) return mid;
  vec2 dir=vec2(c+d-a-b,(a+c)-(b+d));
  float fall=max((a+b+c+d)*.03,.004);
  dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+fall),-7.,7.)*px;
  vec4 inner=.5*(texture(scene,uv-dir/6.)+texture(scene,uv+dir/6.));
  vec4 outer=.5*inner+.25*(texture(scene,uv-dir*.5)+texture(scene,uv+dir*.5));
  float o=min(.7,dot(outer,luma));
  return o<lo||o>hi?inner:outer;
}
void main(){
  vec3 rx=dFdx(ray), ry=dFdy(ray);
  vec4 raw=silhouette(texture(scene,uv));
  vec3 c=decode(raw.rgb);
  float river=1.-smoothstep(.0,.48,raw.a);
  if(river>0.) {
    // The solid pass left the deep-water tone here; swap it for the surface.
    // Snow in front of the river stays in the difference.
    c=max(vec3(0.),c+river*(surface(rx,ry)-waterDeep));
  }
#ifndef NO_BLOOM
  // Tight, middle and wide lobes, weighted like scatter in a lens.
  vec3 wide=decode(texture(wideGlow,uv).rgb);
  // On the window grids themselves the haze is held back: the dark streets
  // between lit panes are what makes a letter legible.
  float grid=1.-smoothstep(.0,.03,abs(raw.a-.96));
  vec3 glow=decode(texture(small,uv).rgb)*.012+decode(texture(mediumGlow,uv).rgb)*.034+wide*.15;
  c+=glow*bloom*(1.-.25*winter)*(1.-.72*grid);
  if(waterfront>.5 && ray.z<-.01 && eye.z>street.y){
    // Quay lamps seen through the lens. Intersect the lamp plane once per
    // pixel so their halos follow the projected poles through a dolly.
    vec2 bank=eye.xy+ray.xy*((street.y-eye.z)/ray.z);
    vec2 lamp=quayLight(bank.x);
    vec2 offset=bank-vec2(lamp.x,25.);
    float glare=1./(1.+dot(offset,offset)*.22);
    float rayLight=exp(-min(abs(offset.x),abs(offset.y))*1.7)*exp(-length(offset)*.24);
    c+=accent*(.15*glare+.34*rayLight)*lamp.y*bloom*smoothstep(350.,840.,eye.z);
  }
#endif
  ${nearLeaves}
  vec2 a=uv-.5;
  c*=1.-.62*dot(a,a);
  vec3 shown=sqrt(aces(c));
  if(spot.z>0.){
    // Production's crop shade: clear at the pane, .72 at 42% of the
    // radius, .92 at its edge (0.48 of the longer side) and beyond.
    float d=length((uv-spot.xy)*vec2(spot.w,1.))/(.48*max(spot.w,1.));
    float shade=d<.42?.72*d/.42:mix(.72,.92,clamp((d-.42)/.58,0.,1.));
    shown=mix(shown,sqrt(aces(skyTop*.35)),shade*spot.z);
  }
  pixel=vec4(shown+dither(),1.);
}`;
