// Blocks, shops, crowns, neon, traffic, lamps and people. Everything that cuts
// its outline by discarding is in this program, so the window grids of
// ./shaders.ts keep their early depth test.
import { rooms } from "../homeShaders";
import { roomScale } from "../lights";
import { BLOCK, CAR, CONCRETE, DOUBLE, LAMP, LANTERN, LINE, MAST, METAL, PAVEMENT, RIVER, SHOPS, SIGN, STREAK, TANK, TREE, WALKER } from "./parts";
import { head } from "./shaders";

const parts = `
uniform float traffic; // seconds, 0 when motion is reduced
float box2(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
// Somebody under an umbrella. p from the ground between the feet, y up; the
// figure is 7 tall. x: distance to the outline, y: 1 for the umbrella.
vec2 walker(vec2 p,float seed){
  float step2=sin(traffic*5.+seed*2.)*step(.01,traffic), way=windowInfoX>0.?1.:-1.;
  p.x*=way;
  float coat=box2(p-vec2(0.,3.9),vec2(.62+.12*(3.9-p.y),1.7))-.25, head2=length(p-vec2(.1,6.35))-.62;
  float leg=min(box2(p-vec2(.42*step2+.25,1.2),vec2(.2,1.2)),box2(p-vec2(-.42*step2-.25,1.2),vec2(.2,1.2)))-.06;
  vec2 u=p-vec2(.55,6.7);
  float dome=max(length(u*vec2(.78,1.15))-2.35,-u.y+.05*cos(u.x*3.6)), pole=box2(p-vec2(.55,5.6),vec2(.06,2.));
  float body=min(min(coat,head2),min(leg,pole));
  return vec2(min(body,dome),step(dome,body));
}
vec3 pictogram(vec2 q,float which,float t){
  // One sign, four of them: a bowl with steam, an umbrella, a fish, a cup.
  // q: −1…1 across, y up. Returns distance to the tube and which colour it has.
  float d=9., hue=0.;
  if(which<.5){
    d=max(abs(length(q*vec2(1.,1.15))-.62),q.y-.02); d=min(d,box2(q,vec2(.72,.0)));
    float s=min(abs(q.x-.26-.09*sin(q.y*9.)),min(abs(q.x+.26-.09*sin(q.y*9.)),abs(q.x-.09*sin(q.y*9.))));
    s=max(s,abs(q.y-.45)-.24); if(s<d){d=s;hue=1.;}
  }else if(which<1.5){
    vec2 u=q-vec2(0.,.05);
    d=max(abs(length(u)-.7),-u.y); d=min(d,max(abs(u.y+.0),abs(u.x)-.7));
    float s=min(box2(q-vec2(0.,-.3),vec2(.0,.36)),max(abs(length(q-vec2(.14,-.66))-.14),q.y+.66)); if(s<d){d=s;hue=1.;}
  }else if(which<2.5){
    vec2 u=q-vec2(-.12,0.);
    d=abs(max(length(u-vec2(0.,-.42))-.78,length(u-vec2(0.,.42))-.78));
    float s=abs(max(abs(q.y)-.75*(q.x-.42),q.x-.84)); if(s<d){d=s;hue=1.;}
    d=min(d,abs(length(q-vec2(-.42,.08))-.05));
  }else{
    d=abs(max(abs(q.x+.08)-.46+.12*(.4-q.y)*.5,abs(q.y+.12)-.46)); d=min(d,max(abs(length(q-vec2(.44,-.06))-.2),.36-q.x));
    float s=max(min(abs(q.x+.24-.07*sin(q.y*11.)),abs(q.x-.08-.07*sin(q.y*11.))),abs(q.y-.62)-.18); if(s<d){d=s;hue=1.;}
  }
  return vec3(d,hue,0.);
}
`.replace("windowInfoX", "pane.x");

