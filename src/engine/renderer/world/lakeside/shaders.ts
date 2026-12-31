// 月落长阶 by the lake: the program of the four towers, and what it shares
// with the town around them (./townShaders.ts) and the terrace in front.
import { harborVertex } from "../harborShaders";
import { bounce, fade, glass, joints, panes, rooms } from "../homeShaders";
import { keepsakes } from "../keepsakes/shaders";
import { roomScale } from "../lights";
import { common, solidVS as vertex } from "../shaders";
import { PILLAR, SALON, STONE } from "./parts";

/** Replace the one place where `from` occurs; fail at import if it is gone. */
export function edit(source: string, from: string, to: string): string {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`the shared shader changed: ${from.slice(0, 80)}`);
  return parts.join(to);
}

export const head = common + fade + joints + panes + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye, sweep;
uniform vec4 lens;
uniform sampler2D lamps;
${glass}const vec3 amber=vec3(1.,.44,.12);
// The moon stands behind the roofs, so fronts lie in blue shade and only what
// turns up or to the right catches it; the lit quay warms them from below.
vec3 lightOn(vec3 m){
  float y=max(0.,pos.y);
  vec3 c=vec3(.03,.05,.094)*(.8+.2*m.y+.0011*min(y,260.))+vec3(.2,.25,.36)*max(0.,dot(m,vec3(.72,.62,.1)));
  return c+amber*vec3(1.,1.08,1.)*(.2*exp(-y*.045)+.075*exp(-y*.014))*(.4+.6*max(0.,m.z));
}
// Pale limestone in courses, rain-washed in streaks.
vec3 stone(vec2 p){
  float grain=.5*noise(p*1.7)+.5*noise(p*.31), run=noise(vec2(p.x*.55,p.y*.035));
  return vec3(.45,.415,.36)*(.6+.52*grain+.22*run);
}
float seam(vec2 at,vec2 pitch,float width){return max(joints(at.x,pitch.x,width),joints(at.y,pitch.y,width));}
// What the windows see over the lake: moonlit cirrus, the hills of the other
// shore in their mist, a few lamps, the water. e: y down, k: the sash.
vec3 across(vec3 d){
  return prospect(d.xy/max(.3,abs(d.z)),vec3(.022,.046,.105),vec3(.115,.18,.32),vec3(.016,.033,.072),.07,amber*1.7);
}
vec3 mirror(vec2 e,float k){
  vec3 view=normalize(pos-eye);
  return across(mirrored(view,n,e,k))*sheen(view,n);
}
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
  return mix(c,mix(tone*tone,tone,.5)*(.32+.7*lamp)*(.68+.32*sin(abs(e.x)*82.+2.*sin(e.y*5.))),.95*smoothstep(hem-soft,hem+soft,abs(e.x))*aside(e.x));
}
`;

// A room as the writing shows it, from across the lake: lamplight in the
// middle, curtains drawn a different way in every window, furniture below.
// s: a pixel, as shares of the window.
const evening = `
vec3 evening(vec2 e,float a,float b,vec3 hot,vec3 low,vec2 s){
  vec2 d=(e-vec2((a-.5)*.42,.02+.3*(b-.5)))*vec2(1.15,.95);
  float halo=exp(-dot(d,d)*6.5);
  float gap=.27+.16*b, cloth=smoothstep(gap-.05-.5*s.x,gap+.07+.5*s.x,abs(e.x+.16*(a-.5)));
  float under=smoothstep(.3-.5*s.y,.4+.5*s.y,e.y+.1*a)*step(.35,b);
  return mix(low,hot,halo*(1.-.62*cloth))*(.86+.34*halo)*(1.-.26*cloth)*(1.-.3*under);
}
`;

export const solidFS = head + `
uniform float focus, bustle, hush; // hush: above this height people are at home all evening
` + rooms + bounce + keepsakes + suite + evening + `
void main(){
  if(n.z<.5){show(stone(vec2(pos.z,pos.y))*lightOn(n)*.5,1.);return;}
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5, w=max(vec2(.008),.5*fwidth(p));
  vec2 count=vec2(pane.z,shape.w), cell=(p-cells.xy-.5*pane.xy)/cells.zw, id=clamp(floor(cell+.5),vec2(0.),count-1.);
  vec2 q=(cell-id)*cells.zw, h=.5*pane.xy, e=within(q,h,w)/pane.xy, fine=2.*w/pane.xy;
  vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
  float a=hash(id+pane.w*.37), b=hash(id.yx+pane.w*.71+9.);
  float px=pane.x/(2.*w.x), detail=smoothstep(9.,26.,px);
  float close=smoothstep(.03,.075,pane.x*lens.x/max(1.,eye.z-pos.z));
  int i=int(pane.w+id.y*pane.z+id.x);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float power=round(255.*data.a);
  vec3 ink=data.rgb*data.rgb, light=lightOn(n), rock=vec3(0.), c=rock;

  // The wall: dressed blocks, two to a window and four to a storey.
  float up=count.y-1.-id.y, aa=max(w.x,w.y);
  vec2 block=vec2(.5*cells.z,.25*cells.w), t=p-cells.xy-.5*pane.xy;
  float course=floor(t.y/block.y);
  t.x+=.5*block.x*mod(course,2.);
  float cut=seam(t,block,.07);
  // The opening: a round head on the top floor, straight heads below.
  float crown=id.y<.5?1.:0., head2=-q.y-h.y+h.x*crown;
  float sd=max(head2>0.&&crown>.5?length(vec2(q.x,head2))-h.x:max(abs(q.x)-h.x,-q.y-h.y),q.y-h.y);
  vec2 lamp=h+(power>=128.?.44:0.)*w; // written windows spread a hair
  float open=crown>.5?clamp(.5-.5*sd/aa,0.,1.):band(q.x,-lamp.x,lamp.x,w.x)*band(q.y,-lamp.y,lamp.y,w.y);
  float wide=band(q.x,-h.x-1.05,h.x+1.05,w.x);
  // What a pixel does not show is not worked out: wall, glass, a room.
  if(open<1.){
  rock=stone(pos.xy);
  c=rock*light*(1.+.2*hash(vec2(floor(t.x/block.x),course)))*(1.-.42*cut);
  // Every fifth pier is a pilaster, every fourth floor stands on a moulded belt.
  float mid=.5*count.x, turn=mod(count.x,2.)>.5?2.5:0., gapX=(id.x+step(0.,q.x)-mid), x=q.x-sign(q.x)*.5*cells.z;
  if(mod(abs(gapX)+turn+.1,5.)<.3){
    c*=1.+.62*band(x,-1.15,1.15,w.x)-.6*band(x,-1.75,-1.15,w.x)+.4*band(x,.5,1.15,w.x);
  }
  float edge=abs(q.y)-.5*cells.w, over=q.y>0.?up:up+1., s=q.y>0.?-edge:edge; // s: above the floor line
  bool belt=mod(over,4.)<.5&&over>.5||over>count.y-1.5&&over<count.y-.5;
  if(belt) c*=1.+.95*band(s,-.85,.75,w.y)-.55*band(s,-2.1,-.85,w.y);

  // Architrave, a hood on small brackets, and a sill that throws a shadow.
  float trim=band(sd,0.,.72,aa);
  c*=1.+.42*trim-.34*band(sd,.72,1.05,aa);
  if(crown<.5) c*=1.+wide*(.6*band(q.y,-h.y-1.35,-h.y-.7,w.y)-.4*band(q.y,-h.y-.7,-h.y-.3,w.y));
  c*=1.+wide*(.75*band(q.y,h.y+.1,h.y+.95,w.y)-.5*band(q.y,h.y+.95,h.y+1.75,w.y));
  }

  // A dark room behind the glass, deep in its reveal.
  vec3 glass=vec3(0.); vec2 inside=vec2(h.x-q.x,q.y+h.y);
  float what=close>0.?found(i):-1., bars=0.; hand=a>.5?1.:-1.;
  if(open>0.){
  glass=vec3(.0024,.0054,.0135)*(.6+.9*a);
  // Pale curtains behind some of them, a blind let down in others.
  glass+=vec3(.012,.0155,.025)*step(.6,b)*smoothstep(.08,.2,(a>.5?e.x:-e.x)+.2*a);
  glass+=vec3(.017,.022,.034)*step(b,.26)*fade(-.02,.06,e.y+.42-.8*fract(a*7.3)*fract(b*31.));
  float shade=1.-.62*max(fade(.25,.95,inside.x),fade(.3,1.3,inside.y));
  glass*=shade;
  // The night on the glass itself: no shadow falls on that.
  glass+=mirror(e,fract(a*3.7+b*5.3+.37*step(0.,q.x)))*(.75+.25*shade);
  // Painted sashes: a frame, one post and one bar; without them where there
  // is something to be read.
  bars=max(min(1.,band(sd,-.42,0.,aa)/max(.01,open)),(what<0.?1.:1.-close)*max(band(q.x,-.2,.2,w.x),band(q.y+.2*pane.y,-.2,.2,w.y)));
  glass=mix(glass,vec3(.4,.41,.4)*light*(.35+.65*shade),bars*.72);
  }

  float lit=0.;
  vec3 room=vec3(0.), spill=vec3(0.);
  if(power>=128.){
    float level=(power-128.)/127.;
    // Lamplight, whatever the ink: whites burn to candle yellow, and no two
    // lamps are the same.
    float warm=max(smoothstep(.35,.7,min(ink.r,min(ink.g,ink.b))/max(.01,max(ink.r,max(ink.g,ink.b)))),smoothstep(.12,.5,ink.r-ink.b));
    vec3 hot=ink*mix(vec3(2.3,2.1,2.1),mix(vec3(7.2,3.1,1.),vec3(6.6,3.3,1.35),a),warm);
    vec3 low=ink*mix(vec3(.8,.78,.85),vec3(2.7,.86,.17),warm);
    room=mix(evening(e,a,b,hot,low,fine),home(e,ray,a,b,mix(burn(ink),ink,.3),fine)*2.,.7*detail)*(.74+.42*fract(a*5.7+b*3.1));
    lit=level; room*=mix(1.,level,step(.5,level));
    spill=mix(low,hot,.3);
  }else{
    float level=power/${roomScale.toFixed(1)}, own=1.-step(.5,abs(float(i)-focus));
    // Rooms go dark while the writing is up, first of all beside it.
    float stay=max(close,bustle*smoothstep(.4,1.,bustle+.35*b))*.85;
    if(power>0.&&stay>0.&&(stay<.8||close<1.)){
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
    lit=min(1.,level*stay*1.4);
    // High above the writing some never leave.
    float late=step(hush,pos.y+q.y)*step(.91,fract(a*13.7+b*5.3))*(1.-close);
    if(late>lit){lit=late;tone=vec3(.62,.27,.075);}
    if(lit>0.&&open>0.) room=mix(evening(e,a,b,tone*vec3(1.9,1.75,1.5),tone*vec3(.8,.52,.36),fine),home(e,ray,a,b,mix(burn(ink),amber,.8),fine),max(detail,close))*(.55+.7*b);
    if(close>0.&&open>0.){
      float tall=.5*pane.y/pane.x;
      room=mix(room,(what<0.?settle(suite(e,ray,a,b,own,tone,px),e,ray,tall,tall-.05,tone,1./px):keepsake(vec2(e.x+ray.x*.12,(e.y+ray.y*.12)*2.*tall),tall,what,tone,1./px))*level,close);
    }
    spill=tone*.55*(.55+.7*b);
  }
  room=cover(.2*room,room,1.-bars)*(1.-.3*fade(.2,1.1,inside.y));
  // Its light on the reveal, the sill and the wall around.
  if(open<1.){
  c+=rock*spill*lit*(.3*exp(-1.5*max(0.,sd))+.34*wide*band(q.y,h.y+.1,h.y+.95,w.y));
  if(close<1.) c+=rock*bounce(cell,count,pane.w,vec2(0.))*vec3(.2,.085,.024)*(1.-close);
  }
  c=cover(c,mix(glass,room,lit),open);
  // Iron balconies on the floors that stand on a belt.
  if(mod(up,4.)<.5&&up>.5){
    float foot=h.y+.1-q.y, rail=max(band(foot,2.35,2.75,w.y),band(foot,0.,.3,w.y));
    rail=max(rail,band(foot,0.,2.6,w.y)*mix(band(abs(fract(q.x/.9)-.5)*.9,0.,.13,w.x),.28,smoothstep(.2,.45,w.x)));
    c=mix(c,vec3(.0026,.0036,.006)+light*.03,.9*rail*wide);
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
