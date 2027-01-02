// The terrace in front: wet flagstones, cast iron, two lanterns, a bench and
// flowers, all within thirty steps of the camera.
import { BENCH, FLOWERS, LANTERN, PAVING, PILLAR, RAILING } from "./parts";

export const terrace = `
// Light of the two lanterns on a point of the terrace.
float lanterns(vec3 at){
  float x=abs(at.x-stage.x)-134.*stage.y;
  return 1./(1.+.0022*(x*x+sq(at.y-46.)+sq(at.z-street.w-8.)));
}
float scroll(vec2 q,float r,float turn){
  // A volute: an arm that winds inwards one and a half times.
  float l=length(q), a=atan(q.y,q.x*turn)/6.2832;
  float d=abs(fract(l/r*1.6-a)-.5)*r/1.6;
  return max(d,l-r);
}
// One panel of the balustrade, 29 wide, mirrored about its middle.
// The three rails are boxes of their own (./terrace.ts).
float panel(vec2 q){
  q.x=abs(q.x);
  q.y*=1.1;
  float d=max(abs(q.x-14.5)-.75,q.y-28.4);
  d=min(d,max(q.x-.36,abs(q.y-13.)-10.));
  if(q.y<3.||q.y>23.) return d;
  d=min(d,scroll(q-vec2(6.2,16.6),5.,1.)-.52);
  d=min(d,scroll(vec2(q.x-7.4,8.4-q.y),4.6,1.)-.52);
  d=min(d,scroll(q-vec2(11.6,11.8),2.5,-1.)-.46);
  d=min(d,length(q-vec2(0.,12.6))-1.5);
  d=min(d,abs(length(q-vec2(1.,19.6))-2.)-.32);
  return min(d,max(abs(q.x-11.2-.22*(q.y-18.))-.32,abs(q.y-19.)-4.));
}
// One end of the scarf over the back of the bench, hanging from the rail with
// the wind in it. p: across and down from the rail. xy: across (-1…1) and
// down the wool, z: outside it above 0.
vec3 tail(vec2 p,float lean,float len,float wide){
  float s=clamp(p.y/len,0.,1.2), air=sin(traffic*.8+lean*9.)+.5*sin(traffic*1.9+2.);
  float x=p.x-lean*p.y-1.35*s*s*air-.42*s*sin(p.y*.42-traffic*1.9)-.55*sin(s*4.4+lean*60.);
  // Gathered on the rail, wider towards the end; every fold hangs its own length.
  float h=wide*(.7+.34*smoothstep(.02,.75,s)+.045*sin(s*8.+lean*40.));
  p.y+=s*(.62*sin(x*1.15+lean*30.)+.4*sin(x*.47+lean*70.)-.05*x);
  float top=1.1*sq(x/h)+.4*sin(x*1.9+lean*20.);
  // The fringe: knotted strands of uneven length, a plain edge when far away.
  float strand=x/.95, k=hash(vec2(floor(strand),lean*50.));
  float end=len+(p.y>len?(1.7+.9*k)*step(abs(fract(strand+.2*(k-.5)*(p.y-len))-.5),mix(.28,.5,smoothstep(.2,.32,fwidth(x)))):0.);
  return vec3(x/h,p.y,max(abs(x)-h,max(top-p.y,p.y-end)));
}
// Thick ribbed wool, wine red with two pale stripes near the end.
vec3 wool(vec3 t,float len,float wide,float seed,vec3 light,float lamp,vec2 w){
  float x=t.x*wide, turn=t.x*(5.6-2.1*t.y/len)+seed+.9*sin(t.y*.19+seed);
  float rib=abs(fract(x/1.15)-.5)*2., near=fade(.16,.42,w.x);
  float knit=mix(.62,(1.-.75*rib*rib)*(.78+.3*step(.5,fract(t.y/.85+.55*rib))),near);
  vec3 dye=mix(vec3(.27,.021,.03),vec3(.4,.32,.245),max(band(t.y,len-7.,len-5.7,w.y),band(t.y,len-4.4,len-3.1,w.y)));
  // The nearer lantern warms the left of every fold, the moon edges the right.
  vec3 lit=light*(1.2+1.1*max(0.,sin(turn-.9))+1.6*fade(.6,3.4,t.y))+amber*vec3(1.,1.25,1.6)*lamp*(.42+.8*max(0.,sin(turn+1.1)));
  return dye*lit*(.26+.74*smoothstep(-1.,.75,sin(turn)))*(1.-.45*sq(sq(t.x)))*knit*1.5*(1.-.35*smoothstep(len-.4,len+.3,t.y));
}
float box2(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
// A spray of leaves: nearest first. x: depth of the leaf hit (0 none), y: its shade.
// None reaches more than .7 of a cell from its middle, so four cells are enough.
vec2 spray(vec2 p,float pitch,float seed){
  vec2 best=vec2(0.), base=floor(p/pitch-.5);
  for(int k=0;k<4;k++){
    vec2 id=base+vec2(k%2,k/2);
    float a=hash(id+seed), b=hash(id.yx+seed+5.);
    vec2 q=p-(id+.5+.6*(vec2(a,b)-.5))*pitch;
    float t=6.28*hash(id*1.7+seed*3.1+11.), s=sin(t), co=cos(t);
    q=vec2(co*q.x+s*q.y,-s*q.x+co*q.y)/pitch;
    float leaf=abs(q.y)-.34*(1.-sq(q.x/.7));
    if(abs(q.x)<.7 && leaf<0. && b>best.x) best=vec2(b,(.2+.8*b*b)*(.55+.6*smoothstep(-.7,.7,q.x)+.3*step(0.,q.y))*(1.-.35*fade(.0,.05,abs(q.y)))*(1.-.4*smoothstep(-.12,0.,leaf)));
  }
  return best;
}
// A bush in outline: a soft mound with sprays that reach out of it. Below 1 is inside.
float bush(vec2 q){
  vec2 e=(q-cells.x*37.)/shape.xy*2.;
  return 1.2*length(e*vec2(1.,e.y>0.?1.:.86))+1.3*(noise(q*.13)-.5)+.8*(noise(q*.36)-.5)+1.4*smoothstep(.7,1.,max(abs(e.x),abs(e.y)));
}
// Blossoms on a jittered grid; xy: place in the nearest one (−1…1), z: its number, 0 none.
vec3 blossom(vec2 p,float pitch,float r,float share,float seed){
  vec3 hit=vec3(0.); float front=0.;
  vec2 base=floor(p/pitch-.5);
  for(int k=0;k<4;k++){
    vec2 id=base+vec2(k%2,k/2);
    float a=hash(id+seed), b=hash(id.yx+seed+3.);
    if(a>share) continue;
    vec2 at=(id+.5+.55*(vec2(fract(a*13.),b)-.5))*pitch, q=(p-at)/(r*(.72+.4*fract(b*7.)));
    float edge=length(q)+.07*sin(atan(q.y,q.x)*5.+a*40.);
    if(edge<1. && b>front && bush(at)<.86){front=b;hit=vec3(q,.01+b);}
  }
  return hit;
}
`;

