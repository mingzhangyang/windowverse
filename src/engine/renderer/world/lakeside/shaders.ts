// 月落长阶 by the lake: the program of the four towers, and what it shares
// with the town around them (./townShaders.ts) and the terrace in front.
import { harborVertex } from "../harborShaders";
import { bounce, fade, joints, rooms } from "../homeShaders";
import { roomScale } from "../lights";
import { common, solidVS as vertex } from "../shaders";
import { PILLAR, SALON, STONE } from "./parts";

/** Replace the one place where `from` occurs; fail at import if it is gone. */
export function edit(source: string, from: string, to: string): string {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`the shared shader changed: ${from.slice(0, 80)}`);
  return parts.join(to);
}

export const head = common + fade + joints + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye, sweep;
uniform vec4 lens;
uniform sampler2D lamps;
const vec3 amber=vec3(1.,.44,.12);
// Moon over the right-hand roofs, a blue sky, and the lit quay from below.
vec3 lightOn(vec3 m){
  vec3 c=vec3(.027,.045,.082)*(.72+.28*m.y)+vec3(.19,.236,.335)*max(0.,dot(m,vec3(.6,.55,.58)));
  return c+amber*(.085*exp(-max(0.,pos.y)*.03)+.012)*(.45+.55*max(0.,m.z));
}
// Pale limestone in courses, rain-washed in streaks.
vec3 stone(vec2 p){
  float grain=.5*noise(p*1.7)+.5*noise(p*.31), run=noise(vec2(p.x*.55,p.y*.035));
  return vec3(.45,.415,.36)*(.6+.52*grain+.22*run);
}
float seam(vec2 at,vec2 pitch,float width){return max(joints(at.x,pitch.x,width),joints(at.y,pitch.y,width));}
void show(vec3 c,float mark){
  // Aerial perspective, then weather. The writing keeps most of its contrast.
  float far=1.-exp(-max(0.,street.z-pos.z-60.)*.00135);
  c=mix(c,vec3(.021,.05,.108)+cool*.03*exp(-max(0.,pos.y)*.012),far);
  float fog=sweep.z*(1.-exp(-max(0.,length(pos-eye)-260.)*.0012))*(.22+.78*exp(-max(pos.y,0.)*.006));
  c=mix(c,fogTone(),(kind==1?.18:.86)*fog);
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),mark);
}
`;

// The opening pane: a hotel room by the lake. Somebody reads the letter at
// the window, beside a shaded lamp; a picture and a tall mirror hang behind.
const suite = `
float slab(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
vec3 suite(vec2 e,vec2 ray,float a,float b,float own,vec3 tone,float px){
  float soft=1.6/px, side=own>.5||a>.5?1.:-1.;
  vec2 u=vec2((e.x+ray.x*.5)*side,(e.y+ray.y*.25)*1.52);
  vec2 d=u-vec2(.23,.14);
  float lamp=1./(1.+dot(d,d)*9.);
  // Panelled wall under a moulding, warmer towards the lamp.
  vec3 c=mix(tone*tone*.38,tone*1.7,lamp)*(.94+.06*cos(u.x*60.));
  float panel=slab(u-vec2(-.22,-.12),vec2(.17,.36),.02);
  c*=1.+.4*fade(0.,soft+.012,abs(panel))-.22*fade(0.,soft+.012,abs(panel-.02));
  // An oval mirror over there, a landscape over here.
  if(own>.5||b>.5){
    float glass=length((u-vec2(-.22,-.16))*vec2(1.45,1.))-.19;
    c=mix(c,tone*(.5+.9*smoothstep(-.4,.1,u.y+u.x*.7)),fade(-soft,soft,glass));
    c=mix(c,vec3(1.,.62,.24)*(.25+lamp),fade(0.,soft+.014,abs(glass)-.012));
  }
  vec3 dark=tone*tone*.07;
  c=mix(c,dark,fade(0.,soft,abs(d.x)-.011)*step(.05,d.y));
  float h=clamp((d.y+.1)/.19,0.,1.);
  c=mix(c,(mix(tone,vec3(1.),.42)*3.1)*(.75+.4*h),fade(0.,soft,abs(d.x)-.055-.075*h)*step(abs(d.y),.095));
  // Table, armchair, and in the opening window its reader with a sheet.
  float sd=min(slab(u-vec2(.25,.5),vec2(.17,.02),.01),slab(u-vec2(.25,.66),vec2(.02,.17),0.));
  sd=min(sd,min(slab(u-vec2(-.21,.46),vec2(.15,.21),.09),slab(u-vec2(-.17,.63),vec2(.24,.14),.06)));
  if(own>.5){
    float head=min(length((u-vec2(-.13,.15))*vec2(1.12,1.))-.075,length(u-vec2(-.185,.115))-.045);
    sd=min(sd,min(head,slab(u-vec2(-.16,.4),vec2(.115,.19),.09)));
    sd=min(sd,slab(mat2(.86,-.5,.5,.86)*(u-vec2(-.02,.36)),vec2(.1,.03),.028));
  }
  c=mix(c,vec3(.02,.012,.01)*tone+tone*.8*exp(-abs(sd)*40.)*lamp*smoothstep(-.24,-.05,u.x),fade(-soft,soft,sd));
  if(own>.5){
    vec2 q=mat2(.95,.31,-.31,.95)*(u-vec2(.05,.3));
    c=mix(c,vec3(1.5,1.15,.72)*(.8-.35*step(.6,fract(q.y*24.))*step(abs(q.x),.04)),fade(-soft,soft,slab(q,vec2(.055,.075),.004)));
  }
  c*=1.-.72*smoothstep(.7-soft,.7+soft,u.y);
  // Long curtains, tied back; in some rooms almost closed.
  float hem=.36-(1.-own)*.2*fract(b*9.1)-.06*cos(u.y*2.1);
  return mix(c,mix(tone*tone,tone,.5)*(.32+.7*lamp)*(.68+.32*sin(abs(e.x)*82.+2.*sin(e.y*5.))),.95*smoothstep(hem-soft,hem+soft,abs(e.x)));
}
`;

export const solidFS = head + `
uniform float focus, bustle;
` + rooms + bounce + suite + `
void main(){
  if(n.z<.5){show(stone(vec2(pos.z,pos.y))*lightOn(n)*.5,1.);return;}
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5, w=max(vec2(.008),.55*fwidth(p));
  vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw, id=floor(cell+.5), q=(cell-id)*cells.zw, e=q/pane.xy, count=vec2(pane.z,shape.w);
  vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
  float a=hash(id+pane.w*.37), b=hash(id.yx+pane.w*.71+9.);
  float px=pane.x/(2.*w.x), detail=smoothstep(4.,15.,px);
  float close=smoothstep(.03,.075,pane.x*lens.x/max(1.,eye.z-pos.z));
  if(any(lessThan(id,vec2(0.)))||any(greaterThanEqual(id,count))){show(stone(pos.xy)*lightOn(n)*.6,.96);return;}
  int i=int(pane.w+id.y*pane.z+id.x);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float power=round(255.*data.a);
  vec3 ink=data.rgb*data.rgb;
  // Iron and glass from pier to pier: slim posts, a deeper transom at every
  // floor, and in each light one bar across and one down.
  vec2 rim=.5*cells.zw-abs(q);
  float post=fade(.24-w.x,.24+w.x,rim.x), floors=fade(.62-w.y,.62+w.y,rim.y);
  vec2 bar=vec2(abs(q.x),abs(q.y+.2*pane.y));
  float bars=max(fade(.13-w.x,.13+w.x,bar.x),fade(.13-w.y,.13+w.y,bar.y));
  bars*=min(1.,.36/max(w.x,w.y));
  vec3 iron=vec3(.021,.025,.034)*(.8+.5*noise(pos.xy*.7))+vec3(.02,.023,.03)*fade(0.,.5,rim.x);
  iron+=vec3(.034,.037,.047)*fade(.12,.3,abs(rim.y-.4))*step(0.,-q.y);
  // The lake's night in the panes: each hangs a hair out of true.
  float gleam=smoothstep(-.12,.2,-ray.y+.1*(a-.5)+.05*(noise(pos.xy*.05)-.5));
  vec3 glass=vec3(.0024,.0054,.0135)*(.6+.9*a)+vec3(.009,.0185,.041)*gleam*(.25+1.1*b*b)*(.8-.55*e.y);
  // Pale curtains hang behind some of them.
  glass+=vec3(.0066,.0085,.014)*step(.62,b)*smoothstep(.1,.16,(a>.5?e.x:-e.x)+.2*a)*(1.+.4*sin(e.x*52.));
  vec3 c=mix(glass,iron,max(max(post,floors),bars*.8));

  if(close<1.) c+=bounce(cell,count,pane.w,vec2(0.))*vec3(.05,.027,.012)*(1.-close);
  vec2 off=abs(q)-.5*pane.xy;
  float sd=max(off.x,off.y);
  if(power>=128.){
    float level=(power-128.)/127.;
    // Lamplight, whatever the ink: whites burn to candle yellow.
    float warm=max(smoothstep(.5,.9,min(ink.g,ink.b)/max(.01,max(ink.r,ink.b))),smoothstep(.12,.5,ink.r-ink.b));
    vec3 lit=mix(ink*mix(vec3(3.4,3.,2.8),vec3(4.5,1.85,.56),warm),home(e,ray,a,b,mix(burn(ink),ink,.3))*1.9,.62*detail);
    lit*=(.9+.24*a)*(1.-.62*bars*detail);
    // Keep a dark line between two lit windows at every size.
    c=mix(c,lit*mix(1.,level,step(.5,level)),level*fade(-min(2.4*max(w.x,w.y),.4*pane.x),0.,sd));
  }else if(power>0.){
    float level=power/${roomScale.toFixed(1)}, own=1.-step(.5,abs(float(i)-focus));
    // Rooms go dark while the writing is up, first of all beside it.
    float stay=max(close,bustle*smoothstep(.4,1.,bustle+.35*b))*.85;
    if(stay<.8||close<1.){
      float near=0.;
      for(int k=0;k<9;k++){
        vec2 at=id+vec2(k%3-1,k/3-1);
        if(any(lessThan(at,vec2(0.)))||any(greaterThanEqual(at,count))) continue;
        int j=int(pane.w+at.y*pane.z+at.x);
        near=max(near,step(.5,texelFetch(lamps,ivec2(j&255,j>>8),0).a));
      }
      stay=mix(stay*(1.-near),1.,close);
    }
    vec3 tone=mix(ink,vec3(1.,.55,.2),.8);
    vec3 lit=home(e,ray,a,b,mix(burn(ink),amber,.8))*(.4+.8*b);
    if(close>0.) lit=mix(lit,suite(e,ray,a,b,own,tone,px),close);
    lit*=level*stay*(1.-.9*bars*max(.5,detail));
    c=mix(c,max(c,lit),fade(-w.x,w.x,sd));
    c+=tone*level*stay*(.012+.09*floors)*exp(-1.4*max(0.,sd))*step(0.,sd);
  }
  show(c,.96);
}
`;

export const solidVS = edit(edit(edit(vertex, "uniform float trainX", "uniform vec2 stage;\nuniform float trainX"), "pos=center.xyz+local;", `pos=center.xyz+local;
  // The ends of the terrace (./terrace.ts) stand closer in a narrow frame.
  if(kind>=${PILLAR} && windowInfo.w>0.) pos.x+=(center.x-stage.x)*(stage.y-1.);`), harborVertex, `
  if(kind>=${STONE} && kind<${SALON} && vertex.y>0.) local.xz*=1.-grid.xy;
  if(kind>=${STONE} && kind<${SALON}) n=normalize(n+vec3(0.,dot(abs(n.xz)*grid.xy,dimensions.xz)*.5/dimensions.y,0.));
`);
