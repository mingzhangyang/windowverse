// 雪岸夜车 in brick, stone and snow: copies of ../shaders.ts in which the
// parts that only other cities use make room for the ones below.
//
// Kinds: 1 brick facade, 60 brick, 61 stone, 62 ashlar ground floor,
// 63 dormer; 13 and 14, slate and snow, with a value above zero. 64 house,
// 65 clock tower, 66 limb, 67 quay wall, 68 copper crown, 69 coach, 70 the
// near bank (./townShaders.ts).
import { harborMaterials, harborVertex } from "../harborShaders";
import { bounce, fade, glass, joints, panes, rooms } from "../homeShaders";
import { keepsakes } from "../keepsakes/shaders";
import { roomScale } from "../lights";
import { neonMaterials } from "../neonShaders";
import { noirMaterials } from "../noirShaders";
import { finish, sky, solidFS, solidVS } from "../shaders";
import { lampsAt, limbVertex, railway, town, townMaterials } from "./townShaders";

/** Replace the one place where `from` occurs. */
function edit(source: string, from: string, to: string): string {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`the shared shader changed: ${from.slice(0, 80)}`);
  return parts.join(to);
}

const masonry = `
uniform float focus; // address of the opening shot's window
uniform vec2 script; // the floors that carry writing: lowest and highest y
${fade}${joints}${panes}${rooms}${glass}${bounce}${keepsakes}
// Moon from the upper right, open sky, and the lamps on the quay below.
vec3 lightOn(vec3 n){
  float key=max(0.,dot(n,vec3(.7,.58,.18)));
  vec3 c=mix(cool,vec3(1.),.56)*(.2+.2*max(0.,n.y)+.95*key);
  float dx=lampOffset(pos.x), up=max(0.,pos.y);
  float facing=n.z>.5?1.:n.y<-.5?.8:.4;
  return c+accent*facing*(.2*exp(-up*.012)+.26*exp(-up*.05)+.42/(1.+.014*(dx*dx+sq(up-10.))));
}
// Flemish-red brick in lime mortar. Courses finer than a pixel keep their
// mean; what is left from afar is the weathering.
// px2: fwidth(st), taken outside any branch.
vec3 brick(vec2 st,vec2 px2){
  const float course=.84, stretcher=2.3;
  float row=floor(st.y/course), shift=.5*stretcher*mod(row,2.);
  vec2 f=vec2((st.x+shift)/stretcher,st.y/course), id=floor(f);
  f-=id;
  float k=hash(id), fine=1.-smoothstep(.3,1.,px2.y/course);
  float age=noise(st*.075)*.45+noise(st*.29+7.)*.3+noise(st*vec2(.8,.13)+3.)*.25;
  float burnt=mix(.5,k,fine);
  vec3 c=mix(vec3(.108,.066,.053),vec3(.222,.118,.086),.3*burnt+.8*age);
  c=mix(c,vec3(.075,.05,.046),fine*step(.86,fract(k*7.7)));
  c*=mix(1.,.7+.6*fract(k*31.7),fine);
  // Rough faces, lit along their upper edge.
  if(fine>0.) c*=1.+fine*(.3*smoothstep(.62,.9,f.y)-.24*fade(.08,.36,f.y)+.4*(noise(st*5.)-.5));
  vec2 mortar=(.5-abs(f-.5))*vec2(stretcher,course), aa=max(vec2(.012),.55*px2);
  mortar=(1.-smoothstep(.075-aa,.075+aa,mortar))*min(vec2(1.),.15/aa);
  return mix(c,vec3(.062,.05,.046),.72*max(mortar.x,mortar.y));
}
// Pale sandstone, soot in its corners.
vec3 stone(vec2 st){
  return vec3(.215,.188,.158)*(.72+.34*noise(st*.21)+.16*noise(st*1.9));
}
// Settled snow. cover: 1 whole, 0 bare.
vec3 snowOn(vec2 st,vec3 n){
  float drift=.86+.2*noise(st*.13)+.1*noise(st*.9);
  return vec3(.5,.55,.64)*drift*lightOn(n);
}
// Six panes in an iron frame, bars 2t wide; plain: one pane. e: −½…½ over the glass.
float muntins(vec2 e,vec2 size,float t,vec2 w,float plain){
  vec2 q=e*size;
  vec2 rim=.5*size-2.4*t;
  return max((1.-plain)*max(band(q.x,-t,t,w.x),band(abs(q.y),size.y/6.-t,size.y/6.+t,w.y)),
    1.-band(q.x,-rim.x,rim.x,w.x)*band(q.y,-rim.y,rim.y,w.y));
}
// Frost creeping in from two corners, resolved only near by.
float frost(vec2 e,vec2 st,float a){
  vec2 d=vec2(a>.5?.5-e.x:.5+e.x,.5-abs(e.y));
  float reach=d.x*1.1+d.y*1.5+.16*noise(st*9.)+.1*noise(st*23.);
  return fade(.2,.54,reach)*(.3+.7*noise(st*vec2(17.,27.)+3.*noise(st*6.)));
}
// What the windows see over the river: snow cloud that holds the light of the
// town, white hills with a few lamps, the ice-dark water.
vec3 across(vec3 d){
  return prospect(d.xy/max(.3,abs(d.z)),vec3(.028,.043,.092),vec3(.125,.158,.255),vec3(.082,.1,.15),.06,vec3(1.7,.8,.27));
}
// A dark window: a room with a pale curtain, the night on the panes.
vec3 darkGlass(vec2 e,float a,float b){
  vec3 view=normalize(pos-eye), c=vec3(.005,.0065,.011)*(1.3-.8*e.y)*(.7+.6*a);
  float hem=.16+.26*fract(b*5.3), cloth=smoothstep(hem,hem+.04,(a>.5?e.x:-e.x)+.12)*step(.3,b);
  c=mix(c,vec3(.034,.036,.043)*(1.+.35*sin(e.x*64.+a*20.)),cloth);
  float k=fract(a*3.7+b*5.3+.37*step(0.,e.x)+.23*floor((e.y+.5)*3.));
  return c+across(mirrored(view,n,e,k))*sheen(view,n)*(1.-.4*cloth);
}
float slab(vec2 p,vec2 half2,float r){
  vec2 d=abs(p)-half2+r;
  return length(max(d,0.))+min(max(d.x,d.y),0.)-r;
}
// A home from outside its window. The room slides behind the frame as the
// camera moves. own: 1 for the window the letter opens on, where somebody is
// sure to sit reading; the others are furnished in four ways. px: the pane's
// width in pixels.
vec3 parlour(vec2 e,vec2 ray,vec2 size,float px,float a,float b,float own,vec3 tone){
  float soft=1.5/px, way=own>.5?0.:floor(4.*fract(a*7.3+b*3.1)), side=own>.5||fract(a*11.)>.5?1.:-1.;
  vec2 u=vec2((e.x+ray.x*.5)*side,(e.y+ray.y*.25)*size.y/size.x);
  // 0 a desk lamp, 1 a pendant over the table, 2 an armchair and 3 a sofa by a standing lamp.
  bool pendant=way==1.;
  vec2 at=pendant?vec2(.02,-.08):way==0.?vec2(.17,.25):vec2(.24,way==2.?-.02:.08), d=u-at;
  float lamp=1./(1.+dot(d,d)*11.);
  vec3 c=mix(tone*tone*.42,tone*1.75,lamp);
  // Books up the wall, or a picture on it.
  if(pendant) c*=1.-.5*fade(-soft,soft,slab(u-vec2(-.2,-.38),vec2(.1,.13),0.));
  else {
    vec2 shelf=vec2((u.x+.5)/.052,(u.y+.72)/.2);
    float h=hash(floor(shelf)+a*9.), up=1.-fract(shelf.y);
    float book=step(up,.52+.34*h)*smoothstep(.04,.16,fract(shelf.x))*step(.09,up);
    vec3 spine=mix(vec3(.5,.24,.14),vec3(.95,.66,.42),fract(h*7.))*(.45+.45*h);
    vec3 books=mix(mix(vec3(.13),spine,book),vec3(.62),step(up,.07));
    c*=mix(vec3(1.),mix(vec3(.42,.34,.28),books,smoothstep(26.,60.,px)),fade(-soft,soft,slab(u-vec2(-.3,-.1),vec2(.27,.62),0.)));
  }
  // The lamp.
  vec3 hot=mix(tone,vec3(1.),.4)*3.1, dark=tone*tone*.09;
  if(pendant){
    c=mix(c,dark,fade(0.,soft,abs(d.x)-.007)*step(d.y,-.06));
    float dome=max(length(d*vec2(1.,1.5))-.13,d.y);
    c=mix(c,tone*.16,fade(-soft,soft,dome));
    c=mix(c,hot,fade(-soft,soft,length(d*vec2(1.,3.2)-vec2(0.,.03))-.1));
  } else {
    float h=clamp((d.y+.09)/.18,0.,1.);
    c=mix(c,dark,fade(0.,soft,abs(d.x)-.011)*step(.06,d.y));
    c=mix(c,hot*(.8+.35*h),fade(0.,soft,abs(d.x)-.06-.07*h)*step(abs(d.y),.09));
  }
  // Furniture and people stand against the light and catch it on one side.
  float sd=1.;
  if(way==0.){
    float person=min(length((u-vec2(-.13,.28))*vec2(1.12,1.))-.085,max(length((u-vec2(-.15,.7))*vec2(1.,.72))-.235,u.y-.7));
    sd=u.y>1.||max(own,step(.55,fract(a*13.7)))<.5?1.:person;
    sd=min(sd,.52-u.y);
  } else if(pendant){
    vec2 chair=vec2(abs(u.x)-.24,u.y);
    sd=min(slab(u-vec2(0.,.45),vec2(.3,.022),.01),slab(vec2(abs(u.x)-.22,u.y-.62),vec2(.014,.18),0.));
    sd=min(sd,max(slab(chair-vec2(0.,.42),vec2(.085,.19),.05),-slab(chair-vec2(0.,.37),vec2(.06,.09),.03)));
  } else if(way==2.) sd=min(slab(u-vec2(-.15,.42),vec2(.15,.24),.09),slab(u-vec2(-.15,.62),vec2(.235,.15),.07));
  else sd=min(slab(u-vec2(-.16,.47),vec2(.38,.14),.07),slab(u-vec2(-.16,.64),vec2(.4,.13),.05));
  vec3 seat=tone*(way>1.?mix(vec3(.34,.2,.12),vec3(.46,.38,.28),b)*(.2+1.1*lamp):vec3(.05,.035,.026));
  c=mix(c,seat+tone*exp(-abs(sd)*42.)*lamp*(way==0.?.75*smoothstep(-.21,-.03,u.x)*step(u.y,.5):.3),fade(-soft,soft,sd));
  c*=1.-.7*smoothstep(.74-soft,.74+soft,u.y);
  // Curtains: a pair, or one drawn aside from the books.
  float hem=.35-.05*cos(u.y*1.7)-(1.-own)*.1*fract(b*9.1);
  if(way>1.&&u.x<0.) hem=.6;
  float drape=smoothstep(hem-soft,hem+soft,abs(e.x));
  return mix(c,mix(tone*tone,tone,.5)*(.36+.6*lamp)*(.7+.3*sin(abs(e.x)*88.+2.*sin(e.y*5.))),drape*.95*aside(e.x));
}
// A sandstone course with a moulded lip; ey: height below its middle.
vec3 stoneCourse(vec3 c,float ey,float on,float w){
  float seam=joints(pos.x,11.,.07);
  if(on==0.||ey<-.5-w||ey>1.3+w) return c;
  vec3 s=stone(pos.xy)*(1.-.4*seam)*(1.+.35*band(ey,-.5,-.3,w)-.3*band(ey,.1,.55,w));
  return mix(c,s,on*band(ey,-.5,.55,w))*(1.-.42*on*band(ey,.55,1.3,w));
}
vec3 facade(vec2 p,vec2 span,vec2 ray){
  vec2 w=max(vec2(.008),.5*fwidth(p));
  vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw, id=floor(cell+.5), q=(cell-id)*cells.zw;
  vec2 count=vec2(pane.z,shape.w);
  bool valid=id.x>=0.&&id.y>=0.&&id.x<count.x&&id.y<count.y;
  float a=hash(id+pane.w*.37), b=hash(id.yx+pane.w*.71+9.);
  // Glass inside its splayed reveal: together one cell of the writing.
  vec2 size=pane.xy*vec2(.8,.84), g=q+vec2(0.,.045*cells.w), e=g/size;
  float px=size.x/max(.0001,2.*w.x), detail=smoothstep(4.,13.,px);

  // How brightly the eight windows around are written, and this one.
  float beside=0., text=0.;
  int index=0; vec4 data=vec4(0.);
  if(valid){
    index=int(pane.w+id.y*pane.z+id.x);
    data=texelFetch(lamps,ivec2(index&255,index>>8),0);
  }
  float power=round(data.a*255.);
  if(power>=128.) text=(power-128.)/127.;
  // Close to the wall nobody reads: the opening shot saves the look-ups.
  float close=smoothstep(.03,.062,size.x*lens.x/max(1.,eye.z-pos.z));
  vec3 near=vec3(0.);
  if(close<1.){
    vec3 around[9];
    for(int k=0;k<9;k++){
      vec3 t=around[k]=emission(id+vec2(k%3-1,k/3-1),count,pane.w);
      if(k!=4) beside=max(beside,max(t.r,max(t.g,t.b)));
    }
    vec2 base=floor(cell), f=cell-base;
    int at=int(base.x-id.x)+3*int(base.y-id.y)+4;
    near=mix(mix(around[at],around[at+1],f.x),mix(around[at+3],around[at+4],f.x),f.y)*(1.-close);
    beside*=1.-close;
  }

  // The wall: brick, a pier between every two windows, a stone course with
  // its line of snow at every floor.
  vec3 light=lightOn(vec3(0.,0.,1.));
  float reveal=0., glassy=0., shown=0.; vec3 own=vec3(0.);
  if(valid){
    reveal=band(q.x,-.5*pane.x,.5*pane.x,w.x)*band(q.y,-.5*pane.y,.5*pane.y,w.y);
    glassy=band(g.x,-.5*size.x,.5*size.x,w.x)*band(g.y,-.5*size.y,.5*size.y,w.y);
  }
  vec2 px2=fwidth(pos.xy);
  vec3 bricks=glassy<1.?brick(pos.xy,px2):vec3(0.), c=bricks;
  float ex=q.x-sign(q.x)*.5*cells.z, ey=q.y-sign(q.y)*.5*cells.w;
  float inGrid=id.y>=0.&&id.y<count.y?1.:0., gap=.5*(cells.z-pane.x);
  if(valid){
    float pier=band(ex,-gap*.8,gap*.8,w.x);
    c*=mix(.74,1.12,pier);
    c*=1.+.75*band(ex,gap*.45,gap*.8,w.x)-.5*band(ex,-gap*1.25,-gap*.8,w.x);
    // Soldier course over the opening.
    float arch=band(g.y,-.5*size.y-1.3,-.5*size.y,w.y)*band(abs(g.x),-9.,.5*size.x+.4,w.x);
    c*=1.+arch*(.12-.5*joints(g.x,.8,.07)*detail);
  }
  float course=inGrid*band(ey,-.5,.55,w.y);
  c=stoneCourse(c,ey,inGrid,w.y)*light;
  // Many thin white lines would grey the wall: from afar the snow recedes.
  float frosty=mix(.55,1.,smoothstep(4.,16.,px));
  if(inGrid>0.&&ey<-.46+w.y&&ey>-1.3-w.y){
    float lying=.4*noise(vec2(pos.x*.3,id.y*3.))+.38*noise(vec2(pos.x*1.7,id.y*7.))-.02;
    c=mix(c,snowOn(pos.xy,vec3(0.,1.,0.))*.55,frosty*band(ey,-.5-lying,-.46,w.y));
  }

  // The recess is in shade under the lintel.
  if(valid) c*=1.-.45*reveal*(1.-glassy)*fade(-.5,.1,e.y);
  // Written windows warm the brick around them. Elsewhere it steps back a
  // little, so that the strokes keep their edges.
  c*=1.-.42*max(beside,text);
  c+=near*vec3(.105,.056,.03)*(1.+.6*course);

  if(reveal>.001){
    vec3 ink=data.rgb*data.rgb;
    float what=close>0.?found(index):-1., bars=muntins(e,size,.12,w,what<0.?0.:close), rime=detail>0.?frost(e,pos.xy,a)*detail:0.; hand=fract(a*11.)>.5?-1.:1.;
    vec3 glass=glassy>0.?darkGlass(e,a,b):vec3(0.);
    glass*=1.-.25*fade(-.5,-.36,e.y);
    glass=mix(glass,vec3(.13,.15,.2),.7*rime);
    glass=mix(glass,vec3(.0075,.0072,.0078),bars);
    if(text>0.){
      vec3 warm=mix(burn(ink),ink,.34);
      vec3 lit=mix(ink*mix(vec3(1.),vec3(1.,.83,.56),.75)*1.5,home(within(g,.5*size,w)/size,ray,a,b,warm,2.*w/size)*1.5,.72*detail)*(.92+.3*fract(a*5.+b*3.));
      lit*=1.-.7*bars*detail;
      lit=mix(lit,vec3(1.,.8,.55)*.8,.35*rime);
      // From across the river the whole recess shines; near by it is
      // brick and stone in lamplight.
      vec3 jamb=mix(ink*vec3(1.,.8,.52)*1.05,c+ink*vec3(.4,.22,.1),smoothstep(9.,30.,px));
      lit=mix(jamb,lit,glassy);
      c=mix(c,glass,glassy);
      // A hair of wall stays between two of them.
      vec2 lamp=.5*pane.xy-w;
      c=cover(c,mix(c,lit*mix(1.,text,step(.625,text)),min(1.,text*1.6)),band(q.x,-lamp.x,lamp.x,w.x)*band(q.y,-lamp.y,lamp.y,w.y));
      shown=1.-smoothstep(9.,30.,px);
    } else if(power>0.){
      // Homes go dark while the writing is up. A few stay on, but none on the
      // floors of the writing, where it would pass for a dot or half a
      // stroke; while the city is busy every window counts.
      float home2=hash(vec2(floor((id.x+floor(4.*hash(vec2(id.y,pane.w))))*.5),id.y)+pane.w);
      float story=pos.y+q.y, off=step(script.x,story)*step(story,script.y);
      float stay=mix(smoothstep(.78,.82,home2)*(1.-off),1.,max(close,bustle))*(1.-.92*min(1.,2.*beside));
      float level=power/${roomScale.toFixed(1)}, far=level*stay*(.5+.7*a*a);
      vec3 tone=mix(ink,vec3(1.,.55,.21),.72);
      vec3 lit=far>0.&&glassy>0.?home(within(g,.5*size,w)/size,ray,a,b,mix(burn(ink),vec3(1.,.46,.12),.7),2.*w/size)*far:vec3(0.);
      if(close>0.){
        float tall=.5*size.y/size.x;
        lit=mix(lit,(what<0.?settle(parlour(e,ray,size,px,a,b,1.-step(.5,abs(float(index)-focus)),tone),e,ray,tall,tall-.13,tone,1./px)
          :keepsake(vec2(e.x+ray.x*.12,(e.y+ray.y*.12)*2.*tall),tall,what,tone,1./px))*level,close);
      }
      lit=mix(lit,(tone+.35)*level*.8,.5*rime);
      lit*=1.-.93*bars*max(detail,.35);
      own=tone*level*mix(.25*stay,1.,close);
      glass=mix(glass,lit,clamp(level*mix(stay,1.,close)*3.,0.,1.));
    }
    if(text==0.) c=cover(c,glass,glassy);
  }
  if(valid){
    // Sill and its snow, uneven along the edge. A written window outshines it.
    float foot=g.y-.5*size.y, heap=.42+.75*noise(vec2(pos.x*1.3,id.y*5.))*(1.-.6*smoothstep(.38,.5,abs(q.x)/pane.x));
    float wide=band(q.x,-.5*pane.x-.2,.5*pane.x+.2,w.x)*(1.-shown*text);
    // Lamplight from the room falls on the jambs, the brick and the snow.
    vec2 off=max(vec2(0.),abs(g)-.5*size);
    vec2 rim=abs(q)/cells.zw; // it ends before the next window's cell
    vec3 fall=mix(own,vec3(dot(own,vec3(.33))),.2)*exp(-.8*length(off))*(.6+.4*smoothstep(-.6,.6,e.y))*fade(.36,.5,rim.x)*fade(.38,.5,rim.y);
    c+=(1.-glassy)*fall*(bricks*1.6+.02);
    vec3 warm=near*vec3(.3,.17,.08)+fall*.2;
    if(foot>-1.2-w.y&&foot<1.1+w.y){
      c=mix(c,stone(pos.xy)*light*.95+warm*.4,wide*band(foot,.0,.62,w.y));
      c*=1.-.4*wide*band(foot,.62,1.1,w.y);
      c=mix(c,snowOn(pos.xy,normalize(vec3(.1,.8,.6)))*(.62+.3*smoothstep(-heap,-heap+.4,foot))*(1.-.5*beside)+warm,frosty*wide*band(foot,-heap,.1,w.y));
    }
  }
  return c;
}
// Ground floor: coursed ashlar, an arched door between tall windows.
vec3 ashlar(vec2 p,vec2 span){
  float u=span.y-p.y, x=p.x-.5*span.x, k=min(1.,span.y/45.);
  vec2 w=max(vec2(.01),.5*fwidth(p));
  float row=floor(u/4.7), shift=4.6*mod(row,2.);
  vec3 wall=stone(pos.xy)*(.82+.3*hash(vec2(floor((x+shift)/9.2),row+shape.w*7.)));
  wall*=1.-.6*max(joints(u,4.7,.13),joints(x+shift,9.2,.13));
  vec3 light=lightOn(vec3(0.,0.,1.));
  if(span.y<30.) return wall*light;
  float s=abs(x), v=u/k;
  vec3 c=wall*light;
  // Lamps beside the door.
  vec2 bulb=vec2(s-13.,v-19.8);
  c+=wall*accent*3.4/(1.+.11*dot(bulb,bulb));
  // Door: round head, fanlight, two leaves with small panes.
  float round2=length(vec2(x,max(0.,v-19.)))-6.2;
  if(v<34. && s<11.){
    float wedge=v>19.?joints(atan(v-19.,x),.314,.018):joints(v,4.7,.13);
    c=mix(c,(stone(pos.xy)*light*1.25+accent*.04)*(1.-.5*wedge),1.-smoothstep(-w.x,w.x,round2-2.6));
    vec3 leaf=vec3(.05,.027,.017)*(light+.2)*(1.-.5*joints(s,3.,.12))*(1.-.4*joints(v,6.2,.14));
    vec2 light2=vec2(abs(s-3.)-1.5,abs(v-11.5)-3.6);
    float glow=(1.-smoothstep(-w.x,w.x,max(light2.x,light2.y)))+step(19.6,v)*(1.-.8*joints(atan(v-19.,x),.52,.05));
    leaf+=warmRoom*vec3(1.,.8,.6)*.62*glow*(.6+.4*hash(vec2(shape.w,2.)));
    c=mix(c,leaf,1.-smoothstep(-w.x,w.x,round2));
  }
  // Four tall windows, a home lit here and there.
  float bay=s<41.?29.:53., id=step(41.,s)*2.+step(0.,x)+shape.w*4.;
  vec2 g=vec2(s-bay,20.5-v), size=vec2(11.6,22.);
  if(bay+8.<.5*span.x){
    vec2 e=g/size;
    float a=hash(vec2(id,3.)), b=hash(vec2(id,8.));
    float frame=band(g.x,-7.2,7.2,w.x)*band(g.y,-13.,12.4,w.y), open=band(g.x,-5.8,5.8,w.x)*band(g.y,-11.,11.,w.y);
    c=mix(c,stone(pos.xy)*light*1.2*(1.-.4*joints(g.x,2.9,.12)*step(g.y,-11.)),frame);
    c=mix(c,snowOn(pos.xy,vec3(0.,1.,0.))*.6,band(g.x,-7.4,7.4,w.x)*band(g.y,10.8,11.9,w.y));
    vec3 glass=darkGlass(e,a,b);
    if(a>.62) glass=home(e,vec2(0.),a,b,warmRoom)*.34;
    glass=mix(glass,vec3(.012),muntins(e,size,.3,w,0.));
    c=mix(c,glass,open);
  }
  // Shade under the belt, splashed and salted at the foot.
  c*=1.-.45*fade(0.,2.6,p.y);
  return c*(.7+.3*smoothstep(0.,5.,u));
}
`;

