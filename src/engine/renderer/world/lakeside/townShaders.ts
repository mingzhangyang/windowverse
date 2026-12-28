// Stone, roofs, gardens and lamps along the far shore, and the towers' own
// masonry. Everything that cuts its outline by discarding is in this program,
// so the window grids of ./shaders.ts keep their early depth test.
import { rooms } from "../homeShaders";
import { roomScale } from "../lights";
import {
  ARCADE, BALUSTRADE, BELFRY, CHAPEL, CREST, CYPRESS, DORMER, POST, RIVER, SALON, SLATE, SLOPE, STAIRS, STONE, TILE, TREE, URN, VILLA, WALL,
} from "./parts";
import { head } from "./shaders";
import { terrace, terraceMaterials } from "./terraceShaders";

const town = `
uniform vec2 homes; // first address and number of the blueprint's side windows
// How bright a home burns. Six in ten stay on, the others follow the show.
float level(float h){
  if(h>.35) return 1.;
  int i=int(homes.x+floor(fract(h*37.3)*homes.y));
  float a=round(255.*texelFetch(lamps,ivec2(i&255,i>>8),0).a);
  return a<128.?min(1.,a/${(roomScale * .7).toFixed(1)}):1.;
}
// An opening with a level or a round head. q from its middle, y up; negative inside.
float opening(vec2 q,vec2 h,float round){
  float up=q.y-h.y+h.x*round;
  float side=up>0.&&round>0.?length(vec2(q.x,up/round))-h.x:max(abs(q.x)-h.x,q.y-h.y);
  return max(side,-h.y-q.y);
}
vec3 pane0(vec2 e,float wide,float seed,float on){
  float a=hash(vec2(seed,3.1)), b=hash(vec2(seed,8.7));
  vec3 dark=vec3(.004,.009,.021)*(1.2+.9*e.y+a);
  if(on<=0.) return dark;
  // Heavy curtains leave the middle of the room; its lamp stands off to one side.
  vec3 c=home(vec2(e.x,-e.y),vec2(0.),a,b,amber)*(wide>9.?.3+.22*b:.95+.45*b);
  c*=1.-(wide>9.?.88:.55)*smoothstep(.2+.1*a,.33+.08*b,abs(e.x+.12*(b-.5)));
  return mix(dark,c,on);
}
// A window with its architrave, sill and bars, set into the wall c.
vec3 window(vec3 c,vec3 rock,vec3 light,vec2 q,vec2 h,float round,float seed,float on,vec2 w){
  float sd=opening(q,h,round), aa=max(w.x,w.y);
  if(sd>12.) return c;
  vec3 trim=rock*light*1.35;
  c=mix(c,trim,fade(-aa,aa,sd-1.4))*(1.-.45*fade(-aa,aa,abs(sd-1.8)-.4));
  float sill=max(abs(q.x)-h.x-1.8,abs(q.y+h.y+.6)-.7);
  c=mix(c,trim*1.25,fade(-aa,aa,sill));
  c+=(trim+.02)*amber*on*(1.1*exp(-max(0.,sd)*.6)+.35*exp(-max(0.,sd)*.12));
  vec3 g=pane0(q/(2.*h),h.x,seed,on);
  // Leaves and a transom light, deep in the reveal; wide ones have two posts.
  float bars=max(fade(.34-w.x,.34+w.x,h.x>9.?abs(abs(q.x)-h.x*.36)-.35:abs(q.x)),fade(.26-w.y,.26+w.y,abs(q.y-h.y*.34)));
  bars=max(bars,fade(.7,.9+aa,-sd));
  g*=1.-min(1.,.8/aa)*.9*bars;
  return mix(c,g,fade(-aa,aa,sd));
}
// The lit hall behind an arch: a chandelier, drapes, and tables laid for the
// evening. q from the middle of the threshold, y up; r radius, s spring.
vec3 dining(vec2 q,float r,float s,float seed,float on){
  vec2 u=vec2(q.x/r,q.y/(s+r));
  float a=hash(vec2(seed,1.7)), b=hash(vec2(seed,5.9)), px=.02+.7/r;
  vec3 c=amber*vec3(.95,.85,.8)*(.2+.85*exp(-5.*sq(u.y-.62)-1.1*u.x*u.x))*(.75+.5*noise(q*.3+seed*7.));
  c*=1.-.55*step(abs(u.x-(a-.5)*.9),.17)*step(u.y,.52);
  // Chandelier: a curve of candles under a dark stem.
  vec2 l=vec2(u.x-.16*(b-.5),u.y-.7);
  float candle=length(vec2((abs(fract(l.x*6.)-.5)-0.)/6.,l.y-.9*l.x*l.x));
  c+=vec3(4.2,2.1,.68)*fade(.012,.05,candle)*step(abs(l.x),.34)+amber*.8*exp(-dot(l,l)*13.);
  for(int i=0;i<2;i++){
    // A table, its cloth, a lamp on it, and who sits there.
    float k=float(i)*2.-1., x=u.x-k*(.4+.1*a), who=hash(vec2(seed,k+9.));
    vec2 t=vec2(x*r,q.y-7.6);
    c+=vec3(3.6,1.7,.5)*exp(-dot(t,t)*1.1)+amber*.5*exp(-dot(t,t)*.09);
    c=mix(c,vec3(.95,.55,.26)*(.4+.6*fade(.0,.24,abs(x))),fade(-px,px,max(abs(x)-.2+.012*q.y,abs(q.y-3.6)-1.8)));
    float side=who>.5?1.:-1., y=q.y-7.4-who;
    float guest=min(length(vec2((x-side*.33)*r,y))-1.15,max(abs(x-side*.35)*r-1.9,abs(q.y-3.2)-3.1));
    c*=1.-.86*fade(-.4,.5,guest);
  }
  // Drapes gathered to the sides, a palm in some of the arches.
  float hem=.98-.5*smoothstep(.2,.95,u.y)*(.7+.3*b), cloth=smoothstep(hem-.05,hem+.05,abs(u.x));
  c=mix(c,vec3(.17,.06,.018)*(.65+.5*sin(u.x*70.)),.85*cloth);
  vec2 f=q-vec2((a>.5?.74:-.74)*r,8.5);
  float palm=length(f*vec2(1.,.8))-5.4*(.45+.55*abs(sin(atan(f.y,f.x)*4.5+seed)));
  c=mix(c,vec3(.03,.034,.008),step(.62,b)*fade(-.5,.5,palm)*.92);
  // Glazing: two posts, a transom at the spring and rays above it.
  float post=fade(.02,px+.03,abs(abs(u.x)-.42));
  float ray=q.y>s?fade(.05,.12+px,abs(sin(atan(q.y-s,q.x)*3.)))*step(.3,length(vec2(q.x,q.y-s))/r):post;
  c*=1.-.85*max(ray,fade(.35,.8,abs(q.y-s)));
  return c*on;
}
// A row of arches in a wall. p from its lower left corner.
vec3 arches(vec3 c,vec3 rock,vec3 light,vec2 p,float count,float r,float s,float seed,vec2 w){
  float W=shape.x/count, id=floor(p.x/W), aa=max(w.x,w.y);
  vec2 q=vec2(p.x-(id+.5)*W,p.y);
  float sd=max(q.y>s?length(vec2(q.x,q.y-s))-r:abs(q.x)-r,-q.y);
  // Voussoirs, impost blocks and a keystone.
  float wedge=q.y>s?joints(atan(q.y-s,q.x),.2618,.02):joints(q.y,4.2,.12);
  vec3 ring=rock*light*1.42*(1.-.4*wedge);
  c=mix(c,ring,fade(-aa,aa,sd-2.6));
  c*=1.-.38*fade(-aa,aa,abs(sd-3.1)-.3);
  c=mix(c,ring*1.25,fade(-aa,aa,max(abs(q.x)-1.5-.06*(q.y-s),abs(q.y-s-r-1.7)-2.4)));
  c=mix(c,ring*1.2,fade(-aa,aa,max(abs(abs(q.x)-r-1.6)-2.4,abs(q.y-s)-.8)));
  c+=rock*amber*(.34*exp(-max(0.,sd)*.3)+.03);
  // Lanterns on the piers between them.
  vec2 l=vec2(.5*W-abs(q.x),q.y-s-1.);
  c+=rock*amber*.8/(1.+.1*dot(l,l));
  c=mix(c,vec3(3.,1.35,.4),fade(.5,.9+aa,length(l*vec2(1.2,.8))));
  float on=level(hash(vec2(id+3.,seed)));
  if(sd<aa) c=mix(c,dining(q,r,s,seed+id*3.7,.3+.7*on)*(.45+.55*smoothstep(0.,1.6,-sd)),fade(-aa,aa,sd));
  return c;
}
// Dressed blocks and field stone: how much lighter or darker than the rock.
float ashlar(vec2 p,vec2 block){
  float row=floor(p.y/block.y);
  vec2 t=vec2(p.x+.5*block.x*mod(row,2.),p.y);
  return (.84+.3*hash(vec2(floor(t.x/block.x),row)))*(1.-.5*seam(t,block,.14));
}
float rubble(vec2 p){
  vec2 t=p+1.6*vec2(noise(p*.21),noise(p*.21+7.));
  float row=floor(t.y/2.9), shift=hash(vec2(row,4.))*7.;
  float wide=3.8+2.6*hash(vec2(row,9.)), k=hash(vec2(floor((t.x+shift)/wide),row));
  return (.58+.6*k)*(1.-.5*max(joints(t.y,2.9,.2),joints(t.x+shift,wide,.2)));
}
// Leaves in tufts, lit from the upper right. x: how full the crown is here, y: its light.
vec2 tufts(vec2 p,float s){
  vec2 q=p/s, d=vec2(.22,.3);
  float a=noise(q*1.5+3.), b=noise(q*4.3);
  return vec2(noise(q*.47)*.4+a*.34+b*.26,clamp((a-noise((q+d)*1.5+3.)+.8*(b-noise((q+d*.5)*4.3)))*1.25+.38,0.,1.));
}
vec3 greens(vec2 p,vec2 t,float bloom,float s){
  vec3 c=mix(vec3(.0009,.0026,.0032),vec3(.0125,.0245,.019),t.y*(.15+1.2*t.x));
  c+=vec3(.012,.021,.03)*pow(t.y,5.);
  c+=amber*vec3(.17,.24,.13)*exp(-max(0.,pos.y)*.02)*t.y*t.y;
  if(bloom>0.){
    // Bougainvillea in drifts of small bracts.
    float drift=noise(p*.075/s+9.)*.55+noise(p*.24/s)*.45, k=noise(p*.83/s+5.);
    float spray2=noise(p*1.05/s+17.)*.6+.4*noise(p*2.1/s);
    vec3 tint=1.25*mix(vec3(.27,.1,.2),vec3(.22,.14,.31),noise(p*.05+2.))*(.22+1.2*t.y)*(.35+.95*k);
    tint+=vec3(.13,.075,.11)*pow(t.y,3.);
    c=mix(c,tint*(.62+.5*exp(-pos.y*.02)),smoothstep(.74-.4*bloom,.9-.36*bloom,drift)*smoothstep(.42,.6,spray2));
  }
  return c;
}
vec3 slates(vec2 p,vec2 tile,vec3 tone){
  float row=floor(p.y/tile.y);
  float x=p.x+.5*tile.x*mod(row,2.);
  return tone*(.6+.7*hash(vec2(floor(x/tile.x),row)))*(1.-.45*joints(p.y,tile.y,.1*tile.y))*(1.-.25*joints(x,tile.x,.1));
}
float ironwork(vec2 q,float h,vec2 w){
  // A balcony rail: uprights, two bars and a row of rings.
  float d=min(abs(q.y-h+.35)-.35,abs(q.y-.5)-.3);
  d=min(d,abs(abs(fract(q.x/1.9)-.5)*1.9-.95)-.16);
  vec2 c=vec2(abs(fract(q.x/3.8)-.5)*3.8-0.,q.y-h*.56);
  d=min(d,abs(length(c)-1.15)-.16);
  float aa=max(w.x,w.y);
  return (q.y>h||q.y<0.)?0.:mix(fade(-aa,aa,d),.7,smoothstep(.12,.5,aa));
}
`;

