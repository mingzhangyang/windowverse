// 霓虹天轨 across the square: the program of the four message towers, and what
// it shares with the blocks, the street and the people (./cityShaders.ts).
import { bounce, fade, glass, joints, panes, rooms } from "../homeShaders";
import { harborVertex } from "../harborShaders";
import { keepsakes } from "../keepsakes/shaders";
import { roomScale } from "../lights";
import { common, solidVS as vertex } from "../shaders";
import { carVertex } from "../streetShaders";
import { BLOCK, CAR, CONCRETE, DOUBLE, LANTERN, STREAK, TREE, UMBRELLA, WALKER } from "./parts";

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

export const head = common + fade + joints + panes + market + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye, sweep;
uniform vec4 lens;
uniform sampler2D lamps;
${glass}// How much of the avenue's light a wall turned to m gets here.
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
float box2(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
// Satin bronze sheet: broad upright sheen, wet in streaks.
vec3 bronze(vec2 p,float seed){
  return mix(vec3(.49,.27,.285),vec3(.37,.27,.32),seed)*(.62+.42*noise(vec2(p.x*.55,p.y*.013))+.22*noise(vec2(p.x*2.3,p.y*.05)));
}
// What the windows see over the square: low cloud, blue where it is thin and
// violet where the city lights it, dark blocks with their shops, wet stone.
vec3 across(vec3 d){
  vec2 at=d.xy/max(.3,abs(d.z));
  vec3 violet=vec3(.07,.12,.4)+rose*.12*(.35+.65*smoothstep(-.35,.3,at.x));
  return prospect(at,vec3(.014,.03,.115),violet,vec3(.02,.024,.085),.05,mix(shop,rose,step(.62,noise(vec2(at.x*23.,8.))))*1.6);
}
// A window with nobody at home: blue glass, not a hole. Every leaf hangs a
// little out of true and shows another piece of the sky; sheers behind some.
// e: −½…½ across the pane, y down. turn: how much of the avenue it reflects.
vec3 glazing(vec2 e,float a,float b,float turn){
  float hand=a>.5?1.:-1., leaf=step(0.,e.x+.06*hand), k=fract(a*7.3+leaf*.41+b*3.1);
  vec3 view=normalize(pos-eye), c=vec3(.003,.0065,.024), image=across(mirrored(view,n,e,k))*sheen(view,n);
  float cloth=step(.4,b)*smoothstep(.02,.09,hand*e.x+.3*fract(a*11.)-.04);
  c=mix(c,vec3(.021,.027,.06)*(.86+.24*sin(e.x*44.+a*20.))*(1.15-.6*(e.y+.5)),.66*cloth);
  // Far inside, a lamp somebody forgot.
  if(kind!=1) c+=vec3(.075,.03,.007)*step(.9,fract(a*17.1+b*9.7))*exp(-dot(e-vec2(.2*hand,.12),e-vec2(.2*hand,.12))*26.);
  return c+image*(1.-.35*cloth)+rose*turn*(.35+.9*k)*mix(1.,.55,cloth);
}
// The railing before a tall window: a sheet of glass and its handrail.
vec4 railing(float y,float top,float w){
  float sheet=smoothstep(top-w,top+w,y), rail=band(y,top-.034,top,w);
  return vec4(mix(vec3(.017,.03,.075)*(1.3-.6*y),vec3(.18,.16,.24),rail),max(.52*sheet,rail));
}
// The lamps hidden under every floor's edge. s: height above the edge.
// The lamp itself is thinner than a pixel. Spread over one it is mixed in as
// the eye sees it, so it weighs the same on one row as shared between two.
void eaves(inout vec3 c,float s,float w,float k){
  float h=max(.19,w);
  c+=shop*k*.2*exp(-.36*max(0.,-s))*clamp(.5-.5*s/w,0.,1.);
  c=mix(sqrt(c),sqrt(c+shop*k*1.9*.19/h),band(s+.17,-h,h,w)); c*=c;
}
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
// furniture dark along the foot. s: a pixel, as shares of the window.
const flat2 = `
vec3 lodging(vec2 e,float a,float b,vec3 hot,vec3 low,vec2 s){
  s*=.5;
  vec2 d=(e-vec2((a-.5)*.62,-.3+.2*b))*vec2(b>.55?.7:1.35,1.25);
  float halo=exp(-dot(d,d)*6.4);
  float gap=.2+.22*b, cloth=smoothstep(gap-.05-s.x,gap+.07+s.x,abs(e.x+.34*(a-.5)));
  float under=smoothstep(.24-s.y,.34+s.y,e.y+.16*(a-.5))*step(.3,fract(b*7.3))*smoothstep(-.32-s.x,-.2+s.x,e.x*(a>.5?1.:-1.));
  // Curtains let the light through in their own colour.
  vec3 dyed=mix(vec3(1.),mix(vec3(1.12,.86,.72),vec3(.74,1.,.86),step(.5,fract(a*9.1+b))),.75*cloth);
  return mix(low,hot,halo*(1.-.62*cloth)+.1*(1.-cloth))*dyed*(.84+.36*halo)*(1.-.5*under)*(1.1-.5*smoothstep(-.15,.5,e.y));
}
`;

// The opening window and its neighbours, near enough to look in: a rented room
// with one lamp over a small table. In the window the camera starts from,
// somebody sits there with the letter. The scene stands in the wider leaf.
const suite = `
float limb(vec2 p,vec2 a,vec2 b,float r){vec2 d=b-a,q=p-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
vec3 suite(vec2 e,vec2 ray,float a,float b,float own,vec3 tone,float px){
  // u: in window heights, the floor at .5; v: the back wall, which moves with the eye.
  float hand=a>.5?1.:-1., soft=.7/px;
  vec2 u=vec2(e.x*hand*pane.x/pane.y,e.y), v=u+vec2(ray.x*hand,ray.y)*.2;
  // Three kinds of home: a table under a hanging lamp, a sofa and a standing
  // lamp, a desk of plants with the lamp near the ceiling.
  float way=own>.5?0.:floor(3.*fract(a*5.3+b*3.7));
  vec2 lamp=way<.5?vec2(own>.5?.2:.1+.12*b,-.2+.06*b):way<1.5?vec2(.235,-.08):vec2(.09,-.4), d=u-lamp;
  float glow=exp(-dot(d,d)*8.5);
  vec3 c=mix(tone*.26,tone*1.4,glow)*vec3(1.1,.9,.74)*(.95+.05*noise(vec2(v.x*90.,3.)));
  // Skirting, floor, and the pool of light on it.
  c*=1.-.45*smoothstep(.375-soft,.375+soft,v.y);
  c+=tone*.4*exp(-sq((u.x-lamp.x)*5.)-sq((u.y-.47)*16.));
  // Shelves full of books behind the narrow leaf, a picture in other homes.
  vec2 s=v-vec2(-.19,.02);
  float shelf=box2(s,vec2(.1,.35));
  if(own>.5||b>.45){
    float row=floor((s.y+.35)/.14), y=fract((s.y+.35)/.14), book=floor(s.x*74.+row*3.), k=hash(vec2(book,row+a*9.));
    vec3 back=mix(vec3(1.,.45,.3),vec3(.5,.75,1.),k)*(.4+.6*fract(k*7.));
    vec3 inside=mix(tone*.12,tone*back*.75,step(.3+.4*fract(k*3.7),y)*step(.14,fract(k*11.)))*step(.09,y)*step(y,.96)+tone*.2*(1.-step(.09,y));
    c=mix(c,inside*(.5+1.4*glow+.35*smoothstep(.35,-.35,s.y)),fade(-soft,soft,shelf));
  }else{
    float frame=box2(v-vec2(-.17,-.1),vec2(.085,.11));
    c=mix(c,tone*mix(vec3(.3,.42,.6),vec3(1.1,.7,.4),smoothstep(-.17,-.04,v.y+.03*sin(v.x*40.)))*(.5+glow),fade(-soft,soft,frame));
    c=mix(c,tone*.1,fade(.004,.004+soft,abs(frame)));
  }
  vec3 dark=vec3(.03,.015,.012)*(.6+tone);
  // The lamp: a cord, an enamel shade, a bright bulb under it.
  float cord=max(abs(d.x)-.0035,way>.5&&way<1.5?-d.y:d.y), shade=max(abs(d.x)-.014-.62*clamp(d.y+.035,0.,.07),abs(d.y)-.035);
  c=mix(c,dark*2.,fade(-soft,soft,min(cord,shade)));
  c+=vec3(1.7,1.25,.7)*(exp(-dot(d-vec2(0.,.045),d-vec2(0.,.045))*900.)+.2*exp(-dot(d-vec2(0.,.05),d-vec2(0.,.05))*90.));
  // The table with a mug on it, and a chair.
  vec2 t=u-vec2(lamp.x+.03,.22);
  float sd=min(box2(t,vec2(.1,.009)),min(limb(t,vec2(0.),vec2(0.,.27),.008),box2(t-vec2(0.,.275),vec2(.05,.006))));
  sd=min(sd,box2(t-vec2(.05,-.026),vec2(.014,.018)));
  vec2 m=u-vec2(own>.5?.045:.02,0.);
  float chair=min(limb(m,vec2(-.055,.08),vec2(-.035,.32),.009),min(limb(m,vec2(-.035,.32),vec2(.055,.32),.01),min(limb(m,vec2(-.035,.32),vec2(-.05,.5),.007),limb(m,vec2(.05,.32),vec2(.06,.5),.007))));
  sd=min(sd,chair);
  if(way>.5){
    vec2 f=u-vec2(.1,.5);
    if(way<1.5) sd=min(box2(f-vec2(-.01,-.085),vec2(.115,.035))-.018,min(box2(f-vec2(-.01,-.16),vec2(.095,.05))-.02,box2(f-vec2(-.13,-.11),vec2(.008,.05))-.015));
    else{
      sd=min(box2(f-vec2(0.,-.2),vec2(.17,.008)),min(box2(f-vec2(-.15,-.1),vec2(.006,.1)),box2(f-vec2(.15,-.1),vec2(.006,.1))));
      for(int i=0;i<3;i++){
        float x=-.11+.1*float(i), h=.05+.12*fract(b*7.+float(i)*.41);
        vec2 l=f-vec2(x,-.24-h*.5);
        sd=min(sd,min(box2(f-vec2(x,-.222),vec2(.02,.018)),length(l*vec2(1.5,.12/h+.2))-.03-.016*sin(atan(l.y,l.x)*7.+a*9.)));
      }
    }
  }
  vec3 body=dark+tone*.55*exp(-abs(sd)*70.)*glow;
  c=mix(c,body,fade(-soft,soft,sd));
  if(own>.5){
    // The reader, in profile: hair in a knot, a wide sweater, both hands on the sheet.
    float breath=.0025*sin(traffic*1.4);
    m.y-=breath*step(m.y,.2);
    float face=min(length((m-vec2(.028,-.03))*vec2(1.1,1.))-.04,limb(m,vec2(.055,-.022),vec2(.064,-.012),.008)), hair=min(length((m-vec2(.014,-.046))*vec2(1.,1.12))-.043,length(m-vec2(-.036,-.062))-.021);
    float torso=min(limb(m,vec2(.008,.085),vec2(-.002,.25),.055),limb(m,vec2(.018,.01),vec2(.012,.05),.018));
    float arm=min(limb(m,vec2(.012,.09),vec2(.058,.185),.021),limb(m,vec2(.058,.185),vec2(.122,.112),.015));
    float legs=min(limb(m,vec2(.01,.295),vec2(.12,.29),.03),limb(m,vec2(.12,.29),vec2(.105,.49),.021));
    vec3 lit=tone*(.35+1.5*glow);
    float edge=.35+1.1*smoothstep(-.03,.06,m.x);
    c=mix(c,vec3(.2,.16,.24)*lit,fade(-soft,soft,legs));
    c=mix(c,vec3(.62,.2,.17)*lit*edge,fade(-soft,soft,torso));
    c=mix(c,vec3(.86,.44,.27)*lit*edge*.85,fade(-soft,soft,face));
    c=mix(c,vec3(.1,.055,.045)*lit*(1.+edge),fade(-soft,soft,hair)*(1.-smoothstep(.026,.034,m.x+.35*(m.y+.05))));
    c=mix(c,vec3(.74,.25,.2)*lit*edge*(1.-.35*fade(0.,.012,abs(arm+.004))),fade(-soft,soft,arm));
    vec2 q=mat2(.94,.34,-.34,.94)*(m-vec2(.14,.075));
    c=mix(c,vec3(1.75,1.5,1.1)*(1.-.3*step(.55,fract(q.y*62.))*step(abs(q.x),.022)*step(abs(q.y),.042)),fade(-soft,soft,box2(q,vec2(.03,.052))));
  }
  // Sheers at the far side; in some homes drawn almost shut.
  float drawn=own>.5?.02:.2*fract(b*9.1)*step(.35,fract(a*13.)), cloth=smoothstep(.27-drawn*1.3,.3-drawn*1.3,u.x+.012*sin(u.y*9.))*aside(e.x);
  return mix(c,mix(tone*.5,tone*1.25,exp(-2.4*dot(d,d)))*(.72+.28*sin(u.x*170.+2.*sin(u.y*5.))),.86*cloth);
}
// Rain on the pane: beads that hold the room upside down, and here and there
// one that runs. q in units of the city, y down.
vec3 beads(vec2 q,vec3 behind,float seed,float w){
  vec3 c=behind;
  for(int i=0;i<2;i++){
    float size=i<1?.34:.72, k=float(i)*7.+seed*13.;
    vec2 g=q/size, id=floor(g), r=vec2(hash(id+k),hash(id.yx+k+4.));
    vec2 o=(fract(g)-.5-.55*(r-.5))*size;
    float far=.03+.075*r.x*r.y*(1.+.8*float(i)), m=fade(far-.6*w,far+.6*w,length(o*vec2(1.,.86)))*step(i<1?.35:.62,r.y)*min(1.,far/w);
    c=mix(c,behind*(.42+1.25*smoothstep(-far,far,o.y))+vec3(.022,.028,.06)*step(o.y,-.3*far),.8*m);
  }
  float lane=floor(q.x/.9), h=hash(vec2(lane,seed*31.)), x=(fract(q.x/.9)-.5)*.9+.09*sin(q.y*2.3+h*20.)+.05*sin(q.y*6.1);
  float head=fract(h*7.+traffic*.035*(.5+h))*2.2*pane.y-.8*pane.y, tail=q.y-head;
  float run=step(.45,h)*fade(.035,.035+w,abs(x))*smoothstep(-3.6,0.,tail)*step(tail,0.);
  return c*(1.+.35*run*sign(x+.01))+vec3(.012,.016,.035)*run;
}
`;

export const solidFS = head + `
uniform float focus, bustle, hush, traffic; // hush: above this height people are at home all evening
` + rooms + bounce + flat2 + keepsakes + suite + `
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
    c=mix(c,bronze(pos.zy,.1)*lit2*1.2,band(edge,-.1,1.1,w)); eaves(c,edge,w,.9);
    show(c,1.);return;
  }
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5, w=max(vec2(.008),.5*fwidth(p));
  vec2 count=vec2(pane.z,shape.w), cell=(p-cells.xy-.5*pane.xy)/cells.zw, id=clamp(floor(cell+.5),vec2(0.),count-1.);
  vec2 q=(cell-id)*cells.zw, h=.5*pane.xy, e=within(q,h,w)/pane.xy, fine=2.*w/pane.xy;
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
  float sd=max(abs(q.x)-h.x,abs(q.y)-h.y), wide=band(q.x,-h.x-.5,h.x+.5,w.x);
  vec2 lamp=h+(power>=128.?.36:0.)*w; // written windows spread a hair
  float open=band(q.x,-lamp.x,lamp.x,w.x)*band(q.y,-lamp.y,lamp.y,w.y);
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

  // What a pixel does not show is not worked out: its glass, a room behind.
  vec2 inside=vec2(h.x-q.x,q.y+h.y);
  float what=close>0.?found(i):-1., bars=0.; hand=a>.5?1.:-1.; // one wide pane where there is something to be read
  vec3 glass=vec3(0.); vec4 guard=glass.xyzz;
  if(open>0.){
  // The reveal keeps its shadow on the glass; dark frames, two tall leaves.
  float shade=1.-.55*max(fade(.1,.6,inside.x),fade(.2,1.1,inside.y));
  glass=glazing(e,a,b,0.)*1.3*mix(1.,shade,.5);
  bars=max(min(1.,band(sd,-.3,0.,aa)/max(.01,open)),(what<0.?1.:1.-close)*band(q.x+.06*pane.x*(a>.5?1.:-1.),-.13,.13,w.x));
  glass=mix(glass,rock*light*.42+graze*rock*.8*step(q.x,-h.x+.32),bars*.85);
  guard=railing(e.y,.27,w.y/pane.y);
  glass=mix(glass,guard.rgb,guard.a);
  }

  float lit=0.;
  vec3 room=vec3(0.), spill=vec3(0.);
  if(power>=128.){
    float level=(power-128.)/127.;
    // The ink colours the room, its lamp stays nearly white: daylight tubes in
    // most flats, a warmer bulb in every fourth.
    // Only the theme's own cyan is paled like this: an ink somebody chose keeps
    // its colour.
    float top=max(ink.r,max(ink.g,ink.b)), chosen=smoothstep(.12,.4,distance(ink/max(.001,top),vec3(.24,.953,1.))), pale=mix(.6+.2*b,.12+.08*b,chosen);
    vec3 tube=mix(vec3(.93,1.,1.04),vec3(1.16,1.,.8),step(.76,fract(a*5.1+b*2.3))*.85+.2*(a-.5));
    vec3 hot=mix(ink,vec3(top),pale)*tube*3.7, low=mix(ink,vec3(top),.3*(1.-.8*chosen))*tube*(.74+.5*chosen);
    room=mix(lodging(e,a,b,hot,low,fine),home(e,ray,a,b,mix(ink,vec3(top),.5*(1.-.8*chosen)),fine)*2.,.7*detail)*(.66+.62*fract(a*5.7+b*3.1));
    lit=level; room*=dimmed(level);
    spill=mix(low,hot,.22);
  }else{
    float level=power/${roomScale.toFixed(1)}, own=1.-step(.5,abs(float(i)-focus));
    // Rooms go dark while the writing is up, first of all beside it.
    float stay=max(close,bustle*smoothstep(.4,1.,bustle+.35*b))*.85;
    if(power>0.&&stay>0.&&(stay<.8||close<1.)){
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
    if(lit>0.&&open>0.) room=mix(lodging(e,a,b,tone*vec3(1.9,1.75,1.5),tone*vec3(.7,.5,.4),fine),home(e,ray,a,b,mix(burn(ink),vec3(1.,.44,.12),.8),fine),max(detail,close))*(.55+.7*b);
    if(close>0.) room=mix(room,suite(e,ray,a,b,own,mix(tone,vec3(1.,.5,.17),.6),2.*px*pane.y/pane.x)*(.75+.35*max(own,b)),close);
    float tall=.5*pane.y/pane.x;
    if(guest>=0.) room=mix(room,settle(room,e,ray,tall,.54*tall,mix(tone,vec3(1.,.5,.17),.6),.5/px),close);
    if(what>=0.) room=mix(room,keepsake(vec2(e.x+ray.x*.12,(e.y+ray.y*.12)*2.*tall),tall,what,mix(tone,vec3(1.,.5,.17),.6),.5/px),close);
    spill=tone*.5*(.55+.7*b);
  }
  room=cover(.22*room,room,1.-bars)*(1.-.3*fade(.2,1.1,inside.y))*(1.-.62*guard.a);
  glass=mix(glass,room,lit);
  if(close>0.) glass=mix(glass,beads(q,glass,a,w.y),close*(1.-bars));
  // Its light on the reveal, on the slab above and below, on the posts beside it.
  float out2=max(0.,sd);
  c+=rock*spill*lit*(.3*exp(-2.4*out2)+.045*exp(-.45*out2)+wide*.1*band(s,-.5,.62,w.y));
  if(close<1.&&open<1.) c+=rock*bounce(cell,count,pane.w,vec2(0.))*vec3(.05,.055,.075)*(1.-close);
  c=cover(c,glass,open);
  show(c,.96);
}
`;

export const solidVS = edit(edit(edit(edit(vertex, "uniform float trainX", "uniform vec2 stage;\nuniform float trainX"), "pos=center.xyz+local;", `pos=center.xyz+local;
  // The lanterns and the trees by them (./square.ts) stand closer in a narrow frame.
  if((kind==${LANTERN}||kind==${STREAK}||kind==${TREE}||kind==${UMBRELLA}) && windowInfo.w>0.) pos.x+=(center.x-stage.x)*(stage.y-1.);`), harborVertex, `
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
  // What lies on the stone runs from the foot of a thing towards the eye.
  if(kind==${DOUBLE}||kind==${STREAK}){
    float lead=(eye.x-pos.x+local.x)*(pos.z-grid.x)/max(1.,eye.z-grid.x);
    pos.x+=lead; local.x+=lead;
  }
`);