/** In place of the materials that only other cities use. */
const facades = `if(kind==1){
    vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
    if(n.z>.5) c=facade(p,span,ray);
    else {
      c=brick(vec2(pos.z+pos.x,pos.y),fwidth(vec2(pos.z+pos.x,pos.y)))*lightOn(n);
      vec2 bay=vec2(p.x/9.,p.y/14.), g=(fract(bay)-.5)*vec2(9.,14.), size=vec2(4.8,9.4), w=max(vec2(.01),.5*fwidth(p));
      float k=hash(floor(bay)+shape.x);
      vec3 glass=k>.88?home(g/size,vec2(0.),k,fract(k*37.),warmRoom)*.16:darkGlass(g/size,fract(k*7.),fract(k*37.));
      glass=mix(glass,vec3(.006),muntins(g/size,size,.12,w,0.));
      c=mix(c,glass,abs(n.x)*band(g.x,-2.4,2.4,w.x)*band(g.y,-4.7,4.7,w.y));
    }
    c*=1.-.5*fade(0.,3.,p.y);
  } else `;

const materials = `if(kind==60){
    // Corner piers and chimneys. cells.zw: where the floors' courses run.
    vec2 w=max(vec2(.01),.5*fwidth(p));
    vec2 st=vec2(n.x==0.?pos.x:pos.z,pos.y);
    c=brick(st,fwidth(st));
    if(cells.w>0.){
      float ey=(fract((cells.z-pos.y)/cells.w+.5)-.5)*cells.w;
      c=stoneCourse(c,ey,1.,w.y);
    }
    c*=lightOn(n)*min(shape.w,1.2);
    if(n.z>.5) c*=1.+.35*band(wall.x,.5*span.x-.8,.5*span.x,w.x)-.3*band(wall.x,-.5*span.x,-.5*span.x+.9,w.x);
    c*=1.-.4*fade(0.,3.,p.y);
  } else if(kind==61){
    c=stone(vec2(n.x==0.?pos.x:pos.z,pos.y))*lightOn(n)*min(shape.w,1.2);
    if(shape.w>1.5 && n.z>.5){
      // Frieze: brackets in pairs under the cornice, a moulding below them.
      float at=abs(fract(wall.x/6.4)-.5)*6.4, u=p.y/span.y;
      float bracket=fade(1.,1.35,at)*fade(.6,.72,u);
      c*=mix(.5+.5*smoothstep(.1,.8,u),1.25-.5*u,bracket);
      c*=1.+.5*smoothstep(.84,.9,u);
    }
    c*=.72+.28*smoothstep(0.,1.,edge);
  } else if(kind==62){
    c=n.z>.5?ashlar(p,span):stone(pos.zy)*lightOn(n);
  } else if(kind==63){
    c=stone(pos.xy)*lightOn(n)*1.1;
    if(n.z>.5){
      vec2 g=vec2(wall.x,wall.y-.04*span.y), size=vec2(span.x*.54,span.y*.8), w=max(vec2(.01),.5*fwidth(p));
      float R=size.x*.5, head=length(vec2(g.x,min(0.,g.y+size.y*.5-R)))-R, sd=max(head,g.y-size.y*.5);
      float a=hash(vec2(shape.x,floor(pos.x)));
      vec2 e=g/size;
      vec3 glass=shape.w>.5?home(e,vec2(0.),a,fract(a*7.),warmRoom*vec3(1.,.86,.66))*.95:darkGlass(e,a,.2);
      glass=mix(glass,vec3(.012,.011,.012),.9*muntins(e,size,.24,w,0.));
      c*=1.+.4*fade(.3,.9,abs(sd-.9));
      c=mix(c,glass,1.-smoothstep(-w.x,w.x,sd));
    }
  } else if(kind==13 && shape.w>0.){
    // Wet slate, courses running with the slope.
    vec2 st=vec2(pos.x+1.2*floor(p.y/1.7),p.y/1.7);
    c=vec3(.052,.062,.085)*(.75+.5*hash(floor(st/vec2(2.4,1.))))*(1.-.35*joints(p.y,1.7,.13))*lightOn(n);
  } else if(kind==14 && shape.w>0.){
    vec2 st=vec2(pos.x,pos.y+pos.z*.7);
    c=snowOn(st,n)*.86;
    if(span.y>9. && n.y<.99){
      // The roof itself: snow holds along the eaves, the hips and the ridge
      // and slides off the steep middle. cells.w: how bare it is.
      float seed=shape.w*57., at=span.y-p.y, bare=cells.w*1e3;
      float hip=.5*span.x*(1.-cells.x*(at/span.y))-abs(wall.x);
      float lie=noise(st*vec2(.045,.1)+seed)*.55+noise(st*vec2(.17,.36)+seed)*.3+noise(st*vec2(.8,.5))*.15;
      float hold=lie-bare+.5*fade(0.,4.5,at+3.*lie)+.4*fade(0.,6.,hip+3.*lie)+.3*fade(0.,4.,p.y);
      vec2 row=vec2(pos.x+1.2*floor(p.y/1.7),p.y/1.7);
      vec3 slate=vec3(.05,.058,.078)*(.75+.5*hash(floor(row/vec2(2.4,1.))))*(1.-.35*joints(p.y,1.7,.13))*lightOn(n);
      c=mix(slate,c*(.88+.24*lie),smoothstep(.3,.42,hold));
      c*=1.+.3*fade(0.,1.1,at);
    } else if(n.y<.5) c*=.8;
  } else `;

