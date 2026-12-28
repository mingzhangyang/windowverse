// 霓虹天轨 across the square: the program of the four message towers, and what
// it shares with the blocks, the street and the people (./cityShaders.ts).
import { bounce, fade, joints, rooms } from "../homeShaders";
import { harborVertex } from "../harborShaders";
import { roomScale } from "../lights";
import { common, solidVS as vertex } from "../shaders";
import { carVertex } from "../streetShaders";
import { BLOCK, CAR, CONCRETE, DOUBLE, WALKER } from "./parts";

/** Replace the one place where `from` occurs; fail at import if it is gone. */
export function edit(source: string, from: string, to: string): string {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`the shared shader changed: ${from.slice(0, 80)}`);
  return parts.join(to);
}

/** The one key light, and the air it hangs in. The sky, the haze between the
 *  blocks and every wall read these, so they always agree. */
export const market = `
uniform float middle; // x between the message towers
// The neon at the end of the avenue behind the last message tower, right of it;
// and the gold of shops, eaves and garden lamps.
const vec3 rose=vec3(1.,.15,.56), shop=vec3(1.,.47,.13);
vec3 stalls(){return vec3(middle+372.,46.,-300.);}
// Rain haze at a place: indigo, and pink towards the avenue.
vec3 murk(float x,float y){
  float d=(x-middle-372.)/215.;
  return vec3(.021,.0215,.08)*(.5+.6*exp(-max(0.,y)*.007))+rose*.4*exp(-d*d)*exp(-max(0.,y-15.)*.0105);
}
`;

