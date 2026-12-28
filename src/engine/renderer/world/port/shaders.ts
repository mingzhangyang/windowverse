import { edit } from "./edit";
// Two programs keep the cut-outs of the fenders away from the deep window grids.
import { harborAir, harborVertex } from "../harborShaders";
import { bounce, fade, joints, rooms } from "../homeShaders";
import { roomScale } from "../lights";
import { common, solidVS as vertex } from "../shaders";
import { BAY, BRICK, CABIN, CRATE, GLASS, HULL, IRON, LAMP, PAVING, QUAY, ROCK, STAY, TYRE, VENT } from "./parts";

const head = common + harborAir + fade + joints + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye;
const vec3 copper=vec3(.027,.073,.077), gold=vec3(1.,.38,.07);
float seam(vec2 at,vec2 pitch,float width){
  return max(joints(at.x,pitch.x,width),joints(at.y,pitch.y,width));
}
vec3 brick(vec2 p){
  vec2 t=vec2(p.x+2.25*mod(floor(p.y/2.),2.),p.y);
  float grain=noise(p*1.6), fired=hash(floor(t/vec2(4.5,2.)));
  float bed=seam(t,vec2(4.5,2.),.15);
  return mix(vec3(.077,.032,.018)*(.46+.88*fired),vec3(.032,.028,.025),bed)*(.52+.87*grain);
}
void show(vec3 c,float mark){
  // Keep beam scatter off the entire writing plane even at full fog.
  if(kind!=1 && pos.y>268.) c+=harborAirlight(eye,normalize(pos-eye),length(pos-eye));
  float fog=sweep.z*(1.-exp(-max(0.,length(pos-eye)-260.)*.0012))*(.22+.78*exp(-max(pos.y,0.)*.006));
  c=mix(c,fogTone(),(kind==1?.16:.84)*fog);
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),mark);
}
`;

// The opening pane: a cabin lamp on a writing desk, a chart, shelves
// and the silhouette of the reader. Furnishings sit behind the sash.
const office = `
vec3 office(vec2 q,vec2 ray,float chosen,float a){
  vec2 p=(q+ray*.28)*vec2(1.,1.55);
  float flip=a<.5?1.:-1.;
  p.x*=flip;
  float height=chosen>.5?.094:mix(-.06,.16,fract(a*5.));
  vec2 d=p-vec2(.21,height);
  float light=1./(.14+dot(d,d)*8.);
  vec3 c=gold*(.37+light)*(.93+.1*noise(p*83.));
  if(p.y<-.12 && abs(p.x)<.23 && p.y>-.39){
    vec2 s=vec2(p.x,p.y+.255);
    float coast=smoothstep(.49,.51,noise(s*13.)+.14*noise(s*42.));
    c*=.85+.45*coast;
    c*=.24+.76*fade(.93,.99,max(abs(s.x)/.23,abs(s.y)/.137));
  }
  if(p.x<-.28-.07*a){
    vec2 b=p*vec2(28.,5.);
    c*=.13+.52*hash(floor(b))*step(.1,fract(b.x))*step(.14,fract(b.y));
  }
  if(abs(d.x)<.009 && d.y>0.) c*=.08;
  if(abs(d.x)<.09+.42*d.y && abs(d.y)<.054) c=vec3(4.,2.3,.68);
  if(chosen>.5){
    float head=length((p-vec2(-.111,.032))*vec2(1.,.84))-.075;
    float shoulder=length((p-vec2(-.149,.29))*vec2(.86,.82))-.159;
    float person=min(min(head,shoulder),max(abs(p.x+.115)-.036,abs(p.y-.13)-.05));
    person=min(person,max(abs(p.x+.15)-.116,.29-p.y));
    person=min(person,length((p-vec2(-.058,.049))*vec2(1.,1.6))-.034);
    person=min(person,length(p-vec2(-.171,-.018))-.04);
    c=mix(vec3(.022,.012,.01)+gold*.4*exp(-abs(person)*100.)*step(-.1,p.x),c,smoothstep(-.003,.003,person));
    // A folded sheet and the hand lifting it.
    vec2 paper=p-vec2(.055,.17);
    if(abs(paper.x-.31*paper.y)<.049 && abs(paper.y+.18*paper.x)<.061) c=vec3(.88,.59,.32);
    if(length(vec2(paper.x+.031,paper.y-.021))<.02 || length(vec2(.52*(p.x+.026),p.y-.22+.37*p.x))<.032) c=vec3(.04,.017,.007);
  }
  if(p.y>.28) c*=.05+.54*exp(-(p.y-.28)*56.);
  return c;
}
`;

export const solidFS = head + `
uniform sampler2D lamps;
uniform vec4 lens;
uniform float focus,bustle;
` + rooms + bounce + office + `
void main(){
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5;
  if(n.z<.5){
    show(brick(vec2(pos.z,pos.y))*(.27+.32*n.y),1.);
    return;
  }
  vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw,id=floor(cell+.5);
  vec2 q=(cell-id)*cells.zw, e=q/pane.xy, count=vec2(pane.z,shape.w);
  vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
  float px=pane.x/max(.001,fwidth(p.x)), detail=smoothstep(4.,19.,px);
  float close=smoothstep(.032,.085,pane.x*lens.x/max(1.,eye.z-pos.z));
  float a=hash(id+pane.w), b=hash(id.yx+pane.w+9.);
  vec2 dist=abs(q)-.5*pane.xy;
  float sd=max(dist.x,dist.y), aa=max(.01,.52*fwidth(sd));
  float rim=fade(.02,.11,abs(e.y-.49));
  float bars=max(joints(q.x,pane.x*.5,.11),joints(q.y+pane.y*.19,pane.y*.58,.13));
  float steel=seam(q+.5*cells.zw,cells.zw,.29);
  vec3 wall=brick(pos.xy);
  if(any(lessThan(id,vec2(0.)))||any(greaterThanEqual(id,count))){
    show(wall*.75,.96);
    return;
  }
  int i=int(pane.w+id.y*pane.z+id.x);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float power=round(255.*data.a);
  vec3 ink=data.rgb*data.rgb;
  // Recessed industrial glazing. Bluish reflections are strongest just
  // below the frame head. A broad steel section runs between floors.
  float sky=smoothstep(-.2,.16,-ray.y+.045*(b-.5));
  vec3 glass=vec3(.005,.011,.017)*(.48+.75*a)+cool*(.007+.035*sky)*(.5-e.y)*b;
  glass*=1.-.68*bars;
  vec3 c=mix(vec3(.004,.006,.008),vec3(.028,.04,.045),steel*(.84+.16*a));
  c+=vec3(.026,.032,.035)*rim;
  if(kind==2) c=mix(c,wall*.65,.58);
  if(kind==1 && close<1.) c+=bounce(cell,count,pane.w,vec2(0.))*vec3(.084,.04,.017);
  float inside=fade(-aa,aa,sd);
  if(power>=128.){
    // At a distance light the full sash, leaving a dark line at the edge.
    float level=(power-128.)/127.;
    vec3 light=mix(ink*vec3(2.48,1.75,.85),home(e,ray,a,b,mix(burn(ink),ink,.28))*1.6,.82*detail);
    glass+=light*level*(1.-.68*bars*detail)*(.91+.22*a);
    inside=fade(-min(1.65*aa,.4*pane.x),0.,sd);
  }else if(power>0.){
    float level=power/${roomScale.toFixed(1)};
    float chosen=1.-step(.5,abs(float(i)-focus));
    float stay=kind==2?.62:mix(.099*step(.7,b),.78,max(close,bustle));
    if(kind==1 && close<1.){
      // Suppress whole neighbours even for dark-coloured strokes.
      float near=0.;
      for(int k=0;k<25;k++){
        vec2 at=id+vec2(k%5-2,k/5-2);
        if(any(lessThan(at,vec2(0.)))||any(greaterThanEqual(at,count))) continue;
        int j=int(pane.w+at.y*pane.z+at.x);
        near=max(near,step(.5,texelFetch(lamps,ivec2(j&255,j>>8),0).a));
      }
      stay*=1.-near;
    }
    vec3 light=home(e,ray,a,b,mix(burn(ink),gold,.79))*(.53+.66*b);
    if(close>0.){
      vec3 scene=office(e,ray,chosen,a)*(.52+.51*b);
      if(chosen<.5){
        if(b<.6) scene=light*vec3(1.,.82+.27*a,.67+.56*a);
        // Half-drawn roller shades, or curtains sweeping across a side.
        float blind=b<.32?step(e.y,b-.28):smoothstep(.25,.38,abs(e.x+.2*(a-.5))+.042*cos(e.y*7.));
        scene=mix(scene,vec3(.22,.1,.042)*(.7+.45*cos(e.x*82.)),blind);
      }
      light=mix(light,scene,close);
    }
    glass+=light*level*stay*(1.-.92*bars*detail);
    c+=gold*level*stay*(.12+.45*rim)*exp(-abs(sd)*1.7);
  }
  show(mix(c,glass,inside),.96);
}
`;

export const solidVS = edit(edit(vertex, harborVertex, `
  if(kind==${STAY}){
    mat2 turn=mat2(grid.x,grid.y,-grid.y,grid.x);
    local.xy=turn*local.xy;
    n.xy=turn*n.xy;
  }else ${harborVertex}
  // Give the breakwater depth and blunt, uneven crests.
  if(kind==${ROCK}){
    local.z*=1.-.54*(vertex.y+.5);
    local.y+=.29*local.z*dimensions.w;
    n=normalize(n+vec3(0.,.56*abs(n.z),-.29*dimensions.w*n.y));
  }