/** The lamps stand between the towers instead of every few steps. */
const LAMPS = `float lampOffset(float x){return mod(x,street.x)-.5*street.x;}`;
const lit = (source: string) => edit(source, LAMPS, lampsAt);

const TAPERS = `bool winterPart=kind>=12 && kind<20;`, RIDES = `if(winterPart) pos.x+=trainX`, MOTION = `uniform float trainX, traffic;`;
export const turnedVS = edit(edit(edit(edit(solidVS, harborVertex, limbVertex), MOTION, `uniform float trainX, traffic, texel;`),
  RIDES, `if(winterPart||kind==69) pos.x+=trainX`), TAPERS, `bool winterPart=kind>=12 && kind<20 || kind==70;`);

// Lights lie on the river as long broken streaks, not as a mirror image. At
// the sides of the frame the town goes on, so its last column does too.
export const riverFS = edit(edit(edit(lit(finish), `vec2 inner=smoothstep(vec2(.5),vec2(.47),abs(p-.5));`, `vec2 inner=vec2(1.,smoothstep(.5,.47,abs(p.y-.5)));
  p.x=clamp(p.x,.012,.988);`), `vec4 mirror=.35*texture(mediumGlow,p)+.65*texture(wideGlow,p);`, `vec4 mirror=.35*texture(mediumGlow,p)+.65*texture(wideGlow,p);
  vec3 streak=vec3(0.);
  for(int i=0;i<6;i++) streak+=decode(textureLod(mediumGlow,vec2(p.x,mix(p.y,.34+.07*float(i),.72)),0.).rgb);
  vec2 cell=hit.xz/vec2(150.,64.)+seconds*vec2(.004,-.02);
  streak*=.42*smoothstep(.36,.62,textureLod(weather,cell,log2(1.+6.*max(abs(dx.y),abs(dy.y)))).b);`), `image=mix(image,.7*decode(mirror.rgb),`, `image=mix(image,.45*decode(mirror.rgb)+streak,`);

