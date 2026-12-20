import { lampSpacing, lampZ, roomScale, waterY } from "./district";

/** Parts of the pipeline the U26c bench can switch off one at a time to
 *  isolate their cost. Every part is on unless set to false. */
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
const DEFINES: Record<keyof Costs, string> = { rooms: "NO_ROOMS", glass: "NO_GLASS", water: "NO_WATER", bloom: "NO_BLOOM", sky: "NO_SKY" };
/** Compile-time switches, so an off part costs nothing on the GPU. */
export function withCosts(src: string, costs: Partial<Costs>): string {
  const lines = (Object.keys(DEFINES) as (keyof Costs)[]).filter((k) => costs[k] === false).map((k) => `#define ${DEFINES[k]}\n`).join("");
  const end = src.indexOf("\n") + 1;
  return src.slice(0, end) + lines + src.slice(end);
}

// Scene storage is sqrt(linear / 4) in RGBA8. Keep extra
// range above middle grey without float colour attachments or MSAA.
export const full = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,1.,1.);
}`;

const common = `#version 300 es
precision highp float;
out vec4 pixel;
const float spacing=${lampSpacing.toFixed(1)}, lampZ=${lampZ.toFixed(1)};
float lampOffset(float x){return mod(x,spacing)-.5*spacing;}
const vec3 gold=vec3(1.,.53,.175);
float sq(float x){return x*x;}
const vec3 blue=vec3(.32,.58,1.);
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