`), "pos=center.xyz+local;", `pos=center.xyz+local;
  if(kind>=${IRON} && windowInfo.x>0.) pos.y+=.67*sin(traffic*1.6)+.29*sin(traffic*2.7);`);

export const shoreFS = head + `
vec3 ashlar(vec2 p){
  vec2 t=p+vec2(6.*mod(floor(p.y/5.),2.),0.);
  return vec3(.055,.054,.052)*(.6+.73*hash(floor(t/vec2(12.,5.))))*
    (1.-.73*seam(t,vec2(12.,5.),.27))*(.6+.85*noise(p*1.5));
}
// A glazed arch and a rolling shutter behind a brick voussoir course.
vec3 loading(vec2 p){
  float width=shape.x/shape.w, bay=floor(p.x/width);
  vec2 st=vec2(mod(p.x,width)-.5*width,p.y);
  float h=shape.y, radius=width*.335, x=abs(st.x);
  float arch=max(x-radius,st.y-h*.82+sq(x/radius)*h*.16);
  float aa=max(.04,.52*fwidth(arch));
  vec2 bulb=vec2(abs(local.x)-.5*shape.x+7.,p.y-h*.65);
  float pool=1./(1.+dot(bulb,bulb)*.018);
  vec3 c=brick(pos.xy)*(1.+1.2*fade(1.6,2.8,abs(arch-2.)));
  c+=gold*pool*(.51+noise(p)*.3);
  vec3 door=vec3(.011,.015,.019);
  float line=seam(st,vec2(6.,8.),.64);
  float rib=joints(st.y,1.8,.23);
  if(mod(bay+floor(pos.x-local.x),2.)<1.){
    float lamp=exp(-sq(x*.09)-sq((st.y-.56*h)*.1));
    door+=gold*(.068+lamp*1.21)*(.54+.8*noise(p*.2))*(1.-.95*line);
  }else{
    door+=vec3(.025,.022,.018)*(.96-.74*rib);
    door+=gold*exp(-.13*x-.083*abs(st.y-.54*h))*(.48-.32*rib);
    if(x<2.5 && abs(st.y-.59*h)<.9) door=gold*3.;
  }
  return mix(c,door*smoothstep(0.,3.,-arch)+gold*pool*.21,fade(-aa,aa,arch));
}
void main(){
  if(kind==11){pixel=vec4(.5*sqrt(waterDeep),0.);return;}
  vec2 p=vec2(abs(n.x)>.6?pos.z:pos.x,pos.y);
  float key=max(0.,dot(n,vec3(-.78,.56,.29)));
  float grit=.57+.46*noise(p*.75)+.31*noise(p*2.5);
  float rim=sq(1.-abs(dot(n,normalize(eye-pos))));
  float lamp=1./(1.+sq(lampOffset(pos.x)*.14));
  vec3 c=vec3(.007,.011,.015)+cool*(.052*key+.042*rim);
  if(kind==${BRICK}){
    c=brick(p)*(.32+key+smoothstep(.0,.9,local.x/shape.x+.5)*.25);
    c+=gold*.11*exp(-pos.y*.028);
    if(shape.w<.5) c*=.49+.84*fade(0.,1.,abs(abs(local.x)-shape.x*.5));
    if(shape.w>.5){
      float tooth=step(.64,fract(p.x/7.));
      c*=.53+tooth*.66+.74*step(local.y,1.-.5*shape.y);
    }
  }else if(kind==${BAY}){
    c=n.z>.5?loading(local.xy+.5*shape.xy):brick(p)*.42;
  }else if(kind==${ROCK}){
    vec2 t=vec2(pos.x,pos.y+pos.z*.48);
    float grain=noise(t*1.36), fault=noise(t*.23+.24*grain);
    float ridge=fade(.0,.13,abs(fault-.45));
    float wet=fade(-6.,-1.,pos.y+grain*2.);
    c=(vec3(.006,.008,.012)+cool*key*.043+gold*.15*key*lamp)*grit;
    c*=(.45+.89*fault)*(1.-.71*ridge);
    c+=(cool*.083+gold*.28*lamp)*rim*grain;
    c+=cool*wet*(.035+.34*smoothstep(.46,.77,grain));
  }else if(kind==${QUAY}){
    c=ashlar(p)*(.43+key)+gold*(.014+.27*lamp)*grit*exp(-.19*abs(pos.y-2.));
    if(shape.w>.5) c+=gold*.083;
  }else if(kind==${PAVING}){
    float near=shape.w;
    vec2 t=pos.xz+vec2(10.*mod(floor(pos.z/11.),2.),0.);
    float dx=near>.5?mod(local.x-62.+72.5,145.)-72.5:lampOffset(pos.x);
    float pool=1./(1.+sq(dx*.105)+near*sq((pos.z-street.w-14.)*.042));
    c=(vec3(.017,.024,.031)+gold*pool*(near>.5?.5:1.1))*(.35+.95*noise(pos.xz*.5));
    c*=1.-.79*seam(t,vec2(20.,11.),.32);
  }else if(kind==${TYRE}){
    float r=length(local.xy/shape.xy);
    if(r>.49 || (r<.28 && shape.w<.5)) discard;
    c=(shape.w>.5?vec3(.44,.064,.009):vec3(.009,.013,.017))*(.47+smoothstep(-.4,.4,local.y/shape.y));
    c+=vec3(.08)*exp(-sq((r-.445)*29.));
  }else if(kind==${CRATE}){
    vec2 q=abs(local.xy/shape.xy);
    c=vec3(.12,.056,.021)*grit*(.57+lamp)*(1.-.53*joints(pos.x,2.1,.2));
    c+=gold*.13*step(.39,max(q.x,q.y));
  }else if(kind==${LAMP} || kind==4){
    c=gold*shape.w+vec3(1.,.85,.52)*fade(.15,.6,length(local.xy/shape.xy));
  }else if(kind==${HULL}){
    float y=pos.y-.024*local.x;
    c=vec3(.17,.031,.012)*grit*(.18+.62*smoothstep(-7.,9.,y));
    c*=1.-.42*joints(pos.x,8.,.35);
    c+=gold*.23*fade(.0,.6,abs(y-5.));
    c+=cool*.03*fade(-7.,-5.,y);
    c*=.59+.41*noise(pos.xy*vec2(1.5,.09));
    c+=gold*.2*fade(.08,.21,abs(fract(pos.x*.5)-.5))*fade(.0,.22,abs(y-3.));
  }else if(kind==${CABIN}){
    c=(vec3(.153,.108,.07)+gold*.19*exp(-abs(local.x)*.1))*grit*(.51+.53*key);
    c*=1.-.5*joints(local.x,6.,.23);
  }else if(kind==${GLASS}){
    float lit=hash(vec2(floor(local.x/6.),5.));
    c=gold*(.082+1.72*lit)*(.65+.35*cos(local.y*.6))*(1.-.97*joints(local.x,6.,.72));
    c*=1.-.7*step(.42,lit)*step(local.y,-.4)*step(.78,fract(local.x*.47));
  }else if(kind==${VENT}){
    c*=.12+.45*(.5-local.x/shape.x);
    c+=vec3(.09,.087,.08)*step(shape.y*.5-.74,local.y);
    if(pos.z>street.w) c+=gold*.28*grit*sq(local.x/shape.x*2.);
  }else if(kind==${STAY} || kind==${IRON}){
    c*=.59;
    if(pos.z>500.) c+=gold*.32*grit*max(0.,n.y+.08);
    if(pos.y>150.) c+=cool*.099*max(0.,n.y);
    c+=gold*(.026+.064*key)*step(pos.y,60.)*grit;
  }else if(kind==20){
    // Painted masonry and narrow, warm stair lights with a cast iron sill.
    float level=(local.y/shape.y+.5)*6.;
    vec3 paint=mix(vec3(.47,.42,.35),vec3(.36,.034,.012),step(1.,mod(level,2.)));
    float sun=max(0.,dot(n,vec3(-.87,.22,.39)));
    float wear=noise(p*vec2(.63,.18));
    c=paint*(.084+.82*sun)*grit*(.45+.78*wear)*(1.-.23*joints(pos.y,3.,.12));
    c+=cool*.089*rim+gold*.23*exp(-.14*(shape.y*.5-local.y));
    vec2 q=vec2(local.x, (fract(level)-.5)*shape.y/6.);
    if(mod(level,2.)<1. && abs(q.x)<4. && abs(q.y)<8.){
      c=vec3(.019,.013,.012);
      if(abs(q.x)<2.3 && abs(q.y)<6.) c=gold*2.*(1.-.8*joints(q.y,6.,.37));
    }
  }else if(kind==21 && cells.x==1. && cells.w==0.){
    // Sawtooth gable, glazed on the long side of each ridge.
    vec2 t=local.xy+.5*shape.xy;
    float opening=min(min(t.y-3.,shape.x*.695-t.x),t.x*shape.y/(shape.x*.74)-t.y-2.);
    float bars=seam(t,vec2(6.,6.),.55);
    c=copper*grit*(.5+.7*key+.47*joints(t.x,3.,.38));
    c=mix(c,gold*(.31+.57*noise(t*.16))*(1.-.87*bars),smoothstep(-.2,.7,opening));
  }else if(kind==22 || kind==23){
    c=copper*(.38+key+.74*joints(pos.z,3.5,.27))*grit;
    c+=cool*.26*step(.5,n.y)*step(shape.z*.5-2.,local.z);
    if(n.z>.6) c+=cool*.12;
  }else if(kind==24){
    float face=pow(max(0.,dot(sweep.xy,normalize(eye.xz-beacon.xz))),16.);
    c=(gold+vec3(.26,.29,.21))*(1.1+2.*face+2.*exp(-sq(local.y*.13)))*(.8+.2*cos(local.y*1.9));
  }else if(kind==25){
    c=vec3(.41,.047,.014)*grit*(.28+.86*key)+gold*.36*exp(-abs(pos.y-beacon.y)*.065);
  }else if(kind==27){
    c=ashlar(p)*(.66+.9*key)+gold*.47*grit*exp(-length(vec2(local.x,pos.y-23.))*.119);
  }else if(kind==21){
    c+=gold*.24*exp(-abs(pos.y-beacon.y)*.046);
  }
  show(c,pos.z>500.?.5:1.);
}
`;