const START = `void main(){
  if(kind==11)`;

// Headlamps are warmer than the shared ones.
const HEADLAMP = `if(shape.w>2.) c=mix(accent,vec3(1.),.77)*shape.w;`;

/** The towers' program. Like the shared shore program, a second one draws the
 *  town around them, so that the many window pixels never carry its materials
 *  and keep their early depth test: only the town cuts outlines by discarding. */
export const brickFS = edit(edit(edit(lit(solidFS), HEADLAMP, `if(shape.w>2.) c=mix(accent,vec3(1.),.35)*shape.w;`), noirMaterials + neonMaterials + harborMaterials, `
#ifdef TOWN
${townMaterials}
#else
${facades}
#endif
${materials}`), START, `
${masonry}
#ifdef TOWN
uniform float trainX, middle; // the train is at their sum
${town}${railway}
#endif
${START}`);
export const townFS = brickFS.replace("\n", "\n#define TOWN\n");

// Smoke from three chimneys, leaning with the wind. Drawn with the sky, so
// roofs and towers stand in front of it.
const CLOUDED = `c=mix(c,fogTone(),sweep.z*`;
export const smokeSky = edit(edit(sky, `void main(){
  vec3 dir=normalize(ray);`, `uniform vec3 flues[3];
vec3 smoke(vec3 c,vec3 dir){
  if(dir.z>-.01) return c;
  for(int i=0;i<3;i++){
    vec2 d=(eye+dir*((flues[i].z-eye.z)/dir.z)).xy-flues[i].xy;
    if(d.y<0. || d.y>62. || abs(d.x-14.)>40.) continue;
    float curl=textureLod(vapor,vec2(d.x*.004+float(i)*.31,d.y*.006-seconds*.012),1.).r-.5;
    float lean=d.y*(.22+.0075*d.y)+curl*(3.+.4*d.y);
    float width=1.5+.13*d.y, u=(d.x-lean)/width;
    float body=textureLod(vapor,vec2(d.x*.011+float(i)*.17,d.y*.009-seconds*.02),0.).r;
    float thick=exp(-u*u)*exp(-d.y*.035)*smoothstep(0.,2.5,d.y)*fade(40.,62.,d.y)*(.35+1.2*body);
    c=mix(c,mix(cool,vec3(1.),.6)*.2+accent*.012,min(.72,thick));
  }
  return c;
}
void main(){
  vec3 dir=normalize(ray);`), CLOUDED, `c=smoke(c,dir);
  ${CLOUDED}`).replace("uniform vec3 flues", `${fade}uniform vec3 flues`);