// Bake a wide cloud field once. A smooth sky gradient, moon and stars are
// added at pixel resolution only where the depth buffer is still empty.
export const clouds = common + `
in vec2 uv;
// Derivatives of periodic quintic value noise. The same slopes meet at
// both edges, so wind can advect the surface across the tile indefinitely.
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
export const sky = common + `
in vec2 uv;
uniform sampler2D vapor;
uniform vec4 lens;  // aspect, yaw, pitch, seconds
void main(){
  vec2 st=vec2((uv.x-.5)*lens.x-lens.y,uv.y-lens.z);
  float h=max(0.,st.y-.3);
  vec3 c=mix(vec3(.031,.064,.144),vec3(.0007,.002,.009),smoothstep(.04,.76,h));
  c+=vec3(.19,.068,.03)*exp(-abs(st.y-.43)*14.);
  vec2 q=st-vec2(.52,.835);
  float r=length(q);
  float halo=1./(1.+125.*r*r);
  c+=vec3(.21,.34,.59)*halo;
  vec2 grid=st*57.;
  float k=hash(floor(grid));
  vec2 star=fract(grid)-vec2(.2+.6*k,.2+.6*hash(floor(grid)+.58));
  c+=vec3(.86,.93,1.)*smoothstep(.82,1.,k)*exp(-dot(star,star)*246.)*.35;
  if(r<.041) {
    float crater=noise(q*185.)*.42+noise(q*352.)*.24;
    c=mix(vec3(1.,.857,.58)*(2.15-crater),c,smoothstep(.036,.038,r));
  }
  float f=texture(vapor,vec2(st.x*.23+.5+lens.w*.001,clamp(st.y*.84+.06,.002,.998))).r;
  float edge=smoothstep(.41,.54,f)-smoothstep(.54,.65,f);
  vec3 cloud=mix(vec3(.21,.088,.047),vec3(.018,.036,.08),smoothstep(.12,.47,h));
  c=mix(c,(cloud+blue*halo*.2)*(.28+edge*.89),smoothstep(.45,.72,f)*.81);
  pixel=vec4(.5*sqrt(c),1.);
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
uniform vec2 focal;
flat out vec4 shape, cells, pane;
flat out vec3 n;
flat out int kind;
out vec3 pos, local;
void main(){
  kind=int(center.w);
  shape=dimensions; cells=grid; pane=windowInfo;
  n=normal; local=vertex*dimensions.xyz;
  pos=center.xyz+local;
  vec3 view=basis*(pos-eye);
  gl_Position=vec4(view.xy*focal,1.004*view.z-16.032,view.z);
}`;

export const solidFS = common + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye;
uniform sampler2D lamps;
uniform float bustle, pixels;
uniform float snapMin;
void main(){
  vec2 wall=vec2(n.x==0.?local.x:local.z, -local.y);
  vec2 span=vec2(n.x==0.?shape.x:shape.z,shape.y);
  vec2 p=wall+span*.5;
  float edge=span.x-abs(wall.x)*2.;
  float moon=max(0.,dot(n,vec3(.7,.58,.18)));
  float ground=1.-smoothstep(0.,65.,pos.y);
  float top=step(.5,n.y);
  float haze=clamp((-pos.z-100.)*.00082,0.,.78);
  vec3 c=vec3(.010,.016,.032)*(.57+moon*1.3)*(1.-.77*ground);
  if(kind==4) c=gold*shape.w;
  else if(kind==8) {
    vec2 branch=local.xy/shape.xy;
    float leaves=noise(pos.xy*.65);
    float outline=length(branch)+.16*(noise(pos.xy*.19)-.5)+.12*(leaves-.5);
    if(outline>.44 || n.z<.5) discard;
    c=vec3(.002,.009,.009)*(.36+leaves+moon);
    c+=gold*.14*sq(leaves)*smoothstep(.17,.45,outline)*smoothstep(-.4,.32,branch.y-branch.x);
  } else if(kind==7 && shape.w>0.){
    // Stone retaining wall, with light falling off below the coping.
    vec2 tile=fract(vec2(pos.x/13.+floor(p.y*.24)*.5,p.y*.24));
    float seam=step(.06,tile.x)*step(.17,tile.y);
    c+=vec3(.028,.031,.043)*(.28+.72*seam);
    c+=gold*(.48*exp(-p.y*.65)+.17/(1.+sq((lampOffset(pos.x))*.19)))*(.36+.64*seam);
  } else if(kind==7) {
    c+=gold*(.014+.12*moon+.18*exp(-max(0.,80.-pos.y)*.18));
  } else if(kind==6){
    vec2 d=vec2(lampOffset(pos.x),pos.z-lampZ);
    float pool=1./(1.+dot(d,d)*.043);
    vec2 tile=fract(pos.xz/vec2(9.,6.));
    float street=smoothstep(-90.,32.,pos.z);
    c+=vec3(.009,.016,.034)*(.32+street)+gold*(.82*pool+.11*exp(-abs(pos.z-22.)*.14));
    c*=.65+.35*step(.07,min(tile.x,tile.y));
  } else if(kind==9) {
    // Highlight the edges of bronze piers, overhangs and cornices.
    float high=smoothstep(.3,.95,pos.y/span.y);
    float bevel=exp(-edge*1.85);
    c+=shape.w*(gold*(.032+.31*bevel+.081*moon)+blue*.084*high);
    c+=gold*shape.w*(.5*exp(-p.y*.042)+.24*ground);
  } else if(top>.5){
    c+=blue*(.025+.095*step(3.0,float(kind))*exp(-edge*.61));
  } else if(kind==10){
    float bay=p.x/6.;
    vec2 q=vec2(fract(bay),p.y/span.y);
    float room=hash(vec2(floor(bay),shape.w));
    float frame=smoothstep(.08,.21,min(q.x,1.-q.x));
    float lamp=exp(-sq((q.y-.37)*5.));
    vec3 tone=mix(vec3(1.,.39,.105),vec3(.59,.8,1.),step(.78,shape.w));
    c+=tone*frame*step(.23,q.y)*(.16+lamp*.6+room*.2)*(.27+room);
    c*=1.-.62*step(.6,q.y)*step(room,q.x);
  } else if(kind==3) {
    float bay=abs(fract(wall.x/5.5+.5)-.5);
    float flute=1.-smoothstep(.1,.27,bay);
    float height=p.y/span.y;
    float beacon=sq(1.-abs(wall.x)/span.x*1.9);
    float glow=.14+.72*beacon+.52*exp(-edge*.22);
    c+=gold*glow*((.065+flute*.76)*(.28+height)+.4*exp(-p.y*.61));
    c*=.64+.36*n.z;
  } else if((kind==1||kind==2) && n.z>.5){
    vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw;
    vec2 id=floor(cell+.5);
    vec2 origin=cells.xy+id*cells.zw;
    // Match computeSceneGeometry's independent, per-axis pixel snapping.
    vec2 snap=step(vec2(snapMin),pane.xy*pixels);
    origin=mix(origin,floor(origin*pixels+.5)/pixels,snap);
    vec2 size=max(vec2(1./pixels),mix(pane.xy,floor(pane.xy*pixels+.5)/pixels,snap));
    vec2 q=p-origin-size*.5;
    vec2 dist=abs(q)-size*.5;
    float sd=max(dist.x,dist.y);
    float aa=max(.18,.52*fwidth(sd));
    float inside=1.-smoothstep(-aa,aa,sd);
    bool valid=id.x>=0.&&id.x<pane.z&&id.y>=0.&&id.y<shape.w;
    int index=valid?int(pane.w+id.y*pane.z+id.x):0;
    vec4 data=texelFetch(lamps,ivec2(index&255,index>>8),0);
    float power=valid?round(data.a*255.):0.;
    bool text=power>=128.;
    vec3 ink=data.rgb*data.rgb;
    // Approximate a neighbouring skyline in the glazing. Columns share a
    // reflected elevation but each pane has a slightly different tilt.
    vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
#ifndef NO_GLASS
    float u=ray.x*19.;
    vec2 key=vec2(floor(u),shape.z);
    float column=mix(hash(key),hash(key+vec2(1,0)),smoothstep(.37,.63,fract(u)));
#endif
    float panel=hash(id+pane.w);
#ifdef NO_GLASS
    float openSky=0.;
    vec3 glass=vec3(.003,.009,.018);
#else
    float openSky=smoothstep(-.045,.08,-ray.y+.115-.21*column+.026*panel);
    float sheen=sq(sin(9.*ray.x+ray.y*1.2+.09*panel));
    vec3 glass=vec3(.003,.009,.018)+vec3(.017,.052,.098)*openSky*(.24+.76*sheen);
    glass+=gold*.038*sq(column)*(1.-openSky);
#endif
    float bay=abs(fract(cell.x*.25+.125)-.5);
    float rib=smoothstep(.412,.5,bay);
    float ledge=smoothstep(.25,.49,cell.y-id.y);
    float uplight=exp(-p.y*.033)+.62*exp(-pos.y*.05);
    if(kind==1) {
      c+=vec3(.008,.021,.042)*openSky+vec3(.016,.017,.022)*ledge;
    } else {
      // Recessed windows in stone, with shadow beneath the lintel.
      c+=vec3(.035,.03,.025)*(.44+moon+ledge*.58);
      c*=.56+.44*smoothstep(-.48,.05,cell.y-id.y);
      glass*=.63;
    }
    c+=gold*(.043+.47*uplight)*rib;
    c*=.66+.34*smoothstep(2.,11.,edge);
    if(text) {
      // Confine the coverage filter to the luminous pane. A one-pixel
      // street between strokes must stay dark even at an oblique angle.
      inside=1.-smoothstep(-min(1.5*aa,.44*size.x),0.,sd);
      float light=(power-128.)/127.;
      // Warm edges and a pearl centre. Keep the brightest part of every
      // pane in the middle, including on thin, diagonal strokes.
      vec2 entry=q/size;
      float core=1.-smoothstep(.10,.54,length(entry*vec2(.71,1.)));
      vec3 source=mix(vec3(3.45,1.24,.31),vec3(4.,2.72,1.63),core);
      glass+=ink*source*light*(.87+.23*panel);
      c*=1.-.38*light;
      float sill=1.-smoothstep(.04,.24,abs(entry.y-.55));
      c+=gold*.102*light*sill*step(abs(entry.x),.5);
    } else if(power>0.){
      // Three adjacent bays share their exposure. Their curtains, lamps
      // and furniture stay tied to the pane as the camera moves.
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
      // Keep office whites cooler than homes without flattening their
      // highlights into a continuous stripe across the whole floor.
      vec3 glow=ink*mix(vec3(1.15,.69,.43),vec3(1.,.97,.91),suite)*intensity;
      glass+=glow*shade*(kind==1?.18+.34*bustle:.72);
      float sill=smoothstep(.26,.52,entry.y)*step(abs(entry.x),.56);
      c+=glow*(.049+.13*sill)/(1.+sq(2.*max(0.,sd)));
    }
    c=mix(c,glass,inside);
    c+=gold*(.15*exp(-edge*.5)+.12*exp(-p.y*.15));
    // Narrow shafts from the architectural uplights.
    float beam=1./(1.+sq((abs(wall.x)-span.x*.385)/(.024*span.x+.19*p.y)));
    c+=gold*(kind==1?.36:.14)*beam*exp(-p.y*.047);
    float dx=lampOffset(pos.x);
    c+=gold*.28*ground/(1.+.009*(dx*dx+pos.y*pos.y));
  } else {
    // Vary office lighting by floor and suite rather than independent dots.
    vec2 bay=p/vec2(5.2+1.6*fract(shape.w),8.4);
    vec2 id=floor(bay);
    float suite=hash(vec2(floor(id.x*.25),id.y)+shape.x);
    float seed=hash(id+shape.x);
    vec2 border=abs(fract(bay)-.5);
    vec2 paneMask=1.-smoothstep(vec2(.19,.17),vec2(.45,.4),border);
    float mask=paneMask.x*paneMask.y;
    vec3 tone=mix(vec3(1.,.58,.28),vec3(.46,.74,1.),step(.62,fract(suite*3.1+shape.w)));
    c+=tone*mask*smoothstep(.78,.97,suite*.73+seed*.41)*(.06+.26*seed);
    c+=blue*(.064*exp(-edge*.42)+.024*moon);
    if(kind<=2){
      float rib=step(.8,fract(bay.x*.25));
      c+=gold*(.37*exp(-p.y*.053)+.025)*rib;
      c+=gold*.1*ground*exp(-abs(local.z)*.044);
    }
  }
  c=mix(c,vec3(.038,.055,.114)+vec3(.088,.037,.018)*ground,haze);
  pixel=vec4(sqrt(max(c,vec3(0.)))*.5,pos.z>500.?.5:1.);
}`;

export const reduce = common + `
in vec2 uv;
uniform sampler2D source;
uniform vec2 delta;
void main(){
  vec2 d=delta;
  vec4 c=texture(source,uv+d)+texture(source,uv-d)
    +texture(source,uv+vec2(d.x,-d.y))+texture(source,uv+vec2(-d.x,d.y));
  pixel=vec4(max(vec3(0.),c.rgb*.25-.044*step(.9,c.a*.25)),0.);
}`;

// The unnormalised view ray varies linearly across the fullscreen triangle.
export const waterVS = `#version 300 es
uniform mat3 basis;
uniform vec4 river;
uniform float focal;
out vec2 uv;
out vec3 ray;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,1.,1.);
  ray=transpose(basis)*vec3((uv-.5)*vec2(river.w,1.)*720.,focal);
}`;

export const finish = common + `
in vec2 uv;
in vec3 ray;
uniform sampler2D scene, small, mediumGlow, wideGlow, weather;
uniform vec4 river; // water intercept, slope, seconds, aspect
uniform vec3 eye;
uniform mat3 basis;
uniform float focal;
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
vec3 surface(float line){
  vec3 view=normalize(ray);
  vec3 hit=eye+ray*((${waterY.toFixed(1)}-eye.y)/min(-.01,ray.y));
  float reach=max(0.,hit.z);
  float t=river.z;
  vec2 st=hit.xz;
  st.x+=st.y*.47;
  st.y+=st.x*.12;
  vec2 a=texture(weather,st/vec2(621,176)+t*vec2(.008,-.023)).gb-.5;
  vec2 b=texture(weather,(st+st.yx*vec2(.53,-.29)+a*7.)/vec2(320,87)-t*vec2(.014,.036)).gb-.5;
  vec2 slope=a+.76*b;
  // Intersect a reflected ray with the message plane. Reproject this
  // virtual point so the reflections follow yaw and pitch during the dive.
  vec3 normal=normalize(vec3(slope.x*.077,1.,slope.y*.18));
  vec3 reflected=reflect(view,normal);
  vec2 direction=reflected.xy/max(.12,-reflected.z);
  vec3 virtualPoint=vec3(hit.xy+direction*reach,0.);
  vec3 v=basis*(virtualPoint-eye);
  vec3 city=vec3(0.);
  // The message plane and screen must both be in front of the ray.
  if(reflected.z<0. && v.z>.01){
    vec2 p=.5+v.xy*(focal/720./v.z)/vec2(river.w,1.);
    vec2 edge=1.-smoothstep(vec2(.48),vec2(.5),abs(p-.5));
    p.y=max(p.y,line+river.y*(p.x-uv.x)+.003);
    // Fade both axes before sampling, including the shoreline adjustment.
    float visible=edge.x*min(edge.y,1.-smoothstep(.48,.5,abs(p.y-.5)));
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
  float grazing=clamp(1.+dot(view,normal),0.,1.);
  float fresnel=.027+.973*sq(sq(grazing))*grazing;
  vec3 water=mix(vec3(.002,.009,.023),city+vec3(.009,.026,.068),fresnel);
  // Break up the reflected row of point lights into vertical paths.
  float foot=hit.x+(hit.z-lampZ)*direction.x;
  float offset=lampOffset(foot);
  float spread=2.8+reach*.016;
  float path=1./(1.+sq(offset/spread));
  float glint=sq(sq(max(0.,.39+1.26*slope.y)));
  float lampPower=exp(-reach*.0048)*(.57+.34*sin((foot-offset)*.041));
  water+=gold*lampPower*(.01+path*(.032+2.3*glint));
  water+=vec3(.024,.063,.132)*glint;
  return water;
}
void main(){
  vec4 raw=texture(scene,uv);
  float line=river.x+river.y*(uv.x-.5);
  vec3 c;
  if(uv.y<line && raw.a>.8){
#ifdef NO_WATER
    c=vec3(.002,.009,.023);
#else
    c=surface(line);
#endif
  }else{
#ifdef NO_BLOOM
    vec3 wide=vec3(0.), bloom=vec3(0.);
#else
    vec3 wide=texture(wideGlow,uv).rgb;
    vec3 bloom=texture(small,uv).rgb*.21+texture(mediumGlow,uv).rgb*.24+wide*.29;
#endif
    c=raw.rgb*raw.rgb*4.;
    c+=bloom*bloom*1.16+bloom*vec3(.123,.079,.039);
    c+=gold*.21*exp(-abs(uv.y-line)*89.)*wide.r;
  }
  vec2 a=uv-.5;
  c*=1.-.75*dot(a,a);
  pixel=vec4(sqrt(aces(c)),1.);
}`;
