// 静夜留白 in the lake: the program of the four message towers, and what it
// shares with the other volumes, the tree and the boat (./landShaders.ts) and
// with the sky and the water (./skyShaders.ts).
import { bounce, fade, glass, joints } from "../homeShaders";
import { keepsakes } from "../keepsakes/shaders";
import { roomScale } from "../lights";
import { common, DEPTH_A, DEPTH_B } from "../shaders";
import { waterY } from "../world";
import { BOAT, BRANCH, TWIN } from "./parts";

/** One light in the whole picture: something bright far behind the fog, low
 *  and to the right. The sky, the haze, the lake and every wall read it here,
 *  so they always agree. Black and white with the tones of a silver print:
 *  shadows a little cool, lights a little warm. */
export const veil = `
uniform vec4 lamp; // where the light hides and how far it spreads, as tangents from the camera's axis
const float W=${waterY.toFixed(1)};
vec3 silver(float g){return g*mix(vec3(.955,1.,1.07),vec3(1.025,1.,.955),smoothstep(.004,.13,g));}
float fogLight(vec2 v){
  float up=abs(v.y);
  vec2 d=(vec2(v.x,up)-lamp.xy)/vec2(lamp.z+.35*up,lamp.w);
  float r=dot(d,d);
  return .0009+.021*exp(-up*9.)+.0085*exp(-up*3.4)+.088*exp(-r*.8)+.026/(1.+2.8*r*r);
}
vec3 veil(vec2 v){return silver(fogLight(v));}
// Where the lake ends nobody can tell: mist, and how much of it there is.
vec4 shoreless(vec2 v,float fog){
  float all=1.-smoothstep(.0175,.112,-v.y);
  return vec4(mix(veil(vec2(v.x,mix(.05,0.,all))),fogTone(),.84*fog),all);
}
`;

