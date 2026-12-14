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
void main(){
  vec2 p=uv*vec2(12,17);
  p.y+=noise(p*.53)*2.9;
  float f=0., a=.52;
  for(int i=0;i<6;i++){ f+=noise(p)*a; a*=.505; p=p*2.08+3.71; }
  pixel=vec4(f,f,f,1.);
}`;
export const sky = common + `
in vec2 uv;
uniform sampler2D vapor;
uniform vec4 lens;  // aspect, yaw, pitch, seconds
void main(){
  vec2 st=vec2((uv.x-.5)*lens.x-lens.y,uv.y-lens.z);
  float h=max(0.,st.y-.3);
  vec3 c=mix(vec3(.042,.065,.119),vec3(.001,.002,.009),smoothstep(.04,.76,h));
  c+=vec3(.11,.039,.013)*exp(-abs(st.y-.44)*15.);
  vec2 q=st-vec2(.52,.835);
  float r=length(q);
  float halo=1./(1.+125.*r*r);
  c+=vec3(.17,.255,.44)*halo;
  vec2 grid=st*57.;
  float k=hash(floor(grid));
  vec2 star=fract(grid)-vec2(.2+.6*k,.2+.6*hash(floor(grid)+.58));
  c+=vec3(.86,.93,1.)*smoothstep(.82,1.,k)*exp(-dot(star,star)*246.)*.35;
  if(r<.041) {
    float crater=noise(q*185.)*.42+noise(q*352.)*.24;
    c=mix(vec3(1.,.857,.58)*(2.15-crater),c,smoothstep(.036,.038,r));
  }
  float f=texture(vapor,vec2(st.x*.23+.5+lens.w*.001,st.y*.84+.06)).r;
  float edge=smoothstep(.41,.54,f)-smoothstep(.54,.65,f);
  vec3 cloud=mix(vec3(.15,.074,.044),vec3(.022,.036,.076),smoothstep(.12,.47,h));
  c=mix(c,(cloud+blue*halo*.13)*(.35+edge*.64),smoothstep(.45,.72,f)*.81);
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
  if(kind==8 && vertex.y>0.) local.xz*=.42;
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
  float haze=clamp((-pos.z-80.)*.00057,0.,.78);
  vec3 c=vec3(.010,.016,.032)*(.57+moon*1.3)*(1.-.77*ground);
  if(kind==4) c=gold*shape.w;
  else if(kind==8) {
    // Leafy silhouettes only occupy the bottom edge of the frame.
    float leaves=noise(pos.xy*.52);
    float lobe=length(local/shape.xyz);
    c=vec3(.003,.012,.011)*(.58+leaves+moon)+gold*.08*leaves*step(.41,lobe);
  }
  else if(kind==7) c+=gold*(.009+.105*step(.86,fract(pos.x*.4)));
  else if(kind==6){
    // Repeating pools of light centred under each street lamp.
    vec2 d=vec2(mod(pos.x,40.)-20.,pos.z-50.);
    c+=gold*(.68/(1.+dot(d,d)*.027)+.46*step(55.,pos.z));
    c+=vec3(.19,.11,.06)*step(.86,fract(pos.x/12.))*step(abs(pos.z-34.),.65);
  } else if(top>.5){
    c+=blue*.016+gold*.07*step(edge,3.);
  } else if(kind==3) {
    float slit=smoothstep(.12,.25,abs(fract(p.x/5.)-.5));
    c+=gold*(.036+.39*(1.-slit)*step(.16,p.y/span.y)*step(p.y/span.y,.83));
    c+=gold*.23*exp(-p.y*.53);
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
    float light=(power-(text?128.:0.))/127.;
    vec3 ink=data.rgb*data.rgb;
    vec3 glass=blue*(.006+.012*sq(sin(pos.x*.031+pos.y*.008)));
    float mullion=1.-smoothstep(.08,.23,abs(fract(cell.x*.25+.125)-.5));
    c+=vec3(.018,.019,.023)*mullion;
    if(text) {
      // Confine the coverage filter to the luminous pane. A one-pixel
      // street between strokes must stay dark even at an oblique angle.
      inside=1.-smoothstep(-min(1.5*aa,.44*size.x),0.,sd);
      glass+=ink*vec3(3.8,2.19,1.09)*light;
    } else if(light>0.){
      // Intersect the ray through the glass with a unit room's back and
      // side walls. Only occupied rooms need this work.
      vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
      vec2 entry=q/size;
      vec2 limit=(.5-sign(ray)*entry)/max(abs(ray),vec2(.001));
      float t=clamp(min(limit.x,limit.y),0.,.86);
      vec2 hit=entry+ray*t;
      float shade=.45+.46*step(.85,t)+.28*step(hit.y,-.24);
      shade*=1.-.57*step(.18,hit.y)*step(hit.x,.19);
      glass+=ink*sqrt(light)*shade*(kind==1?.24+.36*bustle:.62);
      c+=ink*light*(.086*exp(-max(0.,sd)*1.4)+.1*step(.0,q.y)*step(abs(dist.y),.68));
    }
    c=mix(c,glass,inside);
    c+=blue*.098*exp(-edge*.69);
    float rim=exp(-edge*1.35);
    float trim=smoothstep(.83,1.,fract(p.y/41.));
    c+=gold*(.28*rim+.034*trim)*(.3+.7*(1.-inside));
    c+=vec3(.014,.021,.037)*sq(sin(.016*pos.x+.005*pos.y))*smoothstep(.15,.95,1.-p.y/span.y);
    // Project street lamps onto the base, with darker vertical piers.
    float dx=mod(pos.x,40.)-20.;
    c+=gold*.12*ground/(1.+.009*(dx*dx+pos.y*pos.y));
    c+=gold*.047*exp(-p.y*.16);
  } else {
    vec2 bay=p/vec2(5.,8.);
    float seed=hash(floor(bay)+floor(pos.z*.77));
    float mask=step(.23,fract(bay.x))*step(.48,fract(bay.y));
    c+=mix(gold,blue,step(.95,seed))*mask*step(.76,seed)*(.025+.12*seed);
    c+=blue*.08*exp(-edge*.36);
    if(kind<=2) c+=gold*.052*ground*exp(-abs(local.z)*.044);
  }
  c=mix(c,vec3(.038,.055,.098),haze);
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

export const finish = common + `
in vec2 uv;
uniform sampler2D scene, small, mediumGlow, wideGlow;
uniform vec4 river; // water intercept, slope, seconds, aspect
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec4 raw=texture(scene,uv);
  float line=river.x+river.y*(uv.x-.5);
  float depth=line-uv.y;
  vec2 p=uv;
  float reflection=0.;
  if(depth>0. && raw.a>.8){
    float t=river.z;
    vec2 wave=vec2(uv.x*river.w*69.,uv.y*514.);
    wave.x+=sin(uv.y*260.+t*.87)*.9;
    float f=noise(wave+vec2(t*.8,t*2.1));
    float swell=noise(wave*.33-vec2(t*.54,t*.84));
    p.y=line+depth*1.08+((f-.5)*.048+(swell-.5)*.026)*(.31+depth*4.);
    p.x+=(f-.5)*(.004+depth*.07);
    raw=texture(scene,p);
    reflection=.38+.43*f;
  }
  vec3 bloom=texture(small,p).rgb*.21+texture(mediumGlow,p).rgb*.24+texture(wideGlow,p).rgb*.29;
  vec3 c=raw.rgb*raw.rgb*4.;
  c+=bloom*bloom*1.16+bloom*vec3(.123,.079,.039);
  if(reflection>0.) {
    c=c*reflection*reflection*.57+vec3(.001,.005,.012);
    float ripple=sq(sq(reflection))*reflection;
    float streak=sq(sin(p.x*river.w*86.4+3.*reflection));
    c+=ripple*(blue*.105+gold*(.22+.55*streak)*exp(-depth*16.));
  }
  vec2 a=uv-.5;
  c*=1.-.75*dot(a,a);
  pixel=vec4(sqrt(aces(c)),1.);
}`;
