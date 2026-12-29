// Blocks, shops, crowns, neon, traffic, lamps and people. Everything that cuts
// its outline by discarding is in this program, so the window grids of
// ./shaders.ts keep their early depth test.
import { rooms } from "../homeShaders";
import { roomScale } from "../lights";
import { BALCONY, BLOCK, CAR, CONCRETE, DOUBLE, LAMP, LANTERN, LINE, MAST, METAL, PAVEMENT, PAVILION, RIVER, ROW, SHOPS, SIGN, STREAK, TREE, UMBRELLA, WALKER } from "./parts";
import { head } from "./shaders";

const parts = `
uniform float traffic, hush; // seconds, 0 when motion is reduced; the quiet floors end here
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
      // Behind the balconies a glass door on every floor, lit only above the writing.
      float floors=p.y/pane.x, id=floor(floors), y=fract(floors), a=hash(vec2(id,round(pos.x-local.x))), b=hash(vec2(cells.w+5.,id));
      vec2 e=vec2(local.x/shape.x,.56-y);
      c*=.7;
      vec3 door=glazing(e*1.1,a,b,0.)*1.5+vec3(1.,.46,.13)*step(.6,a)*step(hush,pos.y)*(.25+.5*exp(-7.*dot(e,e)));
      c=mix(c,door*(1.-.6*band(local.x,-.09,.09,w.x)),band(local.x,-.4*shape.x,.4*shape.x,w.x)*band(y,.08,.84,w.y/pane.x));
    }
    if(n.y>.5) c*=.5;
  }else if(kind==${METAL}){
    // Folded bronze sheet: ribs catch the avenue's light on their right side.
    float t=local.x/2.6, k=abs(fract(t)-.5)*2., soft=min(1.,.5/w.x);
    c=vec3(.2,.19,.23)*(light*(.75+.5*mix(.5,k,soft))+rose*.3*keyed(vec3(1.,0.,0.))*mix(.5,step(.5,fract(t)),soft));
    c*=1.-.35*joints(p.y,6.,.16);
    c+=vec3(.0065,.006,.017)*smoothstep(.3,1.,p.y/shape.y)+shop*.022*exp(-p.y*.13);
    // Lit from below, the boards of a canopy glow.
    if(shape.w>1.5&&n.y<-.5) c=vec3(1.,.5,.17)*(.42+.35*exp(-sq(local.z/shape.z*2.)))*(1.-.4*joints(local.x,3.2,.2));
  }else if(kind==${PAVILION}){
    // A penthouse in the glass and bronze of the walls below. pane: how far it
    // is sunk into the roof, height of a floor, width of a bay.
    if(abs(n.y)>.6){show(rock*light*.4,1.);return;}
    float span=side?shape.z:shape.x, bays=max(1.,floor(span/pane.z)), bay=span/bays, at=(side?local.z:local.x)/bay+.5*bays, id=floor(at), x=(fract(at)-.5)*bay;
    float up=p.y-pane.x, level=floor(max(0.,up)/pane.y), y=up-level*pane.y, high=min(pane.y,shape.y-pane.x+cells.z*local.x);
    float a=hash(vec2(id+cells.w*7.+n.x*3.,level+1.)), b=hash(vec2(level+cells.w,id*3.+2.+n.x));
    vec3 warm=mix(vec3(1.,.46,.14),vec3(1.,.62,.32),b)*shape.w;
    // Lamps under the ceiling, the floor in half light.
    vec3 room=warm*(.13+1.05*exp(-sq(x*.36)-sq((high-y-1.6)*.34))+.2*smoothstep(0.,high,y));
    vec2 q=vec2(x-1.2*(a-.5),y);
    float s=b<.34?min(length((q-vec2(0.,4.2))*vec2(1.,.62))-1.35-.45*sin(atan(q.y-4.2,q.x)*7.+a*20.),box2(q-vec2(0.,.9),vec2(.7,.9)))
      :b<.7?min(min(box2(q-vec2(0.,2.9),vec2(1.7,.15)),box2(q-vec2(0.,1.4),vec2(.13,1.4))),box2(q-vec2(2.,2.),vec2(.3,2.)))
      :min(length(q-vec2(0.,6.))-.6,box2(q-vec2(0.,2.9),vec2(.42,2.2))-.35);
    room*=1.-.82*fade(-.12,.12+w.x,s);
    room=mix(room,warm*(.3+.25*y/high)*(.84+.16*sin(x*8.)),.85*step(.72,fract(a*7.)));
    // The garden before it throws its leaves on the glass and the curtains.
    room*=mix(.3,1.,smoothstep(.36,.6,noise(vec2(local.x*.26+cells.w*5.,p.y*.3))+.42*up/(shape.y-pane.x)));
    vec3 glass=glazing(vec2(x/bay,.5-y/high),a,b,side?.4*keyed(n):0.)*1.5;
    c=mix(glass,room+glass*.4,mix(.08,1.,step(.3,fract(a*13.7))));
    float post=band(abs(abs(x)-.5*bay),-.3,.3,w.x);
    c=mix(c,rock*light*1.15,max(post,.7*band(x,-.1,.1,w.x)));
    c=mix(c,rock*light*1.35,band(y,-.5,.75,w.y))+(level>.5?eaves(y,w.y)*.5:vec3(0.));
    if(side) c*=.75;
  }else if(kind==${LINE}){
    c=(cells.w<.5?vec3(.1,.56,.95):cells.w<1.5?vec3(1.,.13,.6):cells.w<2.5?vec3(1.,.55,.2):vec3(.42,.2,1.))*shape.w;
  }else if(kind==${BLOCK}){
    if(abs(n.y)>.5){show(rock*light*.35,1.);return;}
    // One face for the whole of a building: the fraction of shape.w.
    float seed=fract(shape.w);
    rock=bronze(f,seed);
    c=rock*light*.8;
    bool front=n.z>.5;
    vec2 pitch=cells.zw, count=vec2(round((shape.x-2.*cells.x+pitch.x-pane.x)/pitch.x),floor(shape.w)), q, id;
    if(front){
      vec2 cell=(vec2(local.x,-local.y)+shape.xy*.5-cells.xy-.5*pane.xy)/pitch;
      id=floor(cell+.5); q=(cell-id)*pitch;
    }else{
      vec2 cell=vec2(local.z*sign(n.x)+.5*shape.z,.5*shape.y-local.y)/pitch;
      id=floor(cell); q=(cell-id-.5)*pitch;
      count=vec2(floor(shape.z/pitch.x),floor(shape.y/pitch.y));
    }
    bool open=all(greaterThanEqual(id,vec2(0.)))&&all(lessThan(id,count));
    // Glass from post to post, wider than the message towers dare.
    vec2 size=pitch*vec2(.8,seed>.42?.7:.8), h=.5*size;
    float aa=max(w.x,w.y), sd=max(abs(q.x)-h.x,abs(q.y)-h.y), s=(q.y>0.?.5:-.5)*pitch.y-q.y;
    c=mix(c,rock*light*1.4,band(s,-.4,.5,w.y));
    c=mix(c,rock*light*1.5+rose*rock*.5*keyed(vec3(1.,0.,0.)),band(abs(abs(q.x)-.5*pitch.x),0.,.22,w.x));
    // Some floors are lit from under their edge.
    if(seed>.42) c+=eaves(s,w.y)*(front?.62:.8);
    // The garden lamps on the terrace below reach a few floors up, and the
    // trees before them throw their shadows on the wall.
    c+=rock*vec3(1.,.5,.13)*(front?2.3:1.2)*exp(-p.y*.072)*mix(.22,1.,smoothstep(.34,.62,noise(pos.xy*vec2(.2,.12)+seed*7.)+p.y*.004));
    if(open){
      float a=hash(id+pane.w*.37+n.x), b=hash(id.yx+pane.w*.71+9.), level=0.;
      vec3 ink=vec3(1.,.5,.17);
      if(front){
        int i=int(pane.w+id.y*pane.z+id.x);
        vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
        level=round(255.*data.a)/${roomScale.toFixed(1)}; ink=mix(data.rgb*data.rgb,vec3(1.,.42,.11),.82);
        // The evening goes quiet while the letter is read; more than half of the homes stay.
        level=min(1.2,level)*step(.62,a+.35*b);
      }else level=step(.74,a)*.7;
      vec3 glass=glazing(q/size,a,b,front?0.:.4*keyed(n))*mix(1.35,1.,b)+murk(pos.x,pos.y)*.1*b;
      vec3 room=home(q/size,vec2(0.),a,b,ink)*vec3(1.,.74,.42)*(.55+.85*b)*level;
      glass+=room*(1.-.5*band(abs(q.x),0.,.2,w.x));
      if(seed>.42){vec4 guard=railing(q.y/size.y,.24,w.y/size.y); glass=mix(glass,guard.rgb*(front?1.:1.6)+room*.2,guard.a);}
      c=mix(c,glass,fade(-aa,aa,sd));
      c+=rock*ink*level*.2*step(0.,sd)*exp(-1.2*max(0.,sd));
    }
    // The corners are rounded: they turn away into the light at the side.
    float bend=smoothstep(7.,0.,.5*(front?shape.x:shape.z)-abs(front?local.x:local.z));
    if(front) c+=rock*rose*1.6*keyed(vec3(sign(local.x),0.,.2))*bend*bend*.5;
    c*=1.-.25*fade(0.,1.4,.5*(front?shape.x:shape.z)-abs(front?local.x:local.z));

  }else if(kind==${BALCONY}){
    // Balconies one above the other round the corner of a block, the light
    // under each slab. Between railing and slab one sees through.
    if(abs(n.y)>.5) discard;
    float y=fract(p.y/shape.w)*shape.w, along=side?local.z:local.x, slim=max(.01,w.y);
    // Pots along the railing on some floors.
    float level=floor(p.y/shape.w), pot=fract(along/3.4+hash(vec2(level,3.)))-.5, k=hash(vec2(floor(along/3.4+hash(vec2(level,3.))),level+cells.w));
    float leaf=y-4.1-3.1*(k-.45)*(1.-3.4*pot*pot)+1.5*(noise(vec2(along,p.y)*2.6)-.5);
    bool green=k>.52&&leaf<0.&&abs(pot)<.46;
    if(y>4.1&&y<shape.w-.7&&!green) discard;
    c=vec3(.018,.032,.08)*(1.2+.5*noise(vec2(along*.8,level*3.)))+rose*.3*keyed(n);
    // Sheets of glass between slim posts, the plants dim behind them.
    if(k>.52) c=mix(c,vec3(.016,.03,.014),.5*fade(.12,.46,abs(pot))*smoothstep(1.2,2.4,y));
    float post=abs(fract(along/2.9+.5)-.5)*2.9;
    c=mix(c,vec3(.1,.085,.13)*(.5+light*2.),fade(.05,.05+w.x,post)*min(1.,.1/w.x)*step(1.,y));
    if(y>4.1) c=mix(vec3(.02,.045,.014),vec3(.05,.085,.022),noise(vec2(along,p.y)*4.))*(.6+light*2.+shop*.7*smoothstep(4.,8.,y));
    c=mix(c,vec3(.16,.14,.21)*(.6+light*3.),band(y,3.75,4.1,slim));
    c=mix(c,bronze(f,.2)*light*1.6,1.-smoothstep(1.-slim,1.+slim,y));
    if(y>shape.w-.7) c=vec3(0.);
    c+=eaves(y>.5*shape.w?y-shape.w:y,slim)*.45;
  }else if(kind==${SHOPS}){
    // A row of shops under one canopy, each with its own light.
    if(n.z<.5){show(rock*light*.5,1.);return;}
    float W=shape.x/floor(shape.x/23.), id=floor(p.x/W), a=hash(vec2(id,cells.x)), b=hash(vec2(id+7.,cells.x));
    vec2 q=vec2(p.x-(id+.5)*W,p.y);
    float half2=.5*W-1.4, top=shape.y*.72, aa=max(w.x,w.y), sd=max(abs(q.x)-half2,max(q.y-top,.8-q.y));
    c=rock*light*.8;
    vec3 tone=a<.86?shop*vec3(1.,.8+.28*b,.45+.9*b):mix(vec3(1.,.2,.62),vec3(.36,.32,1.),smoothstep(-.4,.4,q.x/half2+.5*sin(q.y*.4+a*40.)));
    float shut=step(.93,b);
    // Shelves and counters against a bright back wall, somebody here and there.
    vec3 store=tone*(.62+2.1*exp(-sq((q.y-top*.86)*.34)-sq(q.x/half2*.9)))*(.72+.4*noise(vec2(q.x*.7+id*9.,q.y*.9)));
    // Shelves along the back, a counter, and whoever waits out the rain.
    store*=1.-.4*step(b,.6)*joints(q.y+.8,3.1,.32)*step(3.,abs(q.x));
    store*=1.-.6*max(band(q.y,0.,3.6,w.y)*step(abs(q.x-3.*(a-.5)),half2*.5),step(.55,b)*fade(-.2,.2,min(length(q-vec2(17.*(b-.78),6.4+1.2*a))-.85,box2(q-vec2(17.*(b-.78),3.1+.6*a),vec2(.7,1.9))-.4)));
    store*=1.-.5*fade(.2,.5,abs(abs(q.x)-half2*.36));
    c=mix(c,mix(store*.85,vec3(.02,.024,.034)*(1.+.4*sin(q.y*5.)),shut),fade(-aa,aa,sd));
    // The fascia above: a dim painted board.
    float board=max(abs(q.x)-half2,abs(q.y-top-.13*shape.y)-.075*shape.y);
    c=mix(c,tone*.07*(1.-shut*.7)*(.8+.4*step(.5,fract(q.x*.23+a))),fade(-aa,aa,board));
    c+=rock*tone*.1*exp(-.3*max(0.,sd))*(1.-shut);
  }else if(kind==${PAVEMENT}){
    // Wet kerb and flags in the light of the shops.
    if(n.y<.5) c=rock*light*.6;
    else c=vec3(.05,.05,.075)*(.5+.5*noise(pos.xz*.3))*(1.+16.*shop*exp(-max(0.,pos.z-street.z)*.09)*step(street.z,pos.z));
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
    c+=tube*(1.15*fade(.035,.075+px,g.x)*min(1.,.11/px+.35)+.12*exp(-7.*g.x));
    c+=one*.55*fade(.25,.5+w.x,abs(edge+1.1))*min(1.,.7/w.x);
    c*=shape.w;
  }else if(kind==${MAST}){
    // An aerial: a pole with three crossbars and a red lamp.
    float d=abs(local.x)-.32*(1.3-p.y/shape.y), k=abs(fract(p.y/7.)-.5)*7.;
    d=min(d,max(k-.22,abs(local.x)-3.2*(1.-.6*p.y/shape.y)*step(.35,p.y/shape.y)));
    float lampAt=length(vec2(local.x,p.y-shape.y+1.2))-.9;
    if(min(d,lampAt)>.12) discard;
    c=lampAt<.12?vec3(1.5,.1,.08):murk(pos.x,pos.y)*.35+vec3(.003,.004,.007);
  }else if(kind==${LAMP}){
    // A street lamp with one arm: the only lights that stand in the open.
    vec2 q=vec2(local.x*(shape.w>.5?1.:-1.),p.y);
    float d=min(box2(q-vec2(-3.4,14.),vec2(.22,14.)),box2(q-vec2(-.6,28.),vec2(3.,.22))), bulb=box2(q-vec2(2.1,27.6),vec2(1.5,.4));
    if(min(d,bulb)>.1) discard;
    c=bulb<.1?vec3(2.1,1.35,.72):vec3(.012,.014,.02)+shop*.05*exp(-p.y*.12);
  }else if(kind==${CAR}){
    // Lamps at the two ends, a wet body on wheels and a cabin with dark glass.
    float along=local.x/shape.x*sign(pane.x)+.5, up=p.y/shape.y, x=(along-.5)*shape.x, aa=max(w.x,w.y);
    bool bus=shape.w>.86;
    if(!bus&&n.z<.5) discard;
    float wheel=length(vec2(abs(x)-.31*shape.x,p.y-1.15))-1.15;
    float shell=bus?box2(vec2(x,p.y-.55*shape.y),vec2(.5*shape.x-.8,.45*shape.y-.8))-.8
      :min(box2(vec2(x,p.y-2.2),vec2(.5*shape.x-.8,.7))-.8,box2(vec2(x+.8+.55*max(0.,p.y-2.6)*(x+.8>0.?1.:-.35),p.y-.72*shape.y),vec2(.24*shape.x-.4*max(0.,p.y-2.6),.27*shape.y-.6))-.6);
    if(min(shell,wheel)>.1) discard;
    if(n.z>.5){
      vec3 paint=mix(vec3(.05,.055,.075),vec3(.24,.03,.035),step(.88,fract(shape.w*7.)));
      c=paint*light*(1.5+1.3*smoothstep(.2,.62,up))+murk(pos.x,0.)*.1;
      // The shoulder catches the shop windows behind the camera's side of the street.
      c+=vec3(.05,.045,.06)*band(p.y,2.7,3.,aa)*(bus?0.:1.);
      vec3 pane2=vec3(.006,.009,.018)+murk(pos.x,40.)*.5*smoothstep(.55,1.,up);
      if(bus){
        float seat=abs(fract(x/4.1)-.5)*4.1, row=band(up,.42,.8,w.y/shape.y)*step(abs(x),.5*shape.x-1.2);
        float head2=length(vec2(seat-.9,p.y-.5*shape.y))-.75;
        c=mix(c,vec3(.42,.32,.18)*(1.-.75*fade(0.,aa,head2)*step(.45,hash(vec2(floor(x/4.1),shape.w*9.)))),row*(1.-.8*fade(.12,.12+aa,abs(seat-2.05))));
      }else{
        float glass=box2(vec2(x+.8+.55*max(0.,p.y-2.6)*(x+.8>0.?1.:-.35),p.y-.76*shape.y),vec2(.24*shape.x-.9-.4*max(0.,p.y-2.6),.15*shape.y));
        c=mix(c,pane2,fade(-aa,aa,glass)*(1.-fade(.16,.16+aa,abs(x+.9))));
      }
      c+=vec3(1.,.9,.72)*2.6*smoothstep(.94,.975,along)*band(up,.3,.47,w.y/shape.y);
      c+=vec3(1.5,.05,.03)*fade(.025,.06,along)*band(up,.32,.5,w.y/shape.y);
      if(shape.w<.24 && up>.9 && abs(along-.46)<.08) c=vec3(1.3,.85,.4);
      c=mix(c,vec3(.004,.005,.008)+vec3(.05,.05,.07)*fade(.4,.4+aa,wheel+1.15),fade(0.,aa,wheel));
    }else c=vec3(.02,.024,.034)+murk(pos.x,0.)*.3*max(0.,n.y);
    if(abs(n.x)>.5) c=(n.x*pane.x>0.?vec3(2.4,2.1,1.7):vec3(1.3,.05,.03))*band(up,.26,.46,.1)*step(.2,abs(local.z)/shape.z);
  }else if(kind==${WALKER}){
    vec2 q=vec2(local.x,p.y);
    vec2 d=walker(q,shape.w);
    if(d.x>.5*w.x) discard;
    // Dark against the lit street; the wet dome takes the avenue's colour on its right.
    vec3 cloth=d.y>.5?mix(vec3(.05,.06,.085),mix(vec3(.05,.11,.26),vec3(.2,.17,.32),step(.6,fract(shape.w*.37))),step(.4,fract(shape.w*.71))):vec3(.02,.022,.03);
    c=cloth*(light*2.2+vec3(.05,.07,.12));
    c+=(rose*.12*keyed(vec3(1.,.3,0.))*smoothstep(-.4,1.2,q.x)+vec3(.014,.016,.034))*smoothstep(-.55,.05,d.x);
  }else if(kind==${TREE}){
    // A trunk, boughs and nine clumps of leaves over a lamp at its foot. cells:
    // blossom, hedge, strength of the lamp.
    vec2 u=vec2(local.x/shape.x*2.,p.y/shape.y), clump=vec2(0.);
    float seed=shape.w, d=9., low=cells.y, flower=step(.5,cells.x);
    if(low>1.5){
      // Leaves that hang over the parapet in strands of uneven length.
      float leaf=.55*noise(p*1.1+seed*7.)+.45*noise(p.yx*2.3+seed), long2=(.35+.65*noise(vec2(p.x*.62+seed*5.,1.)))*fade(.5,1.,abs(u.x));
      if(1.-u.y>long2||leaf<.36+.3*(1.-u.y)) discard;
      show(vec3(.085,.17,.045)*(light*1.2+vec3(1.,.74,.26)*cells.z*.9*leaf*u.y)*(.5+leaf),1.);return;
    }
    if(low>.5){
      // A clipped hedge, a spot in it every few steps.
      float leaf=.6*noise(p*.7+seed*7.)+.4*noise(p.yx*1.9+seed);
      if(u.y>.62+.7*(leaf-.4)) discard;
      float spot=exp(-sq((fract(local.x/13.+seed*.37)-.5)*3.4))*exp(-1.1*u.y);
      c=vec3(.14,.24,.045)*(light+vec3(1.,.74,.26)*cells.z*spot*(.2+3.4*leaf*leaf));
      show(c,1.);return;
    }
    for(int i=0;i<9;i++){
      float k=float(i), ring=k<5.?1.:0., t=k<5.?k/4.-.5:(k-5.)/3.-.5, r=.25+.13*hash(vec2(seed+k,5.));
      vec2 at=vec2(t*mix(.85,1.32,ring)+.16*(hash(vec2(seed,k))-.5),mix(.8,.57,ring)-.42*t*t+.09*(hash(vec2(k+1.,seed+3.))-.5));
      vec2 o=(u-at)/vec2(r*1.02,r*.7);
      float e=length(o)-1.;
      if(e<d){d=e;clump=o;}
    }
    vec2 g=mat2(.8,.6,-.6,.8)*p;
    float leaf=.4*noise(g*.5+seed*7.)+.35*noise(p.yx*1.03+seed)+.25*noise(g*2.3+seed), open=d*.7+1.15*(leaf-.44);
    float wave=.05*sin(u.y*8.+seed), bough=abs(u.x-wave)-.03-.035*exp(-u.y*9.);
    bough=min(bough,max(min(abs(u.x-wave-(u.y-.24)*.95),abs(u.x-wave+(u.y-.3)*1.1))-.02,.25-u.y));
    bough=min(bough,max(min(abs(u.x-wave-(u.y-.36)*.45),abs(u.x-wave+(u.y-.34)*.5))-.016,.34-u.y));
    bough=max(bough,u.y-.74);
    if(open>0.&&bough>0.) discard;
    // The lamp reaches the underside and the heart of the crown; the outside
    // stays dark and only takes the colour of the sky.
    vec2 from=u-vec2(0.,.2);
    float reach=exp(-2.5*dot(from,from)), under=clamp(.62-.55*clump.y,0.,1.3);
    vec3 green=mix(vec3(.115,.2,.045),vec3(.075,.17,.06),hash(vec2(seed,8.))), petal=mix(vec3(.4,.035,.2),vec3(.95,.34,.6),smoothstep(.4,.74,leaf));
    vec3 lampAt=mix(vec3(1.,.8,.24),vec3(1.,.62,.62),flower)*cells.z;
    if(open<=0.){
      c=mix(green,petal,flower)*(light*(1.15+.5*clump.y)+lampAt*reach*under*(.1+mix(6.5,2.3,flower)*leaf*leaf*leaf*2.)+rose*.6*keyed(vec3(1.,.2,0.))*smoothstep(-.6,.9,clump.x));
      // Fairy lights in the blossom.
      c+=vec3(1.,.66,.5)*flower*cells.z*.7*smoothstep(.74,.9,noise(g.yx*.9+seed*3.));
      // Boughs show through where the leaves are thin.
      if(bough<0.&&open>-.16) c=mix(c,vec3(.3,.17,.075)*lampAt*reach*1.6,.6);
    }else c=vec3(.3,.18,.09)*(light*.5+lampAt*(1.5*exp(-u.y*2.6)))*(.7+.5*noise(vec2(p.x*2.,p.y*.4)));
  }else if(kind==${UMBRELLA}){
    // Left open over a lantern, its stick against the frame. s runs up the
    // stick from the ground, t across it. The wind only just moves it.
    float lean=.42+.016*sin(traffic*1.1)+.007*sin(traffic*2.7);
    vec2 up=vec2(sin(lean),cos(lean)), q=vec2(local.x,p.y), r=q-vec2(-6.5,.9);
    float s=dot(r,up), t=dot(r,vec2(up.y,-up.x)), th=asin(clamp(t/6.2,-1.,1.)), rib=abs(sin(4.*th));
    float dome=max(s-11.4-4.2*cos(th),11.4+.55*rib-s); dome=max(dome,abs(t)-6.2);
    float stick=min(max(abs(t)-.17,max(-s,s-16.7)),max(abs(length(vec2(t+.75,s))-.75)-.17,s));
    if(min(dome,stick)>.5*w.x) discard;
    c=vec3(.16,.085,.05)*(light+shop*.7*exp(-.3*abs(p.y-6.)));
    if(dome<.5*w.x){
      // The lantern shines through the cloth, less towards the far rim and along the ribs.
      float near=exp(-.06*dot(q-vec2(.6,9.4),q-vec2(.6,9.4))), seam=1.-.5*fade(.05,.32,rib)*min(1.,.4/w.x);
      c=vec3(.5,.012,.022)*light*1.6+mix(vec3(1.,.05,.03),vec3(1.,.15,.04),near)*(.13+1.55*near)*seam*(.86+.14*rib);
      c+=(rose*.16+vec3(.03,.035,.06))*smoothstep(-.7,.0,dome)*step(12.6,s);
    }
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
    // The last pass adds what is above the deep tone to the wet stone. The cards
    // of a row overlap and the nearest hides the others, so each one also
    // carries the light of the lanterns behind it.
    if(n.y<.5) discard;
    float foot=pos.x-local.x, shiver=noise(vec2(pos.x*.12,pos.z*.42));
    vec3 glow=vec3(0.);
    for(float i=0.;i<3.;i++){
      float z=cells.x-i*${ROW.step}., reach=pos.z-z;
      if(z<${ROW.from}.-1.||reach<0.) continue;
      float up=reach*(eye.y+1.)/max(1.,eye.z-pos.z), x=pos.x-foot-(eye.x-pos.x)*reach/max(1.,eye.z-pos.z);
      // cells.w: how many lanterns back the red umbrella leans, from 1.
      float kept=step(abs(cells.w-1.-i),.1);
      glow+=fade(80.,190.,reach)*shop*(2.4*exp(-sq((x+1.6*(shiver-.5))/(cells.y*(1.+.02*up))))*smoothstep(.5,2.6,up)*exp(-up*.085)*(1.-kept*smoothstep(7.,10.,up))*(.45+1.1*shiver)+.05*exp(-length(vec2(x,reach*.5))*.09));
      glow+=fade(80.,190.,reach)*vec3(1.,.04,.04)*kept*(1.3*exp(-sq((x+1.5+.35*(up-12.))/5.6)-sq((up-12.+.4*x)/3.6))*(.6+.8*shiver)+.05*exp(-length(vec2(x+2.,reach*.4-6.))*.09));
    }
    pixel=vec4(.5*sqrt(waterDeep+glow*cells.z),0.);return;
  }
  vec3 fw=.55*fwidth(pos);
  if(kind>=${SIGN} && n.z<.5) discard;
  bool side=abs(n.x)>.6;
  vec2 f=vec2(side?pos.z:pos.x,abs(n.y)>.75?pos.z:pos.y), w=max(vec2(.01),side?fw.zy:abs(n.y)>.75?fw.xz:fw.xy);
  // p: from the lower left corner of the box, y up. f: in the world, for grain.
  vec2 p=local.xy+.5*shape.xy;
  vec3 light=lightOn(n), c=vec3(.004,.006,.01), rock=bronze(f,.45);
  ${materials}
  show(c,1.);
}
`;