export const head = common + fade + joints + veil + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
flat in float under; // 1: seen in the lake
in vec3 pos, local;
uniform vec3 eye, sweep;
uniform vec4 lens, stage; // stage: x of the middle, 1 in a narrow frame, size of a pixel, seconds
uniform sampler2D lamps;
// Where this picture of a thing is seen from: the camera, or its own image under the lake.
vec3 from(){return vec3(eye.x,under>.5?2.*W-eye.y:eye.y,eye.z);}
// Share of a pixel, x ± w, that lies between a and b.
float band(float x,float a,float b,float w){return clamp((min(b,x+w)-max(a,x-w))/(2.*w),0.,1.);}
// Fog has no edge: its light comes round every corner. Fronts keep what is
// left of it, more towards the roof; mist lights them from the water.
vec3 lightOn(vec3 m){
  float y=max(0.,pos.y), wrap=.5+.5*dot(m,vec3(.845,.44,-.30));
  float high=smoothstep(30.,250.,y);
  float g=.40*wrap*wrap*wrap*(.62+.38*high)+.012+.02*max(0.,m.y)+(.030+.034*high)*max(0.,m.z);
  g+=.06*exp(-y*.05)*(.4+.6*max(0.,m.z));
  return silver(g);
}
// Cast concrete. Boards of the formwork, the joint between two pours, the
// holes of the ties, and years of rain. p in units of the city, y up; pitch:
// width of a panel and height of a pour.
vec3 concrete(vec2 p,vec2 pitch,float seed){
  float w=max(.01,.55*fwidth(p.y)), near=fade(.35,1.5,w), close=fade(.08,.3,w);
  float board=1.96, row=floor(p.y/board), shift=hash(vec2(row,seed))*31.;
  float plank=hash(vec2(row+seed*7.,floor((p.x+shift)/29.)));
  float g=.80+.30*(plank-.5)*near;
  g*=1.-.34*near*joints(p.y,board,.055)-.25*close*joints(p.x+shift,29.,.05);
  // Clouds in the cement; the grain of the wood, seen up close.
  g*=.70+.42*noise(p*vec2(.021,.03)+seed*5.)+.18*noise(p*vec2(.11,.17)+seed);
  g*=1.+close*(.22*(noise(vec2(p.x*.5,p.y*9.)+plank*40.)-.5)+.2*(noise(p*3.7)-.5));
  // Rain runs down in dark streaks, lime in a few pale ones.
  float run=noise(vec2(p.x*.33+seed*3.,p.y*.011))*.7+noise(vec2(p.x*1.3,p.y*.021+seed))*.3;
  g*=1.-.36*smoothstep(.5,.86,run)+.16*fade(.14,.34,run);
  g*=1.-.5*joints(p.y,pitch.y,.13)-.34*joints(p.x,pitch.x,.09);
  // Four ties to a panel, each a cone with its shadow above.
  vec2 t=abs(fract(p/pitch)-.5)*pitch-pitch*vec2(.3,.26), a=fwidth(p)*.7+.01;
  float hole=length(t);
  g*=1.-.72*fade(.34-a.y,.34+a.y,hole)*min(1.,.34/a.y);
  return g*vec3(.43,.425,.415);
}
// Plain wall, with nothing on it that is narrow and brighter than the rest.
bool plain=false;
void show(vec3 c,float mark){
  vec3 at=from(), ray=(pos-at)/max(1.,at.z-pos.z);
  // Mist lies on the lake and drifts. It takes the light of the sky behind it.
  float y=max(0.,pos.y-W), drift=noise(vec2(pos.x*.013-stage.w*.05,y*.03+stage.w*.013))*.65+noise(vec2(pos.x*.041+stage.w*.07,y*.07))*.35;
  float mist=exp(-y*.052)*(.16+.62*drift*drift);
  float away=1.-exp(-max(0.,street.z-pos.z-40.)*.0021);
  vec3 far=veil(ray.xy);
  c=mix(c,far,away);
  c=mix(c,veil(vec2(ray.x,0.))*.9,mist);
  float fog=sweep.z*(1.-exp(-max(0.,length(pos-at)-260.)*.0012))*(.22+.78*exp(-max(pos.y,0.)*.006));
  c=mix(c,fogTone(),(kind==1?.18:.86)*fog);
  // What lies in the lake is marked for the pass that lays the water over it:
  // .2 plain wall, before which it can tell falling snow; .235 the rest; .3 the boat.
  if(under>.5) mark=kind==${BOAT}?.3:plain?.2:.235;
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),mark);
}
`;

export const people = `
float limb(vec2 p,vec2 a,vec2 b,float r){vec2 d=b-a,q=p-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
float box2(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
`;

// The reader's window, where the camera begins and ends: the one warm room in
// these houses. The wall is so thick that its sill is a seat; somebody has
// drawn up their knees there and holds the letter to a hanging lamp.
const nook = `
vec3 nook(vec2 e,vec2 ray,float px){
  float soft=1.1/px;
  // u: in window heights, y down; v: the back wall, which moves with the eye.
  vec2 u=vec2(e.x*pane.x/pane.y,e.y), v=u+ray*.22;
  const vec3 amber=vec3(1.,.47,.15);
  vec2 lamp=vec2(.115,-.2), d=u-lamp;
  float glow=exp(-dot(d,d)*7.5);
  // Bare plaster, a shelf with a few books, a print.
  vec3 c=mix(amber*vec3(.17,.12,.09),amber*vec3(1.2,1.02,.86),glow)*(.93+.1*noise(v*vec2(23.,31.)));
  vec2 s=v-vec2(-.11,-.17);
  float k=floor(s.x*66.), tall=.045+.03*hash(vec2(k,3.));
  float books=max(abs(s.x)-.1,abs(s.y+tall*.5)-tall*.5);
  c=mix(c,mix(vec3(.3,.13,.07),vec3(.85,.62,.4),hash(vec2(k,8.)))*(.2+.9*glow)*(.55+.45*step(.16,fract(s.x*66.))),fade(-soft,soft,books)*step(.13,hash(vec2(k,5.))));
  c=mix(c,vec3(.09,.045,.025)*(1.+2.*glow),fade(-soft,soft,box2(s-vec2(0.,.006),vec2(.125,.006))));
  float print=box2(v-vec2(-.13,-.37),vec2(.055,.05));
  c=mix(c,amber*(.35+.5*smoothstep(-.38,-.34,v.y+.02*sin(v.x*70.)))*(.4+glow),fade(-soft,soft,print));
  c=mix(c,vec3(.05,.022,.012),fade(.002,.002+soft,abs(print)));
  // The lamp: a cord, a plain dish, the bulb under it.
  float dish=max(length(vec2(d.x,d.y-.052))-.075,d.y);
  c=mix(c,vec3(.06,.028,.016),fade(-soft,soft,min(max(abs(d.x)-.0022,d.y+.02),dish)));
  c+=vec3(2.1,1.5,.8)*(exp(-dot(d-vec2(0.,.008),d-vec2(0.,.008))*1500.)+.16*exp(-dot(d-vec2(0.,.02),d-vec2(0.,.02))*70.));
  // The sill, and what is on it: a cup.
  float ledge=.432;
  c=mix(c,vec3(.36,.2,.1)*(.35+1.5*exp(-sq((u.x-lamp.x)*3.2))),smoothstep(ledge-soft,ledge+soft,u.y));
  c+=amber*.55*fade(.003,.003+soft,abs(u.y-ledge))*exp(-sq((u.x-lamp.x)*3.));
  vec2 g=u-vec2(.228,ledge-.017);
  c=mix(c,vec3(.8,.62,.44)*(.55+.6*step(g.x,0.)),fade(-soft,soft,min(box2(g,vec2(.014,.016)),abs(length(g-vec2(.017,0.))-.009)-.003)));
  // The reader, against the left jamb.
  vec2 m=u-vec2(-.03,0.);
  m.y-=.0022*sin(stage.w*1.3)*fade(.05,.3,m.y);
  float legs=min(limb(m,vec2(-.135,.385),vec2(.035,.21),.036),min(limb(m,vec2(.035,.21),vec2(.115,.4),.026),limb(m,vec2(.115,.413),vec2(.16,.419),.014)));
  float legs2=min(limb(m,vec2(-.12,.39),vec2(.075,.25),.033),limb(m,vec2(.075,.25),vec2(.17,.405),.024));
  float back=min(limb(m,vec2(-.165,.14),vec2(-.15,.36),.056),limb(m,vec2(-.15,.1),vec2(-.13,.24),.05));
  float skull=min(length((m-vec2(-.112,-.008))*vec2(1.06,1.))-.041,limb(m,vec2(-.138,.05),vec2(-.118,.015),.019));
  float face=limb(m,vec2(-.079,-.004),vec2(-.072,.004),.006);
  float hair=min(length((m-vec2(-.126,-.022))*vec2(1.,1.1))-.043,limb(m,vec2(-.155,-.01),vec2(-.168,.075),.017));
  float arm=min(limb(m,vec2(-.145,.13),vec2(-.055,.215),.022),limb(m,vec2(-.055,.215),vec2(.012,.125),.015));
  vec3 lit=amber*(.4+1.5*glow);
  // Dark trousers, a light grey jumper that is too large.
  c=mix(c,vec3(.022,.024,.034)*lit,fade(-soft,soft,legs2));
  c=mix(c,vec3(.042,.044,.06)*lit*(1.+1.4*fade(0.,.024,-legs)),fade(-soft,soft,legs));
  float feet=limb(m,vec2(.118,.413),vec2(.16,.419),.0145);
  c=mix(c,vec3(.55,.5,.46)*lit*.6,fade(-soft,soft,feet));
  float knit=.94+.06*sin(m.y*420.)*fade(.002,.006,soft);
  c=mix(c,vec3(.50,.60,.86)*lit*knit*(.26+.95*smoothstep(-.215,-.09,m.x)),fade(-soft,soft,back));
  c=mix(c,vec3(.98,.66,.52)*lit*(.42+.75*smoothstep(-.14,-.075,m.x))*(1.-.35*fade(.02,.045,m.y)),fade(-soft,soft,min(skull,face)));
  c=mix(c,vec3(.05,.036,.034)*lit*(1.+1.1*smoothstep(-.13,-.09,m.x)),fade(-soft,soft,hair)*smoothstep(.034,.040,length(m-vec2(-.082,.008))));
  c=mix(c,vec3(.56,.67,.95)*lit*knit*(1.-.38*fade(0.,.009,-arm)),fade(-soft,soft,arm));
  c=mix(c,vec3(.98,.66,.52)*lit,fade(-soft,soft,length(m-vec2(.014,.122))-.0145));
  vec2 q=mat2(.9,-.44,.44,.9)*(m-vec2(.034,.092));
  c=mix(c,vec3(1.9,1.62,1.2)*(1.-.32*step(.55,fract(q.y*58.))*step(abs(q.x),.024)*step(abs(q.y),.044)),fade(-soft,soft,box2(q,vec2(.033,.054))));
  return c;
}
`;

// Every other room, in greys. Far off: a lamp somewhere, a blind let down to
// some height, something dark along the foot. Close by: the same with edges.
const rooms = `
vec3 lamplight(vec2 e,float a,float b,vec3 hot,vec3 low,float soft){
  vec2 at=vec2((a-.5)*.56,-.16+.42*(b-.5)), d=(e-at)*vec2(1.05,1.25);
  float halo=exp(-dot(d,d)*5.6), core=exp(-dot(d,d)*46.);
  float blind=step(.55,fract(a*7.1))*fade(-soft,soft,e.y+.5-.42*fract(b*5.3)), hand=b>.5?1.:-1.;
  float cloth=step(fract(a*3.7),.42)*smoothstep(-soft,soft,hand*e.x-.16-.14*fract(b*9.7));
  float foot=smoothstep(-soft,soft,e.y-.3-.12*step(0.,sin(e.x*7.+a*30.)))*step(.3,b);
  vec3 c=mix(low,hot,halo)+hot*.55*core;
  c*=(1.-.34*blind)*(1.-.3*cloth*(.8+.2*sin(e.x*60.)))*(1.-.42*foot);
  return c;
}
`;

export const solidFS = head + `
uniform float focus, bustle;
` + glass + bounce + people + nook + rooms + keepsakes + `
// What the windows see over the lake: the back of the fog, in banks, paler
// towards the side the light comes from; no shore, and not a lamp.
vec3 across(vec3 d){
  vec2 at=d.xy/max(.3,abs(d.z));
  float side=.55+.75*smoothstep(-.4,.4,at.x);
  return prospect(at,silver(.055*side),silver(.3*side),silver(.07*side),.03,vec3(0.));
}
void main(){
  float seed=hash(vec2(shape.x,pane.w));
  vec2 pitch=vec2(3.*cells.z,2.*cells.w);
  if(n.z<.5){
    vec2 at=n.y>.5?pos.xz:vec2(pos.z,pos.y);
    show(concrete(at,vec2(22.,pitch.y),seed+2.)*lightOn(n),1.);return;
  }
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5, w=max(vec2(.008),.55*fwidth(p));
  vec2 count=vec2(pane.z,shape.w), cell=(p-cells.xy-.5*pane.xy)/cells.zw, id=clamp(floor(cell+.5),vec2(0.),count-1.);
  vec2 q=(cell-id)*cells.zw, h=.5*pane.xy;
  vec3 at=from();
  vec2 ray=(pos.xy-at.xy)*vec2(1.,-1.)/max(1.,at.z-pos.z);
  float a=hash(id+pane.w*.37), b=hash(id.yx+pane.w*.71+9.), aa=max(w.x,w.y);
  float px=pane.x/(2.*w.x), close=smoothstep(.03,.075,pane.x*lens.x/max(1.,at.z-pos.z));
  int i=int(pane.w+id.y*pane.z+id.x);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float power=round(255.*data.a);
  vec3 ink=data.rgb*data.rgb, light=lightOn(n);

  // The wall. Pours follow the floors and panels follow the windows, so no
  // joint ever cuts an opening.
  vec3 rock=concrete(vec2(p.x-cells.x-.5*pane.x-.5*cells.z,-(p.y-cells.y-.5*pane.y-.5*cells.w)),pitch,seed);
  vec3 c=rock*light;
  // Light leaks round the edge that faces it, and is gone at the other.
  float side=shape.x-p.x;
  c*=.78+.95*exp(-side*.055)-.25*exp(-p.x*.05);
  c+=rock*silver(.2)*band(side,0.,.55,w.x);
  // A thin roof slab over a gap of shadow.
  c*=1.-.8*band(p.y,2.6,3.7,w.y);
  c+=rock*silver(.16)*band(p.y,0.,.5,w.y);
  // The lake has stood higher: a dark foot under a pale line.
  float dry=pos.y-W-5.5-1.1*noise(vec2(pos.x*.13,seed))-.5*noise(vec2(pos.x*.9,seed+3.));
  c*=1.-.6*fade(-.5,.4,dry);
  c+=rock*light*.5*band(dry,.3,1.,w.y);

  // The opening goes through a thick wall: first the reveal, then the glass.
  float sd=max(abs(q.x)-h.x,abs(q.y)-h.y);
  const float deep=1.9;
  vec2 g=q+ray*deep, e=g/pane.xy, off=abs(g)-h;
  float inner=max(off.x,off.y);
  vec3 jamb=off.x>off.y?vec3(-sign(g.x),0.,0.):vec3(0.,sign(g.y),0.);
  // Nobody at home: a black room behind glass with the fog of this side in it.
  float post=(a>.5?.17:-.17)*pane.x;
  vec3 view=normalize(pos-at), glass=across(mirrored(view,n,e,fract(a*3.7+b*5.3+.37*step(post,g.x))))*sheen(view,n);
  // Its frame of dark steel, one post out of the middle; none where there is
  // something to be read.
  float what=close>0.?found(i):-1.;
  float bars=max(band(inner,-.26,0.,aa),(what<0.?1.:1.-close)*band(g.x-post,-.12,.12,w.x));
  glass=silver(.0016)+glass*(1.-.3*max(fade(.1,1.3,h.x-q.x),fade(.1,1.7,q.y+h.y)));

  float lit=0.;
  vec3 room=vec3(0.), spill=vec3(0.);
  if(power>=128.){
    float level=(power-128.)/127., top=max(ink.r,max(ink.g,ink.b));
    // White ink is lamplight on white walls, no two lamps alike; an ink
    // somebody chose keeps its colour.
    float chosen=smoothstep(.12,.4,distance(ink/max(.001,top),vec3(1.)));
    vec3 bulb=mix(mix(vec3(.93,1.,1.09),vec3(1.1,1.,.84),a),vec3(1.),.8*chosen);
    vec3 hot=mix(ink,vec3(top),.5*chosen+.2)*bulb*3.0, low=ink*bulb*.66;
    room=lamplight(e,a,b,hot,low,.75/max(2.,px))*(.78+.4*fract(a*5.7+b*3.1));
    lit=level; room*=mix(1.,level,step(.5,level));
    spill=mix(low,hot,.25);
  }else{
    float level=power/${roomScale.toFixed(1)}, own=1.-step(.5,abs(float(i)-focus));
    // Rooms go dark while the writing is up, first of all beside it.
    float stay=max(close,bustle*smoothstep(.4,1.,bustle+.35*b))*.85;
    float by=0.;
    if(power>0.&&close<1.){
      for(int k=0;k<9;k++){
        vec2 to=id+vec2(k%3-1,k/3-1);
        if(any(lessThan(to,vec2(0.)))||any(greaterThanEqual(to,count))) continue;
        int j=int(pane.w+to.y*pane.z+to.x);
        by=max(by,step(.5,texelFetch(lamps,ivec2(j&255,j>>8),0).a));
      }
    }
    stay=mix(stay*(1.-by),1.,close);
    lit=min(1.,level*stay*1.4);
    vec3 tone=ink*mix(vec3(.93,1.,1.1),vec3(1.08,1.,.88),b)*(.5+.7*b);
    room=lamplight(e,a,b,tone*1.8,tone*.32,.75/max(2.,px));
    float tall=.5*pane.y/pane.x;
    if(guest>=0.){
      hand=-sign(post);
      vec3 grey=vec3(dot(tone,vec3(.333)));
      room=mix(room,vec3(dot(settle(vec3(dot(room,vec3(.333))),e,ray,tall,tall-.05,grey,.5/px),vec3(.45,.32,.23))),close);
    }
    // Whatever its colours were, this city keeps the light and the shade.
    if(what>=0.) room=mix(room,vec3(dot(keepsake(vec2(e.x+ray.x*.12,(e.y+ray.y*.12)*2.*tall),tall,what,vec3(1.),.5/px),vec3(.5,.35,.25)))*tone*1.4,close);
    spill=tone*.55;
    if(own>.5){
      // The reader's lamp is the only one that burns gold.
      room=mix(vec3(1.35,.62,.19),nook(e,ray,2.*px*pane.y/pane.x),close);
      lit=min(1.,level*mix(stay,1.,close)*1.5);
      spill=vec3(1.,.45,.14);
    }
  }
  glass=mix(glass,room,lit);
  glass=mix(glass,silver(.004)+spill*lit*.05,bars*.86);
  // The reveal: cast like the wall, and lit from the room.
  float depth=clamp(1.-(max(off.x,off.y))/max(.02,deep*max(abs(ray.x),abs(ray.y))),0.,1.);
  vec3 cheek=rock*(silver(.13*(.5+.5*jamb.x)*step(.1,abs(jamb.x))+.1*max(0.,jamb.y)+.006)+spill*lit*(.35+.75*depth));
  glass=mix(glass,cheek,smoothstep(-aa,aa,inner));
  c=mix(c,glass,fade(-aa,aa,sd));
  // On the arris and on the wall around.
  float off2=max(0.,sd), wide=band(q.x,-h.x-.1,h.x+.1,w.x);
  vec2 rest=.5*cells.zw-abs(q);
  c+=rock*step(0.,sd)*(spill*lit*(.2*exp(-2.2*off2)+.06*exp(-.6*off2))*smoothstep(0.,1.4,min(rest.x,rest.y))+silver(.085)*band(q.x,-h.x-.34,-h.x,w.x)*step(abs(q.y),h.y)+silver(.12)*wide*band(q.y,h.y,h.y+.34,w.y));
  if(close<1.) c+=rock*bounce(cell,count,pane.w,vec2(0.))*vec3(1.,1.25,1.66)*.05*(1.-close)*step(0.,sd);
  plain=sd>1.5&&side>1.5;
  show(c,.96);
}
`;

export const solidVS = `#version 300 es
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 center;
layout(location=3) in vec4 dimensions;
layout(location=4) in vec4 grid;
layout(location=5) in vec4 windowInfo;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens, stage;
uniform vec2 boat; // x and z on the water
flat out vec4 shape, cells, pane;
flat out vec3 n;
flat out int kind;
flat out float under;
out vec3 pos, local;
const float W=${waterY.toFixed(1)};
void main(){
  under=step(${TWIN.toFixed(1)},center.w);
  float code=center.w-${TWIN.toFixed(1)}*under;
  kind=int(code);
  // A box is turned inside out first, so that its double in the lake shows
  // its outside again.
  vec3 v=vertex, m=normal, at=center.xyz;
  if(under>.5){ v.y=-v.y; m.y=-m.y; }
  shape=dimensions; cells=grid; pane=windowInfo;
  n=m; local=v*dimensions.xyz;
  if(kind!=1) at.xz+=stage.y*windowInfo.zw;
  if(kind==${BRANCH}){
    // From one end of a limb to the other. A twig thinner than a pixel is
    // drawn as wide as one and fades instead: local.x is what it covers.
    vec3 u=normalize(dimensions.xyz), s=normalize(cross(u,vec3(0.,0.,1.))), f=cross(s,u);
    vec3 to=at+dimensions.xyz*(v.y+.5);
    float r=mix(shape.w,grid.x,v.y+.5), least=.55*stage.z*max(1.,eye.z-to.z)/lens.x, wide=max(r,least);
    pos=to+(s*v.x+f*v.z)*2.*wide;
    n=normalize(s*m.x+u*m.y+f*m.z);
    local=vec3(max(.42,min(1.,r/least)),v.x*2.,v.y);
  } else if(kind==${BOAT}){
    // It rocks on the last of the swell.
    float roll=.045*sin(stage.w*.9)+.02*sin(stage.w*1.7+1.);
    vec3 b=local+vec3(0.,.5*dimensions.y,0.);
    b.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*b.xy;
    pos=vec3(boat.x,at.y-.5*dimensions.y+.22*sin(stage.w*.7),boat.y)+b;
  } else pos=at+local;
  vec3 seen=vec3(pos.x,under>.5?2.*W-pos.y:pos.y,pos.z), view=basis*(seen-eye);
  float depth=${DEPTH_A}*view.z${DEPTH_B};
  // The double keeps its place on the screen but lies in the plane of the
  // water: the depth where the line of sight meets it. Nearer things a hair higher.
  // What a narrow frame moves behind the houses goes behind their doubles too.
  float rank=fract(code);
  if(kind!=1&&stage.y*windowInfo.w<0.) rank*=.4;
  if(under>.5) depth=${DEPTH_A}*view.z${DEPTH_B}*(eye.y-seen.y)/(eye.y-W)-view.z*(2e-5+6e-4*rank);
  gl_Position=vec4(view.xy*lens.xy+lens.zw*view.z,depth,view.z);
}`;