const materials = `
  if(kind==${CONCRETE}){
    c=rock*light;
    if(shape.w<1.9) c*=shape.w*(shape.y<4.?.8+.6*smoothstep(-.1,.4,local.y/shape.y):1.);
    else if(n.z>.4){
      // The solid end of a floor plan: slabs run on, a drain comes down.
      c*=1.-.5*band(abs(local.x),0.,.34,w.x);
      c+=eaves((fract(p.y/11.76+.5)-.5)*11.76,w.y)*.3;
    }
    if(n.y>.5) c*=.5;
  }else if(kind==${METAL}){
    // Folded bronze sheet: ribs catch the avenue's light on their right side.
    float t=local.x/2.6, k=abs(fract(t)-.5)*2., soft=min(1.,.5/w.x);
    c=vec3(.2,.19,.23)*(light*(.75+.5*mix(.5,k,soft))+rose*.3*keyed(vec3(1.,0.,0.))*mix(.5,step(.5,fract(t)),soft));
    c*=1.-.35*joints(p.y,6.,.16);
    c+=vec3(.0065,.006,.017)*smoothstep(.3,1.,p.y/shape.y)+shop*.022*exp(-p.y*.13);
  }else if(kind==${LINE}){
    c=(cells.w<.5?vec3(.1,.56,.95):cells.w<1.5?vec3(1.,.13,.6):cells.w<2.5?vec3(1.,.55,.2):vec3(.42,.2,1.))*shape.w;
  }else if(kind==${BLOCK}){
    if(abs(n.y)>.5){show(rock*light*.35,1.);return;}
    float seed=hash(vec2(shape.x,pane.w));
    rock*=mix(vec3(.8,.82,1.),vec3(1.,.86,.96),seed);
    c=rock*light;
    bool front=n.z>.5;
    vec2 pitch=cells.zw, count=vec2(pane.z,shape.w), q, id;
    if(front){
      vec2 cell=(vec2(local.x,-local.y)+shape.xy*.5-cells.xy-.5*pane.xy)/pitch;
      id=floor(cell+.5); q=(cell-id)*pitch;
    }else{
      vec2 cell=vec2(local.z*sign(n.x)+.5*shape.z,.5*shape.y-local.y)/pitch;
      id=floor(cell); q=(cell-id-.5)*pitch;
      count=vec2(floor(shape.z/pitch.x),floor(shape.y/pitch.y));
    }
    bool open=all(greaterThanEqual(id,vec2(0.)))&&all(lessThan(id,count));
    vec2 h=.5*pane.xy;
    float aa=max(w.x,w.y), sd=max(abs(q.x)-h.x,abs(q.y)-h.y);
    float s=abs(abs(q.y)-.5*pitch.y);
    c*=1.+.4*band(s,0.,.4,w.y);
    // Some floors are lit from under their edge. Balconies on some, fins on others.
    if(seed>.42) c+=eaves((q.y>0.?.5:-.5)*pitch.y-q.y,w.y)*(front?.17:.42);
    if(seed>.55 && front) c*=1.-.45*band(q.y,h.y+.4,.5*pitch.y,w.y)*step(.5,fract(id.x*.5));
    else if(front) c=mix(c,rock*light*1.35,band(abs(abs(q.x)-.5*pitch.x),0.,.45,w.x));
    if(open){
      float a=hash(id+pane.w*.37+n.x), b=hash(id.yx+pane.w*.71+9.), level=0.;
      vec3 ink=vec3(1.,.55,.22);
      if(front){
        int i=int(pane.w+id.y*pane.z+id.x);
        vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
        level=round(255.*data.a)/${roomScale.toFixed(1)}; ink=mix(data.rgb*data.rgb,vec3(1.,.44,.14),.72);
        // The evening goes quiet while the letter is read; every third home stays.
        level=min(1.2,level)*step(.8,a+.35*b);
      }else level=step(.88,a)*.6;
      vec3 glass=vec3(.0028,.0032,.0105)*(.6+a)+murk(pos.x,pos.y)*(.08+.3*b)*(.6+.4*sin(id.x*.7+seed*9.));
      if(!front) glass+=rock*light*.3;
      if(front) glass=mix(glass,vec3(.02,.022,.03),.5*step(.66,b)*fade(-.1,.1,q.y/pane.y+.3-a*.6));
      vec3 room=home(q/pane.xy,vec2(0.),a,b,ink)*(.2+.42*b)*level;
      c=mix(c*(1.+.5*band(sd,0.,.45,aa)),glass+room*(1.-.5*band(abs(q.x),0.,.2,w.x)),fade(-aa,aa,sd));
      c+=rock*ink*level*.16*step(0.,sd)*exp(-1.2*max(0.,sd));
    }
    c*=1.-.25*fade(0.,1.4,.5*(front?shape.x:shape.z)-abs(front?local.x:local.z));

  }else if(kind==${SHOPS}){
    // A row of shops under one canopy, each with its own light.
    if(n.z<.5){show(rock*light*.5,1.);return;}
    float W=shape.x/floor(shape.x/23.), id=floor(p.x/W), a=hash(vec2(id,cells.x)), b=hash(vec2(id+7.,cells.x));
    vec2 q=vec2(p.x-(id+.5)*W,p.y);
    float half2=.5*W-1.4, top=shape.y*.72, aa=max(w.x,w.y), sd=max(abs(q.x)-half2,max(q.y-top,.8-q.y));
    c=rock*light*.8;
    vec3 tone=a<.86?shop*vec3(1.,.9+.3*b,.7+1.1*b):mix(vec3(1.,.2,.62),vec3(.36,.32,1.),smoothstep(-.4,.4,q.x/half2+.5*sin(q.y*.4+a*40.)));
    float shut=step(.93,b);
    // Shelves and counters against a bright back wall, somebody here and there.
    vec3 store=tone*(.4+1.15*exp(-sq((q.y-top*.86)*.34)-sq(q.x/half2*.9)))*(.72+.4*noise(vec2(q.x*.7+id*9.,q.y*.9)));
    // Shelves along the back, a counter, and whoever waits out the rain.
    store*=1.-.4*step(b,.6)*joints(q.y+.8,3.1,.32)*step(3.,abs(q.x));
    store*=1.-.6*max(band(q.y,0.,3.6,w.y)*step(abs(q.x-3.*(a-.5)),half2*.5),step(.4,b)*fade(-.2,.2,min(length(q-vec2(9.*(b-.7),7.1))-1.,box2(q-vec2(9.*(b-.7),3.4),vec2(1.2,3.)))));
    store*=1.-.5*fade(.2,.5,abs(abs(q.x)-half2*.36));
    c=mix(c,mix(store*.72,vec3(.02,.024,.034)*(1.+.4*sin(q.y*5.)),shut),fade(-aa,aa,sd));
    // The fascia above: a dim painted board.
    float board=max(abs(q.x)-half2,abs(q.y-top-.13*shape.y)-.075*shape.y);
    c=mix(c,tone*.07*(1.-shut*.7)*(.8+.4*step(.5,fract(q.x*.23+a))),fade(-aa,aa,board));
    c+=rock*tone*.1*exp(-.3*max(0.,sd))*(1.-shut);
  }else if(kind==${PAVEMENT}){
    // Wet kerb and flags in the light of the shops.
    if(n.y<.5) c=rock*light*.6;
    else c=vec3(.05,.05,.075)*(.5+.5*noise(pos.xz*.3))*(1.+9.*shop*exp(-max(0.,pos.z-street.z)*.09)*step(street.z,pos.z));
  }else if(kind==${SIGN}){
    // Bent tube on a dark board, bolted to the wall. Never as bright as the writing.
    float edge=box2(local.xy,.5*shape.xy-1.2)-1.2;
    if(edge>0.) discard;
    // cells: the first picture, and how many hang one below the other.
    float each=shape.y/cells.y, which=mod(cells.x+floor(p.y/each),4.), px=2.*max(w.x,w.y)/shape.x;
    vec2 q=vec2(local.x/shape.x*2.,(fract(p.y/each)*2.-1.)*each/shape.x);
    vec3 g=pictogram(q*1.12,which,0.);
    vec3 one=pos.x<middle?vec3(.1,.5,.95):vec3(1.,.14,.56), two=vec3(1.,.5,.2);
    vec3 tube=mix(one,two,g.y);
    c=vec3(.006,.007,.012)+rock*light*.05;
    c+=tube*(.85*fade(.035,.075+px,g.x)*min(1.,.11/px+.35)+.12*exp(-7.*g.x));
    c+=one*.55*fade(.25,.5+w.x,abs(edge+1.1))*min(1.,.7/w.x);
    c*=shape.w;
  }else if(kind==${MAST}){
    // An aerial: a pole with three crossbars and a red lamp.
    float d=abs(local.x)-.32*(1.3-p.y/shape.y), k=abs(fract(p.y/7.)-.5)*7.;
    d=min(d,max(k-.22,abs(local.x)-3.2*(1.-.6*p.y/shape.y)*step(.35,p.y/shape.y)));
    float lampAt=length(vec2(local.x,p.y-shape.y+1.2))-.9;
    if(min(d,lampAt)>.12) discard;
    c=lampAt<.12?vec3(1.5,.1,.08):murk(pos.x,pos.y)*.35+vec3(.003,.004,.007);
  }else if(kind==${TANK}){
    // Water tank on a steel stand.
    vec2 q=vec2(local.x,p.y)/shape.x*17.;
    float d=max(abs(q.x)-6.6,abs(q.y-12.)-5.), hat=max(abs(q.x)*.42+q.y-19.3,17.-q.y), leg=max(min(abs(abs(q.x)-5.4)-.4,abs(q.y-3.6)-.3),q.y-8.);
    leg=min(leg,max(abs(abs(q.x)-q.y*.75)-.25,q.y-7.5));
    if(min(min(d,hat),leg)>0.||abs(q.x)>7.6) discard;
    float round=clamp(q.x/6.6,-1.,1.);
    c=vec3(.2,.2,.22)*(lightOn(vec3(round*.9,.1,.4))*1.1)*(.8+.3*step(.5,fract(q.x*.5)));
  }else if(kind==${LAMP}){
    // A street lamp with one arm: the only lights that stand in the open.
    vec2 q=vec2(local.x*(shape.w>.5?1.:-1.),p.y);
    float d=min(box2(q-vec2(-3.4,14.),vec2(.22,14.)),box2(q-vec2(-.6,28.),vec2(3.,.22))), bulb=box2(q-vec2(2.1,27.6),vec2(1.5,.4));
    if(min(d,bulb)>.1) discard;
    c=bulb<.1?vec3(2.1,1.35,.72):vec3(.012,.014,.02)+shop*.05*exp(-p.y*.12);
  }else if(kind==${CAR}){
    // Lamps at the two ends, a dark wet body and a cabin.
    float along=local.x/shape.x*sign(pane.x)+.5, up=p.y/shape.y;
    bool bus=shape.w>.86;
    if(!bus && up>.56 && abs(along-.46)>.31-.16*(up-.56)) discard;
    if(n.z>.5){
      c=mix(vec3(.05,.055,.07),vec3(.2,.03,.03),step(.88,fract(shape.w*7.)))*light*2.+murk(pos.x,0.)*.1;
      if(bus) c=mix(c,vec3(.34,.27,.17)*(.5+.4*step(.3,fract(along*9.))),band(up,.42,.82,w.y/shape.y)*step(abs(along-.5),.47));
      else if(up>.6) c=vec3(.006,.008,.014)+murk(pos.x,40.)*.3;
      c+=vec3(1.,.9,.72)*2.6*smoothstep(.93,.97,along)*band(up,.24,.44,w.y/shape.y);
      c+=vec3(1.5,.05,.03)*fade(.03,.07,along)*band(up,.26,.46,w.y/shape.y);
      if(shape.w<.24 && up>.9 && abs(along-.46)<.08) c=vec3(1.3,.85,.4);
    }else c=vec3(.02,.024,.034)+murk(pos.x,0.)*.3*max(0.,n.y);
    if(abs(n.x)>.5) c=(n.x*pane.x>0.?vec3(2.4,2.1,1.7):vec3(1.3,.05,.03))*band(up,.22,.46,.1)*step(.2,abs(local.z)/shape.z);
  }else if(kind==${WALKER}){
    vec2 q=vec2(local.x,p.y);
    vec2 d=walker(q,shape.w);
    if(d.x>.5*w.x) discard;
    // Dark against the lit street; the wet dome takes the avenue's colour on its right.
    vec3 cloth=d.y>.5?mix(vec3(.05,.06,.085),mix(vec3(.42,.03,.08),vec3(.2,.17,.32),step(.6,fract(shape.w*.37))),step(.4,fract(shape.w*.71))):vec3(.02,.022,.03);
    c=cloth*(light*2.2+vec3(.05,.07,.12));
    c+=(rose*.12*keyed(vec3(1.,.3,0.))*smoothstep(-.4,1.2,q.x)+vec3(.014,.016,.034))*smoothstep(-.55,.05,d.x);
  }else if(kind==${TREE}){
    // A trunk and six clumps of leaves, lit from a lamp at its foot. cells.x: blossom.
    vec2 u=vec2(local.x/shape.x*2.,p.y/shape.y), clump=vec2(0.);
    float seed=shape.w, d=9., low=cells.y;
    for(int i=0;i<6;i++){
      float k=float(i), r=.3+.15*hash(vec2(seed+k,5.));
      vec2 at=vec2((k/5.-.5)*1.2+.2*(hash(vec2(seed,k))-.5),mix(.54,.34,low)+.2*hash(vec2(k+1.,seed+3.))+.14*(1.-2.6*sq(k/5.-.5)*2.));
      vec2 o=(u-at)/vec2(r*1.05,r*.74);
      float e=length(o)-1.;
      if(e<d){d=e;clump=o;}
    }
    vec2 g=mat2(.8,.6,-.6,.8)*p;
    float leaf=.42*noise(g*.45+seed*7.)+.33*noise(p.yx*.93+seed)+.25*noise(g*2.1+seed), open=d*.62+1.35*(leaf-.47);
    float bough=min(abs(u.x-.07*sin(u.y*7.+seed))-.035-.02*(1.-u.y),min(abs(u.x-(u.y-.3)*.9)-.018,abs(u.x+(u.y-.26)*1.05)-.018)+step(u.y,.3));
    bough=max(bough,u.y-.62)+low*9.;
    if(open>0.&&bough>0.) discard;
    float flower=step(.5,cells.x), up=exp(-2.*max(0.,u.y-.36))*(.6-.4*clump.y);
    vec3 green=vec3(.16,.27,.04)*(.7+.7*hash(vec2(seed,8.))), petal=mix(vec3(.5,.055,.27),vec3(.75,.3,.5),smoothstep(.45,.75,leaf));
    c=mix(green,petal,flower)*(light*(1.1+.5*clump.y)+mix(vec3(1.,.72,.24),vec3(1.,.6,.5),flower)*cells.z*up*(.1+3.*leaf*leaf)*mix(1.,.62,flower)+rose*.5*keyed(vec3(1.,.2,0.))*smoothstep(-.6,.9,clump.x));
    // Small lamps hung among the blossom.
    c+=vec3(1.,.62,.42)*flower*cells.z*.55*smoothstep(.72,.9,noise(g.yx*.9+seed*3.));
    if(open>0.) c=vec3(.028,.02,.018)*(light*2.+shop*cells.z*1.6*exp(-u.y*3.));
  }else if(kind==${LANTERN}){
    // A stone lantern: paper behind fretwork, in a dark frame on a plinth.
    float across=side?local.z:local.x, half2=.5*shape.x, up=p.y/shape.y, aa=max(w.x,w.y);
    c=vec3(.05,.045,.055)*light*2.;
    if(abs(n.y)<.5){
      float sd=max(abs(across)-half2+.5,abs(up-.62)*shape.y-.3*shape.y);
      vec2 g=vec2(across,p.y)/shape.x*3.;
      float fret=min(abs(length(fract(g)-.5)-.36),min(abs(fract(g.x+.5)-.5),abs(fract(g.y+.5)-.5)));
      vec3 paper=vec3(1.,.56,.21)*(1.5+1.3*exp(-sq((up-.55)*4.)))*(1.-.75*fade(.04,.09+aa/shape.x,fret)*min(1.,.5/aa));
      c=mix(c,paper*shape.w,fade(-aa,aa,sd));
      c+=shop*.05*exp(-2.*max(0.,sd));
    }
  }`;