export const terraceMaterials = `if(kind==${PAVING}){
    vec2 t=vec2(pos.x+13.*mod(floor(pos.z/9.),2.),pos.z);
    float slab=hash(floor(t/vec2(26.,9.))), worn=noise(pos.xz*vec2(.16,.4)), fine=mix(.5,noise(pos.xz*1.9),fade(.3,.9,2.*fw.x));
    float x=abs(pos.x-stage.x)-134.*stage.y, z=pos.z-street.w;
    c=vec3(.05,.058,.078)*(.52+.5*slab)*(.35+.7*worn+.4*fine);
    // Rain has just gone: under the lanterns the stones hold long amber streaks.
    float damp=smoothstep(.15,.85,worn*.7+.4*noise(pos.xz*vec2(.7,.13)+4.));
    c+=amber*vec3(1.,1.02,.95)*lanterns(pos)*(.13+.26*slab*fine);
    c+=amber*vec3(1.,1.,.85)*damp*(1.35/(1.+sq(x*.07))+.09)*exp(-sq((z-20.)*.022))*(.3+.9*fine);
    c+=vec3(.014,.026,.05)*damp;
    c*=1.-.72*seam(t,vec2(26.,9.),.22);
    // Petals from the roses.
    vec2 q=pos.xz/vec2(3.4,2.6), id=floor(q);
    float k=hash(id+11.), near=exp(-sq((abs(pos.x-stage.x)-150.*stage.y)*.012));
    q=fract(q)-.5-.35*vec2(fract(k*51.)-.5,fract(k*87.)-.5);
    if(k>.985-.055*near) c=mix(c,vec3(.36,.17,.22)*(.35+1.1*lanterns(pos)),fade(.7,1.,length(q/vec2(.34,.26))));
  }else if(kind==${PILLAR}){
    vec3 up=normalize(vec3(sign(stage.x-pos.x)*.2,.75,.6));
    c=stone(f)*(light*.8+amber*vec3(1.,1.15,1.5)*(.03+.5*max(0.,dot(n,up)))*lanterns(pos))*shape.w;
    if(shape.y>12. && n.z>.5){
      // A sunk panel with a bead around it.
      float d=box2(local.xy,vec2(5.,6.8));
      c*=1.-.45*fade(.1,.5,abs(d))+.3*fade(.1,.4,abs(d-.7))*step(0.,local.x+local.y);
      c*=.85+.3*noise(f*2.2);
    }
    c*=.6+.4*smoothstep(-.5,-.2,local.y/shape.y);
  }else if(kind==${RAILING}){
    vec2 q=vec2(mod(pos.x-stage.x+14.5,29.)-14.5,p.y);
    bool bar=shape.w>.5;
    float d=bar?abs(p.y-.5*shape.y)-.5*shape.y:panel(q);
    if(!bar&&d>w.x*.4) discard;
    p.y=pos.y-5.;
    // Round bars: a cold line above, lantern light on the side that faces it.
    float round=smoothstep(-.5,0.,d);
    c=vec3(.0024,.0042,.0078)+vec3(.045,.072,.115)*sq(round)*(.3+.7*smoothstep(3.,28.,p.y))*(.35+.9*noise(f*.7));
    c+=amber*.16*sq(lanterns(pos))*(.3+round);
    c+=vec3(.028,.043,.07)*step(25.3,p.y);
  }else if(kind==${LANTERN}){
    vec2 q=vec2(abs(local.x)*1.25,p.y*1.09);
    float y=q.y, glass=max(q.x-mix(4.4,7.,(y-10.6)/12.4),abs(y-16.8)-6.2);
    float metal=max(q.x-7.6+.9*smoothstep(0.,2.4,y),y-2.4);
    metal=min(metal,max(q.x-1.5-3.6*sq(abs(y-6.)*.24),abs(y-6.)-4.));
    metal=min(metal,max(q.x-5.6,abs(y-10.2)-.8));
    metal=min(metal,max(q.x-8.7,abs(y-23.4)-.7));
    metal=min(metal,max(q.x-8.*pow(max(0.,1.-(y-24.)/5.2),.6),abs(y-26.5)-2.7));
    metal=min(metal,min(length(q-vec2(8.3,24.9))-1.1,max(q.x-.55,abs(y-29.6)-2.)));
    metal=min(metal,length(q-vec2(0.,29.7))-1.);
    if(min(glass,metal)>0.) discard;
    float bars=glass<0.?max(fade(.25,.55,abs(q.x-mix(2.1,3.5,(y-10.6)/12.4))),fade(.2,.7,-glass)):0.;
    vec2 flame=vec2(q.x,(y-15.6)*.62);
    c=vec3(.026,.0165,.0085)*(.3+1.1*noise(f*1.6))*(1.-.6*smoothstep(3.,9.,q.x))+amber*.3*exp(-abs(y-17.)*.13)*smoothstep(-1.3,0.,metal);
    c+=vec3(.02,.028,.045)*smoothstep(.5,.0,abs(metal+.3))*step(22.,y);
    if(metal>0.) c=mix(vec3(.6,.22,.045)*(.6+.6*noise(f*.6))+vec3(1.6,.75,.2)*exp(-dot(flame,flame)*.09)+vec3(6.,3.6,1.3)*exp(-dot(flame,flame)*.55),c*1.4,bars);
  }else if(kind==${BENCH}){
    bool bar=shape.w>.5;
    p.y=pos.y-4.;
    vec2 q=vec2(abs(local.x),p.y)*1.08;
    float slat=min(min(box2(q-vec2(0.,31.),vec2(39.,1.55)),box2(q-vec2(0.,27.2),vec2(39.,1.5))),min(box2(q-vec2(0.,23.4),vec2(39.,1.5)),box2(q-vec2(0.,19.6),vec2(39.,1.5))));
    float seat=min(box2(q-vec2(0.,14.4),vec2(39.6,1.1)),box2(q-vec2(0.,12.2),vec2(40.,.7)));
    float iron=min(box2(q-vec2(39.6,17.),vec2(.95,16.)),box2(q-vec2(38.4,6.),vec2(.9,7.)));
    iron=min(iron,box2(q-vec2(39.,.6),vec2(1.9,.6)));
    // The arm rests, the middle leg and the braces are behind the wood.
    float behind=min(abs(length(q-vec2(38.4,17.6))-3.)-.55,box2(q-vec2(0.,5.),vec2(.7,6.5)));
    behind=min(behind,max(abs(q.x-27.)-.35,abs(q.y-24.)-8.));
    iron=min(iron,max(behind,-min(slat,seat)));
    float d=bar?min(slat,seat):iron;
    // Somebody left a scarf on the rail: a long end over a short one.
    vec2 at=vec2(local.x+18.,31.2-p.y);
    vec3 over=tail(at+vec2(.6,0.),-.035,17.4,4.9), under2=tail(at-vec2(3.9,.3),.075,12.2,4.3);
    float lamp2=.55*sqrt(lanterns(pos));
    bool worn2=!bar&&over.z<0., below=!bar&&under2.z<0.;
    if(!bar&&!worn2&&!below&&d>0.) discard;
    float wood=noise(vec2(f.x*.09,f.y*2.6)), lip=smoothstep(-.9,-.1,d);
    c=!bar?vec3(.007,.009,.013)+vec3(.02,.028,.04)*smoothstep(-.5,0.,iron)
      :vec3(.034,.017,.0135)*(.35+wood)+vec3(.02,.024,.033)*lip;
    c+=amber*.1*lanterns(pos)*(.4+lip);
    // It throws a soft shadow to the right, on the slats and on itself.
    float shadow2=fade(0.,1.7,tail(at-vec2(1.2,.5),-.035,17.4,4.9).z);
    if(below) c=wool(under2,12.2,4.3,2.6,light,lamp2,w)*(1.-.6*shadow2);
    else c*=1.-.6*max(shadow2,fade(0.,1.7,tail(at-vec2(5.1,.8),.075,12.2,4.3).z));
    if(worn2) c=wool(over,17.4,4.9,.4,light,lamp2,w);
  }else if(kind==${FLOWERS}){
    vec2 q=local.xy+cells.x*37., e=local.xy/shape.xy*2.;
    float full=bush(q);
    bool hydrangea=shape.w>.5;
    vec3 b=blossom(q,hydrangea?13.:8.4,hydrangea?7.4:3.6,hydrangea?.8:.44,cells.x);
    // Buds between them.
    if(!hydrangea && b.z==0.) b=blossom(q,5.6,1.7,.16,cells.x+3.);
    vec2 leaf=spray(q,hydrangea?5.4:2.7,cells.x);
    if(leaf.x==0.) leaf=vec2(.4,.5)*spray(q+3.1,hydrangea?4.8:2.3,cells.x+9.);
    float lamp2=lanterns(pos);
    if(b.z>0.){
      float r=length(b.xy), dome=sqrt(max(0.,1.-r*r)), sun=.3+.5*dome+.32*b.y;
      if(hydrangea){
        // A head of small four-petalled florets.
        float tilt=b.z*37.;
        vec2 g=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*b.xy*(5.2-1.3*dome)+b.z*3.;
        g.x+=.5*mod(floor(g.y),2.);
        vec2 id=floor(g), o=fract(g)-.5+.34*(vec2(hash(id),hash(id+7.))-.5);
        float k=hash(id+b.z*31.), petal=length(o)*(1.-.3*cos(4.*atan(o.y,o.x)+k*6.));
        c=mix(vec3(.15,.19,.58),vec3(.42,.29,.68),fract(b.z*13.)*.7+.35*k)*sun*(.45+.75*fade(.15,.55,petal))*(.75+.45*k);
      }else{
        // A rose: petals wound around the heart, paler at their lips.
        float a=atan(b.y,b.x), wind=fract(r*(1.9+.22*cos(a*5.+b.z*30.))-a*.159+.1*sin(a*2.));
        c=mix(vec3(.52,.24,.3),vec3(.6,.38,.36),fract(b.z*17.))*sun*(.55+.55*wind)*(1.-.45*exp(-r*r*6.));
      }
      c*=.5+1.15*lamp2;
    }else{
      if(leaf.x==0. || full>.8+.3*leaf.x) discard;
      c=mix(vec3(.0016,.0052,.0044),vec3(.013,.029,.0155),leaf.y*leaf.y);
      c+=vec3(.006,.012,.019)*pow(leaf.y,5.);
      c+=amber*vec3(.5,.85,.3)*.6*lamp2*leaf.y*leaf.y;
      c*=.35+.8*smoothstep(-1.1,.6,e.y);
    }
  }`;