const materials = ` if(kind==${STONE}){
    c=rock*light;
    float edge=min(shape.x*.5-abs(local.x),9.), high=p.y;
    if(shape.w<1.9) c*=shape.w*(.82+.18*smoothstep(0.,.8,edge))*(shape.y<4.?.78+.5*smoothstep(-.1,.3,local.y/shape.y):1.);
    else if(shape.w<2.5 && n.z>.5){
      // A giant pilaster: sunk panels between raised borders, a base, a capital.
      float x=abs(local.x), half2=shape.x*.5, down=shape.y-high;
      c=rock*ashlar(f,vec2(40.,12.))*light*1.04;
      float sunk=band(x,half2*.2,half2*.62,w.x)*smoothstep(9.,11.,high)*smoothstep(22.,24.,down);
      c*=1.-.5*sunk;
      c*=1.+.85*band(x,half2*.62,half2*.62+.9,w.x)*(.4+.6*step(0.,local.x))-.45*band(x,half2*.84,half2*.84+.8,w.x)+.5*band(x,half2-.9,half2,w.x);
      float cap=band(down,4.,19.,w.y);
      c*=1.+cap*(.28*cos(f.x*2.9)*step(9.,down)+.2-.45*joints(down,5.,.35));
      c*=1.+.35*fade(3.,4.,high)-.35*band(high,4.,5.,w.y)+.3*fade(1.5,2.6,abs(down-1.8));
    }else if(shape.w<3.5 && n.z>.5){
      // Frieze: garlands between consoles, dentils under the cornice.
      float bay=abs(fract(f.x/13.+.5)-.5)*13., down=shape.y-high;
      float console=fade(1.1,1.5,bay)*step(3.4,down);
      float swag=down-7.2-1.7*cos((bay-6.5)*.62);
      c*=.7+.55*console+.3*fade(.4,1.5,abs(swag))*(1.-console);
      c*=1.-.42*step(.5,fract(f.x/2.2))*band(down,1.,3.,w.y)*min(1.,.9/w.x);
      c*=1.+.35*fade(.3,1.,abs(high-1.))-.3*fade(.2,.7,abs(high-2.3));
    }else c=rock*ashlar(f,vec2(5.,2.6))*light*.72;
  }else if(kind==${SLATE} || kind==${TILE}){
    vec2 s=vec2(f.x,p.y*(kind==${SLATE}?1.:2.2));
    bool villa=kind==${TILE};
    c=slates(s,villa?vec2(3.4,3.6):vec2(2.9,2.3),villa?vec3(.075,.1,.13):vec3(.052,.086,.13))*light*(.9+.3*n.y)*shape.w;
    if(villa) c*=.4+1.3*sq(sq(sin(f.x*.92)));
    // Moonlight runs along the hips and the leaded ridges.
    float t=p.y/shape.y, hip=.5*shape.x*(1.-cells.x*t)-abs(local.x);
    if(n.z>.4){
      c*=.72+.4*t+.22*local.x/shape.x;
      c+=vec3(.06,.082,.128)*(.3+.7*step(0.,local.x))*fade(.5,1.1+w.x,hip)*min(1.,1.1/w.x);
      c+=vec3(.07,.096,.145)*fade(.5,1.4+w.y,shape.y-p.y);
    }
    // A little snow light where the slope leans back.
    c+=vec3(.02,.029,.046)*smoothstep(.45,.8,noise(f*vec2(.1,.3)+3.)*.6+.4*noise(f*1.3))*smoothstep(.2,.8,n.y)*t;
  }else if(kind==${SALON}){
    float W=shape.x/cells.x, S=shape.y/shape.w;
    vec2 id=floor(p/vec2(W,S)), q=p-(id+vec2(.5,0.))*vec2(W,S);
    bool lone=cells.x<1.5, mid=!lone&&id.x==1.;
    float seed=cells.y+id.x*3.1+id.y*7.7, top=shape.w-1.-id.y;
    float hw=lone?7.4:mid?W*.27:W*.36, foot=lone?3.:1.6, tall=S*(lone?.8:.86)-foot;
    float round=!lone&&top<.5?(mid?1.:.35):0.;
    c=rock*ashlar(f,vec2(11.,5.5))*light;
    if(!lone){
      // Attached columns between the bays.
      float col=.5*W-abs(q.x);
      c*=1.+.32*fade(2.,2.6,col)*(.4+.9*sin(clamp((p.x-floor(p.x/W+.5)*W)/2.4,-1.,1.)*1.2+.6))-.3*band(col,2.4,3.4,w.x);
      c*=1.+.35*band(q.y,S-2.,S-.8,w.y);
    }
    float h=hash(vec2(seed,2.3)), on=(mid?step(.55,h):lone?step(.1,h):step(.16,h))*level(fract(h*7.7));
    c=window(c,rock,light,q-vec2(0.,foot+.5*tall),vec2(hw,.5*tall),round,seed,on,w);
    // Balcony: a slab on brackets and its rail, black against the lit room.
    float reach=hw+(lone?3.4:3.), rail=.27*S;
    if(abs(q.x)<reach+w.x){
      float a=band(q.x,-reach,reach,w.x);
      c=mix(c,vec3(.0026,.004,.007)+amber*.01*on,.96*a*ironwork(vec2(q.x,q.y-1.2),rail,w));
      c=mix(c,rock*light*1.35,a*band(q.y,-.2,1.2,w.y));
    }
    c*=1.-.45*band(q.y,S-1.4,S-.2,w.y);
  }else if(kind==${ARCADE}){
    c=rock*ashlar(f,vec2(12.,5.))*light;
    // Entablature with dentils; flat pilasters between the arches.
    float W=shape.x/shape.w, post=abs(fract(p.x/W+.5)-.5)*W, down=shape.y-p.y;
    c*=1.+.3*fade(3.6,4.2,post)*step(7.,down)-.42*band(post,4.2,5.4,w.x)*step(7.,down);
    c*=1.+.3*band(down,2.,4.,w.y)-.4*band(down,4.,6.8,w.y)*(.4+.6*step(.5,fract(f.x/2.4)));
    c=arches(c,rock,light,p,shape.w,15.6,20.,cells.x,w);
    c*=.6+.4*smoothstep(0.,2.5,p.y);
  }else if(kind==${WALL}){
    bool quay=shape.w==5.;
    c=(shape.w==77.?rock*ashlar(f,vec2(9.,4.6)):rock*rubble(f))*light*(quay?1.:.82);
    if(quay){
      // The quay face, wet at the foot, warm under the coping.
      c=(rock*ashlar(f,vec2(16.,3.2))*light*.62+rock*amber*.05*fade(0.,6.,-pos.y))*mix(.22,1.,smoothstep(-7.,-3.5,pos.y+1.5*noise(f*vec2(.2,1.))));
    }else if(n.z>.5 && cells.x>0.) c=arches(c,rock,light,p,cells.x,cells.y,cells.z,shape.w,w);
    if(!quay && shape.w!=77.){
      // Creepers hang over the edge.
      float down=shape.y-p.y, hang=11.*smoothstep(.42,.8,noise(vec2(f.x*.06,shape.w)))*(.4+.9*noise(vec2(f.x*.5,2.)));
      if(down<hang+1.) c=mix(c,greens(f,tufts(f,2.6),.35,1.),fade(-.8,.8,down-hang));
    }
  }else if(kind==${VILLA}){
    c=rock*mix(rubble(f)*1.2,1.,.6+.25*sin(shape.w*9.))*(.5+noise(f*.17+shape.w))*(light*1.45+amber*vec3(.2,.29,.5)*(.55+.8*exp(-p.y*.06)));
    float wide=abs(n.x)>.6?shape.z:shape.x, along=abs(n.x)>.6?local.z:local.x;
    vec2 count=abs(n.x)>.6?vec2(max(1.,cells.x-1.),cells.y):cells.xy, pitch=vec2(wide,shape.y)/count;
    vec2 g=vec2(along+.5*wide,p.y), id=floor(g/pitch), q=g-(id+.5)*pitch;
    float h=hash(id+shape.w*3.3+n.x), k=min(1.2,min(pitch.x/16.,pitch.y/23.));
    vec2 size=cells.z>.5?vec2(5.8,9.6)*k:vec2(3.1,5.4)*k;
    bool big=cells.z<.5 && h>.86 && id.y<.5;
    float on=step(1.-cells.w,fract(h*5.3))*level(fract(h*11.));
    // Shutters folded back beside the smaller ones.
    if(cells.z<.5){
      float leaf=max(abs(abs(q.x)-size.x-2.4*k)-1.9*k,abs(q.y-.3)-size.y);
      c=mix(c,vec3(.045,.055,.06)*light*(1.-.4*joints(q.y,1.5,.3)),step(.3,fract(h*3.))*fade(-w.x,w.x,leaf));
    }
    c=window(c,rock,light,q-vec2(0.,cells.z>.5?-.06*pitch.y:.3),size,cells.z>.5||big?1.:0.,h*71.,on,w);
    c*=1.-.4*fade(0.,3.,shape.y-p.y);
    // Lamplight gathers at the foot of the wall, ivy in one corner.
    c+=rock*amber*.1*exp(-p.y*.12);
    float ivy=noise(f*.12+shape.w)+.35*noise(f*.6)-.012*p.y-.02*(.5*wide+along*sign(sin(shape.w*5.)));
    if(ivy>.62) c=mix(c,greens(f,tufts(f,2.4),.0,1.),smoothstep(.62,.72,ivy));
  }else if(kind==${DORMER}){
    // An attic window under a shaped gable; the middle one sits on the cornice
    // with a cartouche below it.
    bool main2=shape.w>.5;
    float s=shape.y/(main2?45.:28.);
    vec2 q=vec2(local.x,p.y)/s;
    float wide=main2?10.:6., top=main2?29.:16.5, foot=main2?7.:0.;
    float body=max(abs(q.x)-wide,max(q.y-top,foot-q.y));
    vec2 cap=(q-vec2(0.,top))/(main2?vec2(13.2,9.):vec2(8.,5.4));
    float gable=max((length(cap)-1.)*(main2?9.:5.4),top-1.4-q.y);
    float wing=min(length(vec2(abs(q.x)-wide-1.6,q.y-foot-2.6))-3.4,max(abs(q.x)-wide-1.-3.*fade(foot+2.,foot+12.,q.y),max(foot-q.y,q.y-foot-13.)));
    float sd=min(min(body,gable),main2?wing:body);
    if(main2) sd=min(sd,length((q-vec2(0.,5.))*vec2(.8,1.))-5.4);
    if(sd>0.) discard;
    c=rock*light*1.3;
    c*=1.-.42*fade(.2,.7,abs(gable+1.5))*step(top-1.4,q.y);
    c*=1.-.35*fade(.2,.6,abs(sd+.9));
    if(main2) c*=1.-.5*fade(.3,.9,abs(length((q-vec2(0.,4.6))*vec2(.85,1.))-3.));
    float h=hash(vec2(cells.x,floor(pos.x*.1)));
    vec2 size=main2?vec2(5.6,8.6):vec2(3.2,5.4);
    c=window(c,rock,light,q-vec2(0.,main2?20.4:9.6),size,1.,h*50.+cells.x,main2?1.:level(h)*step(.14,h),w/s);
  }else if(kind==${CREST} || kind==${BALUSTRADE}){
    float a;
    if(kind==${BALUSTRADE}) a=ironwork(p,shape.y,w);
    else {
      float x=abs(fract(local.x/3.+.5)-.5)*3.;
      float d=min(min(abs(p.y-.5)-.35,abs(p.y-3.5)-.22),max(x-.2,p.y-4.1));
      d=min(d,min(abs(length(vec2(x-1.5,p.y-2.))-1.)-.17,max(abs(length(vec2(x,p.y-4.7))-.65)-.2,0.)));
      a=fade(-w.x,w.x,d)*min(1.,.7/w.x+.3);
    }
    if(a<.5) discard;
    c=kind==${CREST}?vec3(.045,.066,.105)*(.7+.6*p.y/shape.y):vec3(.006,.008,.013);
  }else if(kind==${TREE}){
    vec2 e=local.xy/shape.xy*2., q=f+shape.w*31.;
    float s=clamp(shape.y/34.,.8,2.6);
    vec2 t=tufts(q,5.*s);
    float cut=length(e*vec2(1.,e.y<0.?.86:1.))+.7*(.5-t.x)+.22*(noise(q*.8/s)-.5)+.7*(noise(q*.055)-.5);
    if(cut>.9) discard;
    c=greens(q,t,cells.x,s)*(.35+.65*smoothstep(-1.,.5,e.y+.3*e.x))*(1.+1.1*smoothstep(.55,.9,cut)*smoothstep(-.2,.6,e.x+e.y));
  }else if(kind==${CYPRESS}){
    float t=p.y/shape.y, half2=.5*shape.x*min(1.,sqrt(t*7.+.1))*pow(max(0.,1.-t),.62);
    float jag=noise(vec2(f.y*.55,shape.w))*.5+noise(vec2(f.y*1.7,shape.w+4.+sign(local.x)))*.5;
    half2*=.74+.42*jag;
    if(abs(local.x)>half2) discard;
    float x=local.x/half2, lean=noise(vec2(f.x*1.1+.3*f.y,f.y*.32));
    c=vec3(.0011,.0036,.0064)*(.6+1.1*lean)+vec3(.0062,.0135,.02)*smoothstep(.1,1.,x)*lean*(1.2+x);
    c+=amber*vec3(.07,.09,.06)*exp(-p.y*.09)*exp(-pos.y*.012)*lean;
  }else if(kind==${SLOPE}){
    float t=clamp(local.x/shape.x+.5,0.,.9999)*3., i=floor(t), u=t-i;
    float a=i<.5?cells.x:i<1.5?cells.y:cells.z, b=i<.5?cells.y:i<1.5?cells.z:cells.w;
    float line=mix(a,b,u*u*(3.-2.*u))*shape.y;
    vec2 q=f+shape.w*17.;
    line+=15.*noise(vec2(q.x*.021,1.))+8.*noise(vec2(q.x*.075,2.))-16.;
    if(line-p.y<9.) line+=4.5*noise(vec2(q.x*.27,3.))+1.6*noise(vec2(q.x*.9,4.));
    if(p.y>line) discard;
    vec2 k=tufts(q,8.);
    float under=line-p.y;
    c=greens(q,k,.0,1.)*mix(.75,.42,smoothstep(0.,60.,under));
    c+=vec3(.009,.017,.027)*exp(-under*.16);
  }else if(kind==${POST}){
    // A street lamp: iron post, a bracket and a glass globe.
    float s=shape.y/30.;
    vec2 q=vec2(local.x,p.y-shape.y)/s;
    float globe=length(vec2(q.x,q.y+2.6))-1.9;
    float iron=min(max(abs(q.x)-.42-.5*fade(1.,5.,p.y),q.y+4.),max(abs(q.x)-1.4,abs(q.y+4.6)-.34));
    if(min(globe,iron)>.14) discard;
    c=globe<iron?vec3(7.,3.3,1.05)*(.6+.4*smoothstep(0.,-1.9,globe)):vec3(.007,.008,.011)+amber*.09*exp(q.y*.2);
  }else if(kind==${STAIRS}){
    // Two flights with a landing between them, up to the right or the left.
    float v=p.y/shape.y;
    float mid2=(mix(-.27,.02,smoothstep(0.,.45,v))+.26*smoothstep(.45,1.,v))*shape.w*shape.x;
    float half2=shape.x*mix(.2,.09,v), d=abs(local.x-mid2)-half2;
    if(d>2.2) discard;
    float lampAt=.35+2.1*exp(-sq((v-.42)*4.5))+.7*exp(-sq((v-.95)*6.));
    c=rock*(light+amber*.3*lampAt);
    c*=d>0.?.8+.6*smoothstep(1.,2.,d):.5+.55*smoothstep(.2,.7,fract(p.y/mix(2.7,1.9,v)))*(1.-.4*fade(0.,1.5,-d));
  }else if(kind==${URN}){
    // Flowers in a stone tub, between the arcades.
    vec2 q=vec2(local.x,p.y);
    float tub=max(abs(q.x)-2.1-.12*q.y,q.y-4.4), crown=length((q-vec2(0.,8.6))*vec2(1.2,1.))-5.2+3.*(noise(f*1.1+shape.w)-.5);
    if(min(tub,crown)>0.) discard;
    c=crown<0.?greens(f+shape.w*9.,tufts(f+shape.w*9.,1.8),cells.x,.8)*1.9:rock*(light+amber*.25);
  }else if(kind==${BELFRY}){
    float u=local.x/shape.x*2.16, v=p.y/shape.y, s=shape.y/254.;
    // Radius from the ground to the point of the spire.
    float R=v<.44?.7-.06*v:v<.485?mix(.68,.86,smoothstep(.44,.462,v)):v<.6?.73:v<.622?.82:.9*pow(1.-(v-.622)/.36,1.02);
    float tip=length(vec2(local.x,p.y-shape.y+3.*s))-2.6*s;
    if(abs(u)>max(R,.028*step(v,.99)) && tip>0.) discard;
    float x=clamp(u/max(R,.01),-1.,1.), arc=asin(x)+.12;
    vec3 m=vec3(x,.0,sqrt(1.-x*x));
    vec3 l=lightOn(m);
    vec2 g=vec2(arc*26.,p.y);
    c=stone(g)*ashlar(g,vec2(8.,4.))*(l*1.3+amber*(.1+.75*exp(-sq((v-.5)*13.))));
    if(v>.622){
      c=slates(vec2(arc*34.,p.y),vec2(3.6,3.6),vec3(.085,.1,.145))*lightOn(normalize(m+vec3(0.,.35,0.)));
      c+=vec3(.026,.037,.06)*smoothstep(.5,1.,x);
    }else if(v>.485 && v<.6){
      // The open bell stage, lit from within.
      float a=(fract(arc/.86+.5)-.5)*.86*.7*shape.x*.5, y=(v-.545)*shape.y;
      float sd=opening(vec2(a,y),vec2(8.4*s,12.4*s),1.);
      c=mix(c+stone(g)*amber*.7*exp(-max(0.,sd)*.4),mix(vec3(.8,.31,.08),vec3(3.2,1.5,.48),exp(-sq(length(vec2(a,y-2.*s))/(4.6*s)))),fade(-.6,.6,sd));
    }else if(v>.44 && v<.485){
      c*=1.2-.55*step(.5,fract(arc*9.))*step(v,.475);
    }else{
      float story=p.y/(shape.y*.145), k=floor(story);
      vec2 q=vec2((arc-.12+.42*mod(k,2.)-.1)*25.*s,(fract(story)-.5)*shape.y*.145);
      float sd=opening(q,vec2(3.3,6.2)*s,1.);
      c=mix(c*(1.-.3*fade(.2,.7,abs(sd-1.2))),k<1.5?vec3(1.7,.72,.2):k<2.5?vec3(.7,.3,.09):vec3(.006,.01,.02),fade(-.5,.5,sd));
      c+=stone(g)*amber*.9*exp(-p.y*.055);
    }
    c*=1.-.5*fade(.0,.012,abs(v-.612));
    if(tip<0.) c=vec3(6.5,.42,.3);
  }else if(kind==${CHAPEL}){
    vec2 q=vec2(local.x/shape.x*48.,p.y/shape.y*72.);
    float dome=length(q-vec2(0.,41.))-10.5, lantern=max(abs(q.x)-2.2,abs(q.y-54.)-4.), spike=max(abs(q.x)-.55,abs(q.y-62.)-8.);
    float drum=max(abs(q.x)-9.6,abs(q.y-36.)-6.), body=max(abs(q.x)-19.,q.y-27.), gable=max(abs(q.x)*.45+q.y-35.,27.-q.y);
    float sd=min(min(min(dome,lantern),min(spike,drum)),min(body,gable));
    if(sd>0.) discard;
    // Floodlit from below; a cornice under the dome and under the roof.
    c=rock*(light*1.5+amber*(.16+.95*exp(-q.y*.06)));
    c*=1.-.5*fade(.2,.9,abs(q.y-27.))-.35*fade(.2,.7,abs(q.y-41.));
    if(dome<0.&&q.y>42.) c=vec3(.09,.11,.15)*light*(1.5+.09*q.x);
    float a=mod(q.x+3.,6.)-3.;
    if(drum<0.&&q.y<41.) c=mix(c,vec3(1.9,.82,.24),fade(-.4,.4,opening(vec2(a,q.y-35.),vec2(1.1,3.2),1.)));
    if(q.y<27.){
      float b=mod(q.x+6.3,12.6)-6.3;
      c=mix(c,vec3(1.7,.68,.18)*(1.35-.04*q.y),fade(-.5,.5,opening(vec2(b,q.y-10.),vec2(2.4,7.5),1.)));
    }
    if(lantern<0.) c=vec3(1.9,.85,.28);
  }`;

export const shoreFS = head + `
uniform vec2 stage; // middle of the terrace, and how close its sides stand
float band(float x,float a,float b,float w){return clamp((min(b,x+w)-max(a,x-w))/(2.*w),0.,1.);}
` + rooms + town + terrace + `
void main(){
  if(kind==${RIVER}){pixel=vec4(.5*sqrt(waterDeep),0.);return;}
  vec3 fw=.55*fwidth(pos);
  if(kind>=${DORMER} && n.z<.5) discard;
  bool side=abs(n.x)>.6;
  vec2 f=vec2(side?pos.z:pos.x,abs(n.y)>.75?pos.z:pos.y), w=max(vec2(.01),side?fw.zy:abs(n.y)>.75?fw.xz:fw.xy);
  // p: from the lower left corner of the box, y up. f: in the world, for grain.
  vec2 p=local.xy+.5*shape.xy;
  vec3 light=lightOn(n), c=vec3(.004,.006,.01), rock=kind>=${TREE}&&kind<=${SLOPE}?c:stone(f);
  ${terraceMaterials} else${materials}
  show(c,pos.z>street.w-30.?.5:1.);
}
`;