export const cityFS = head + rooms + parts + `
void main(){
  if(kind==${RIVER}){pixel=vec4(.5*sqrt(waterDeep),0.);return;}
  if(kind==${DOUBLE}){
    // Where the line of sight, thrown back by the wet stone, meets the walker.
    if(n.y<.5) discard;
    float up=(pos.z-cells.x)*(eye.y+1.)/max(1.,eye.z-pos.z), x=local.x+(eye.x-pos.x)*(pos.z-cells.x)/max(1.,eye.z-pos.z)*-1.;
    if(up>9.4 || walker(vec2(x+.5*(noise(vec2(pos.z*.35,shape.w))-.5),up),shape.w).x>.2) discard;
    pixel=vec4(.5*sqrt(waterDeep*.35),.33);return;
  }
  if(kind==${STREAK}){
    // The last pass adds what is above the deep tone to the wet stone.
    if(n.y<.5) discard;
    float reach=pos.z-cells.x, up=reach*(eye.y+1.)/max(1.,eye.z-pos.z), x=local.x+(eye.x-pos.x)*-reach/max(1.,eye.z-pos.z);
    float shiver=noise(vec2(pos.x*.12,pos.z*.42)), wide=cells.y*(1.+.02*up);
    vec3 glow=shop*cells.z*(1.5*exp(-sq((x+1.6*(shiver-.5))/wide))*smoothstep(.5,2.6,up)*exp(-up*.085)*(.45+1.1*shiver)+.05*exp(-length(vec2(local.x,reach*.5))*.09));
    pixel=vec4(.5*sqrt(waterDeep+glow*step(0.,reach)),0.);return;
  }
  vec3 fw=.55*fwidth(pos);
  if(kind>=${SIGN} && n.z<.5) discard;
  bool side=abs(n.x)>.6;
  vec2 f=vec2(side?pos.z:pos.x,abs(n.y)>.75?pos.z:pos.y), w=max(vec2(.01),side?fw.zy:abs(n.y)>.75?fw.xz:fw.xy);
  // p: from the lower left corner of the box, y up. f: in the world, for grain.
  vec2 p=local.xy+.5*shape.xy;
  vec3 light=lightOn(n), c=vec3(.004,.006,.01), rock=vec3(.36,.38,.41)*tiles(f);
  ${materials}
  show(c,1.);
}
`;