export const head = common + fade + joints + market + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye, sweep;
uniform vec4 lens;
uniform sampler2D lamps;
// How much of the avenue's light a wall turned to m gets here.
float keyed(vec3 m){
  vec3 to=stalls()-pos;
  return max(0.,dot(m,normalize(to)))/(1.+dot(to,to)*.0000105);
}
// Fronts face away from it: they lie in the indigo of the low cloud, warmed
// from below by the shops. What turns towards the avenue is pink.
vec3 lightOn(vec3 m){
  float y=max(0.,pos.y);
  return vec3(.088,.094,.25)*(.74+.26*m.y+.0004*min(y,400.))+rose*3.4*keyed(m)
    +shop*(.7*exp(-y*.052)+.06*exp(-y*.013))*(.35+.65*max(0.,m.z));
}
// Share of a pixel, x ± w, that lies between a and b.
float band(float x,float a,float b,float w){return clamp((min(b,x+w)-max(a,x-w))/(2.*w),0.,1.);}
// Satin bronze sheet: broad upright sheen, wet in streaks.
vec3 bronze(vec2 p,float seed){
  return mix(vec3(.49,.27,.285),vec3(.37,.27,.32),seed)*(.62+.42*noise(vec2(p.x*.55,p.y*.013))+.22*noise(vec2(p.x*2.3,p.y*.05)));
}
// A window with nobody at home: blue glass, not a hole. Every leaf hangs a
// little out of true and shows another piece of the sky; sheers behind some.
// e: −½…½ across the pane, y down. turn: how much of the avenue it reflects.
vec3 glazing(vec2 e,float a,float b,float turn){
  float hand=a>.5?1.:-1., leaf=step(0.,e.x+.06*hand), k=fract(a*7.3+leaf*.41+b*3.1), along=pos.x+pos.z;
  float cloud=noise(vec2(along*.021+a*1.1+leaf*.3,pos.y*.017+b*.8)), bright=smoothstep(.1,1.,cloud*.72+.34*(.5-e.y)+.26*(k-.5));
  vec3 c=mix(vec3(.0036,.0085,.032),vec3(.021,.041,.128),bright*bright);
  c+=vec3(.035,.05,.11)*sq(sq(noise(vec2(along*1.2+a*9.,pos.y*.035))));
  float cloth=step(.4,b)*smoothstep(.02,.09,hand*e.x+.3*fract(a*11.)-.04);
  c=mix(c,vec3(.021,.027,.06)*(.86+.24*sin(e.x*44.+a*20.))*(1.15-.6*(e.y+.5)),.66*cloth);
  // Far inside, a lamp somebody forgot.
  if(kind!=1) c+=vec3(.075,.03,.007)*step(.9,fract(a*17.1+b*9.7))*exp(-dot(e-vec2(.2*hand,.12),e-vec2(.2*hand,.12))*26.);
  return c+rose*turn*(.35+.9*bright)*mix(1.,.55,cloth);
}
// The railing before a tall window: a sheet of glass and its handrail.
vec4 railing(float y,float top,float w){
  float sheet=smoothstep(top-w,top+w,y), rail=band(y,top-.045,top,w);
  return vec4(mix(vec3(.017,.03,.075)*(1.3-.6*y),vec3(.15,.13,.2),rail),max(.52*sheet,rail));
}
// The lamps hidden under every floor's edge. s: height above the edge.
vec3 eaves(float s,float w){return shop*(1.05*band(s,-.6,.12,w)+.2*exp(-.36*max(0.,-s))*step(s,0.));}
void show(vec3 c,float mark){
  float away=1.-exp(-max(0.,street.z-pos.z-30.)*.0021), aside=abs(pos.x-middle);
  // The outer blocks stand further back in the rain than their plots say.
  away=max(away,(.08+.00036*aside)*smoothstep(312.,322.,aside)*step(pos.z,-4.));
  c=mix(c,murk(pos.x,pos.y),away);
  float fog=sweep.z*(1.-exp(-max(0.,length(pos-eye)-260.)*.0012))*(.22+.78*exp(-max(pos.y,0.)*.006));
  c=mix(c,fogTone(),(kind==1?.16:.8)*fog);
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),mark);
}
`;

// A room as the writing shows it: a tube or a shaded lamp under the ceiling,
// light running down the walls, curtains drawn a different way in every flat,
// furniture dark along the foot.
const flat2 = `
vec3 lodging(vec2 e,float a,float b,vec3 hot,vec3 low){
  vec2 d=(e-vec2((a-.5)*.62,-.3+.2*b))*vec2(b>.55?.7:1.35,1.25);
  float halo=exp(-dot(d,d)*6.4);
  float gap=.2+.22*b, cloth=smoothstep(gap-.05,gap+.07,abs(e.x+.34*(a-.5)));
  float under=smoothstep(.24,.34,e.y+.16*(a-.5))*step(.3,fract(b*7.3))*smoothstep(-.32,-.2,e.x*(a>.5?1.:-1.));
  // Curtains let the light through in their own colour.
  vec3 dyed=mix(vec3(1.),mix(vec3(1.12,.86,.72),vec3(.74,1.,.86),step(.5,fract(a*9.1+b))),.75*cloth);
  return mix(low,hot,halo*(1.-.62*cloth)+.1*(1.-cloth))*dyed*(.84+.36*halo)*(1.-.5*under)*(1.1-.5*smoothstep(-.15,.5,e.y));
}
`;

export const solidFS = head + `
uniform float focus, bustle, hush; // hush: above this height people are at home all evening
` + rooms + bounce + flat2 + `
void main(){
  if(n.z<.5){
    if(n.y>.5){show(vec3(.1,.09,.12)*lightOn(n),1.);return;}
    // The end of the block: glass between bronze posts, a gallery at every
    // floor with its railing, lit from under its edge.
    float w=max(.01,.55*fwidth(pos.y)), wz=max(.01,.55*fwidth(pos.z)), at=(.5*shape.y-local.y-cells.y-.5*pane.y)/cells.w+.5, y=fract(at)-.5, bay=(local.z-.5*shape.z)/8.7, x=fract(bay)-.5;
    float a2=hash(vec2(floor(at),floor(bay)+pane.w)), b2=hash(vec2(floor(bay)+7.,floor(at)));
    vec3 lit2=lightOn(n), c=bronze(pos.zy,.3)*lit2*.55;
    vec3 inner=glazing(vec2(x*1.12,y*1.2),a2,b2,.5*keyed(n))+vec3(1.,.46,.13)*(pos.y>hush?.5:.16)*step(.8,b2)*exp(-6.*dot(vec2(x,y),vec2(x,y)));
    c=mix(c,inner,band(x,-.44,.44,wz/8.7)*band(y,-.38,.4,w/cells.w));
    vec4 guard=railing(y,.16,w/cells.w);
    c=mix(c,guard.rgb+rose*.22*keyed(n),guard.a);
    float edge=(.5-y)*cells.w; edge-=edge>.5*cells.w?cells.w:0.;
    c=mix(c,bronze(pos.zy,.1)*lit2*1.2,band(edge,-.1,1.1,w))+eaves(edge,w)*.9;
    show(c,1.);return;
  }
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5, w=max(vec2(.008),.55*fwidth(p));
  vec2 count=vec2(pane.z,shape.w), cell=(p-cells.xy-.5*pane.xy)/cells.zw, id=clamp(floor(cell+.5),vec2(0.),count-1.);
  vec2 q=(cell-id)*cells.zw, h=.5*pane.xy, e=q/pane.xy;
  vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
  float a=hash(id+pane.w*.37), b=hash(id.yx+pane.w*.71+9.);
  float px=pane.x/(2.*w.x), detail=smoothstep(9.,26.,px), aa=max(w.x,w.y);
  float close=smoothstep(.03,.075,pane.x*lens.x/max(1.,eye.z-pos.z));
  int i=int(pane.w+id.y*pane.z+id.x);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float power=round(255.*data.a);
  vec3 ink=data.rgb*data.rgb, light=lightOn(n);
  // Grazing light from the market: on every edge that turns to it.
  vec3 graze=rose*2.4*keyed(vec3(1.,0.,0.))*.42;

  // The wall: bronze posts from the shops to the roof between the windows, a
  // projecting slab at every floor.
  float seed=hash(vec2(shape.x,pane.w));
  vec3 rock=bronze(pos.xy,seed), c=rock*light*.92;
  float slab=abs(q.y)-.5*cells.w, s=q.y>0.?-slab:slab, x=abs(q.x)-.5*cells.z, turn=q.x>0.?x:-x;
  // A fin down the middle of every post, one flank pink, the other in shadow.
  c*=1.-.45*band(turn,-.95,-.3,w.x);
  c=mix(c,rock*light*1.7,band(turn,-.3,.3,w.x));
  c+=rock*graze*1.1*band(turn,.1,.36,w.x);
  // The slab: a brighter nosing, the light of the floor below on its underside.
  c=mix(c,rock*light*1.75,band(s,-.5,.62,w.y));
  c+=rock*(vec3(.09,.075,.13)*band(s,.42,.66,w.y)+shop*.16*band(s,-.62,-.3,w.y));
  c*=1.-.5*band(s,-1.35,-.62,w.y);
  // The coping above throws its light down the top floors.
  c+=rock*shop*.42*exp(-.11*p.y);

  float sd=max(abs(q.x)-h.x,abs(q.y)-h.y);
  float wide=band(q.x,-h.x-.5,h.x+.5,w.x);
  vec2 inside=vec2(h.x-q.x,q.y+h.y);
  // The reveal keeps its shadow on the glass; dark frames, two tall leaves.
  float shade=1.-.55*max(fade(.1,.6,inside.x),fade(.2,1.1,inside.y));
  vec3 glass=glazing(e,a,b,0.)*1.6*shade;
  float bars=max(band(sd,-.3,0.,aa),band(q.x+.06*pane.x*(a>.5?1.:-1.),-.13,.13,w.x));
  glass=mix(glass,rock*light*.42+graze*rock*.8*step(q.x,-h.x+.32),bars*.85);
  vec4 guard=railing(e.y,.27,w.y/pane.y);
  glass=mix(glass,guard.rgb,guard.a);

  float lit=0.;
  vec3 room=vec3(0.), spill=vec3(0.);
  if(power>=128.){
    float level=(power-128.)/127.;
    // The ink colours the room, its lamp stays nearly white: daylight tubes in
    // most flats, a warmer bulb in every fourth.
    float top=max(ink.r,max(ink.g,ink.b)), pale=.6+.2*b;
    vec3 tube=mix(vec3(.93,1.,1.04),vec3(1.16,1.,.8),step(.76,fract(a*5.1+b*2.3))*.85+.2*(a-.5));
    vec3 hot=mix(ink,vec3(top),pale)*tube*3.7, low=mix(ink,vec3(top),.3)*tube*.74;
    room=mix(lodging(e,a,b,hot,low),home(e,ray,a,b,mix(ink,vec3(top),.5))*2.,.7*detail)*(.66+.62*fract(a*5.7+b*3.1));
    lit=level; room*=mix(1.,level,step(.5,level));
    spill=mix(low,hot,.22);
  }else{
    float level=power/${roomScale.toFixed(1)}, own=1.-step(.5,abs(float(i)-focus));
    // Rooms go dark while the writing is up, first of all beside it.
    float stay=max(close,bustle*smoothstep(.4,1.,bustle+.35*b))*.85;
    if(power>0.&&(stay<.8||close<1.)){
      float by=0.;
      for(int k=0;k<9;k++){
        vec2 at=id+vec2(k%3-1,k/3-1);
        if(any(lessThan(at,vec2(0.)))||any(greaterThanEqual(at,count))) continue;
        int j=int(pane.w+at.y*pane.z+at.x);
        by=max(by,step(.5,texelFetch(lamps,ivec2(j&255,j>>8),0).a));
      }
      stay=mix(stay*(1.-by),1.,close);
    }
    vec3 tone=mix(ink,vec3(1.,.55,.2),.7);
    lit=min(1.,level*stay*1.4);
    // High above the writing some never leave.
    float late=step(hush,pos.y+q.y)*step(.9,fract(a*13.7+b*5.3))*(1.-close);
    if(late>lit){lit=late;tone=vec3(.4,.19,.075);}
    room=mix(lodging(e,a,b,tone*vec3(1.9,1.75,1.5),tone*vec3(.7,.5,.4)),home(e,ray,a,b,mix(burn(ink),vec3(1.,.44,.12),.8)),max(detail,close))*(.55+.7*b)*mix(1.,.8+level,close);
    spill=tone*.5*(.55+.7*b);
  }
  room*=(1.-.78*bars)*(1.-.3*fade(.2,1.1,inside.y))*(1.-.62*guard.a);
  c=mix(c,mix(glass,room,lit),fade(-aa,aa,sd));
  // Its light on the reveal, on the slab above and below, on the posts beside it.
  float out2=max(0.,sd);
  c+=rock*spill*lit*step(0.,sd)*(.3*exp(-2.4*out2)+.045*exp(-.45*out2)+wide*.1*band(s,-.5,.62,w.y));
  if(close<1.) c+=rock*bounce(cell,count,pane.w,vec2(0.))*vec3(.05,.055,.075)*(1.-close)*step(0.,sd);
  show(c,.96);
}
`;

export const solidVS = edit(edit(vertex, harborVertex, `
  if(kind>=${CONCRETE} && kind<${BLOCK}){
    if(vertex.y>0.) local.xz*=1.-grid.xy;
    local.y+=grid.z*local.x;
    n.x-=n.y*grid.z;
    n=normalize(n);
  }
`), carVertex, `
  // Cars and people cross the picture; without motion they stand where they start.
  if(kind==${CAR}) pos.x+=mod(windowInfo.y-abs(windowInfo.z)+windowInfo.x*traffic,windowInfo.y)-.5*windowInfo.y;
  if(kind==${WALKER}||kind==${DOUBLE}) pos.x+=mod(windowInfo.z+windowInfo.x*traffic+windowInfo.w,windowInfo.y)-.5*windowInfo.y-windowInfo.w;
`);
