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
// Dark honed stone, streaked by rain.
float tiles(vec2 p){
  return .66+.24*noise(p*vec2(.9,.23))+.26*noise(vec2(p.x*.7,p.y*.03))+.12*noise(p*2.7);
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
    vec3 end=vec3(.3,.3,.34)*tiles(pos.zy)*lightOn(n);
    if(n.y>.5) end*=.4;
    else{
      // Galleries round the end of every floor, each lit from under its edge.
      float w=max(.01,.55*fwidth(pos.y)), at=fract((.5*shape.y-local.y-cells.y-.5*pane.y)/cells.w), s=(.5-at)*cells.w;
      end*=1.-.5*band(abs(s+.16*cells.w),0.,.26*cells.w,w)*step(4.,.5*shape.z-abs(local.z));
      end+=eaves(s,w)*.8;
    }
    show(end,1.);return;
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

  // The wall: a stone of its own on every tower, a paler slab at each floor.
  float seed=hash(vec2(shape.x,pane.w));
  vec3 rock=mix(mix(vec3(.27,.29,.34),vec3(.33,.28,.31),step(.3,seed)),vec3(.29,.3,.31),step(.66,seed))*tiles(pos.xy);
  vec3 c=rock*light;
  float slab=abs(q.y)-.5*cells.w, s=q.y>0.?-slab:slab;
  c*=1.+.55*band(s,-.42,.42,w.y)-.4*band(s,-1.25,-.42,w.y);
  // The coping above throws its light down the top floors.
  c+=rock*shop*.6*exp(-.11*p.y);
  // Every fifth pier stands out: rose on its right, a shadow and a drain on its left.
  float mid=.5*count.x, turn=mod(count.x,2.)>.5?2.5:0., near=id.x+step(0.,q.x)-mid, x=q.x-sign(q.x)*.5*cells.z;
  if(mod(abs(near)+turn+.1,5.)<.3 && id.x+step(0.,q.x)>.5 && id.x+step(0.,q.x)<count.x-.5){
    c=mix(c,rock*light*1.28,band(x,-1.2,1.2,w.x));
    c+=rock*graze*2.2*band(x,.85,1.35,w.x);
    c*=1.-.6*band(x,-1.9,-1.2,w.x);
  }

  float sd=max(abs(q.x)-h.x,abs(q.y)-h.y);
  float wide=band(q.x,-h.x-.75,h.x+.75,w.x);
  // Concrete surround, a small rain hood above, a sill below.
  c*=1.+.3*band(sd,0.,.5,aa);
  c*=1.+wide*(.95*band(q.y,-h.y-1.25,-h.y-.75,w.y)-.55*band(q.y,-h.y-.75,-h.y,w.y));
  c*=1.+wide*(.8*band(q.y,h.y+.05,h.y+.6,w.y)-.4*band(q.y,h.y+.6,h.y+1.2,w.y));
  // Air conditioners on brackets, and the stain each has left.
  if(fract(a*3.7+b*1.9)<.46){
    vec2 box=q-vec2(.62*(b>.5?1.:-1.),h.y+1.85);
    float unit=max(abs(box.x)-1.35,abs(box.y)-.92);
    c=mix(c,vec3(.46,.48,.48)*light*(1.15-.5*box.y/.92),fade(-aa,aa,unit));
    c*=1.-.6*fade(-aa,aa,length(box-vec2(-.3,.05))-.62)*min(1.,.6/aa);
    c+=vec3(.46,.48,.48)*graze*1.4*band(box.x,1.,1.4,w.x)*band(box.y,-.92,.92,w.y);
    c*=1.-.3*band(box.x,-1.6,1.6,w.x)*band(box.y,.92,1.5,w.y);
  }

  // Night in the glass: the last of the cloud's light, blinds and curtains.
  float gleam=smoothstep(-.1,.2,-ray.y+.1*(a-.5)+.05*(noise(pos.xy*.05)-.5));
  vec3 glass=vec3(.0024,.0028,.0092)*(.6+.9*a)+vec3(.0082,.0085,.027)*gleam*(.3+1.4*b*b)*(.8-.5*e.y);
  glass+=vec3(.0095,.0105,.017)*step(.58,b)*smoothstep(.08,.2,(a>.5?e.x:-e.x)+.2*a);
  glass+=vec3(.013,.0145,.021)*step(b,.28)*fade(-.02,.06,e.y+.42-.8*fract(a*7.3)*fract(b*31.));
  vec2 inside=vec2(h.x-q.x,q.y+h.y);
  float shade=1.-.6*max(fade(.2,.8,inside.x),fade(.3,1.2,inside.y));
  glass*=shade;
  // Aluminium sliders: a frame and one stile where the leaves meet.
  float bars=max(band(sd,-.36,0.,aa),band(q.x+.06*pane.x*(a>.5?1.:-1.),-.17,.17,w.x));
  if(b>.62) bars=max(bars,band(q.y+.24*pane.y,-.15,.15,w.y));
  glass=mix(glass,vec3(.42,.44,.46)*light*(.4+.6*shade)+graze*.5*step(q.x,-h.x+.4),bars*.7);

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
  room*=(1.-.78*bars)*(1.-.3*fade(.2,1.1,inside.y));
  c=mix(c,mix(glass,room,lit),fade(-aa,aa,sd));
  // Its light on the reveal, the hood, the sill and the wall around.
  float out2=max(0.,sd);
  c+=rock*spill*lit*step(0.,sd)*(.42*exp(-1.6*out2)+.09*exp(-.45*out2)+wide*(.4*band(q.y,h.y+.05,h.y+.6,w.y)+.2*band(q.y,-h.y-1.25,-h.y-.75,w.y)));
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
