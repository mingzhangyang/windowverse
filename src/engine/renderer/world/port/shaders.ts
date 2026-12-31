import { edit } from "./edit";
// Two programs keep the cut-outs of the fenders away from the deep window grids.
import { harborVertex } from "../harborShaders";
import { bounce, fade, glass, joints, panes, rooms } from "../homeShaders";
import { keepsakes } from "../keepsakes/shaders";
import { roomScale } from "../lights";
import { common, solidVS as vertex } from "../shaders";
import { BAY, BRICK, BUOY, CABIN, CASTING, CRATE, GLASS, HULL, IRON, LAMP, NET, PAVING, QUAY, ROCK, ROPE, STAY, TYRE, VENT } from "./parts";
import { beamAir } from "./seaShaders";

const head = common + beamAir + fade + joints + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye;
uniform vec2 skiff;
const vec3 copper=vec3(.036,.076,.062), gold=vec3(1.,.38,.07);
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
  if(p.y<-.12 && abs(p.x)<.23 && p.y>-.39 && aside(0.)>.5){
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
` + panes + rooms + glass + bounce + keepsakes + office + `
// What the windows see over the bay: torn cloud, blue-green where the moon
// gets through, a dark coast with its lamps, the sea.
vec3 across(vec3 d){
  return prospect(d.xy/max(.3,abs(d.z)),vec3(.016,.041,.064),vec3(.08,.155,.215),vec3(.01,.022,.033),.06,gold*vec3(1.6,1.9,2.4));
}
void main(){
  vec2 p=vec2(local.x,-local.y)+shape.xy*.5;
  if(n.z<.5){
    show(brick(vec2(pos.z,pos.y))*(.27+.32*n.y),1.);
    return;
  }
  vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw,id=floor(cell+.5);
  vec2 q=(cell-id)*cells.zw, aa=max(vec2(.01),.5*fwidth(p)), e=within(q,.5*pane.xy,aa)/pane.xy, count=vec2(pane.z,shape.w);
  vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
  float px=pane.x/max(.001,fwidth(p.x)), detail=smoothstep(4.,19.,px);
  float close=smoothstep(.032,.085,pane.x*lens.x/max(1.,eye.z-pos.z));
  float a=hash(id+pane.w), b=hash(id.yx+pane.w+9.);
  vec2 dist=abs(q)-.5*pane.xy, open=.5*pane.xy;
  float sd=max(dist.x,dist.y);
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
  // One wide pane where there is something to be read.
  float what=close>0.?found(i):-1.;
  if(what>=0.) bars=mix(bars,smoothstep(-.35,-.2,sd),close);
  // Recessed industrial glazing in four lights, each a hair out of true.
  // A broad steel section runs between floors.
  vec3 view=normalize(pos-eye), glass=vec3(.004,.008,.012)*(.48+.75*a)*(1.-.68*bars);
  float light4=fract(a*3.7+b*5.3+.37*step(0.,q.x)+.23*step(-.19*pane.y,q.y));
  // The night on them goes out as soon as a lamp burns behind.
  // At a distance written windows light the full sash, but for a hair of wall between two.
  if(power>=128.) open-=.55*aa;
  float inside=band(q.x,-open.x,open.x,aa.x)*band(q.y,-open.y,open.y,aa.y);
  // What a pixel does not show is not worked out: a room, its glass, the wall.
  vec3 image=inside>0.?across(mirrored(view,n,e,light4))*sheen(view,n):vec3(0.);
  float lit=0.;
  vec3 c=mix(vec3(.004,.006,.008),vec3(.028,.04,.045),steel*(.84+.16*a));
  c+=vec3(.026,.032,.035)*rim;
  if(kind==2) c=mix(c,wall*.65,.58);
  if(kind==1 && close<1. && inside<1.) c+=bounce(cell,count,pane.w,vec2(0.))*vec3(.084,.04,.017);
  if(power>=128.){
    float level=(power-128.)/127.;
    vec3 light=mix(ink*vec3(2.48,1.75,.85),home(e,ray,a,b,mix(burn(ink),ink,.28),2.*aa/pane.xy)*1.6,.82*detail);
    lit=level;
    glass+=light*level*(1.-.68*bars*detail)*(.91+.22*a);
  }else if(power>0.){
    float level=power/${roomScale.toFixed(1)};
    float chosen=1.-step(.5,abs(float(i)-focus));
    float stay=kind==2?.62:mix(.099*step(.7,b),.78,max(close,bustle));
    if(kind==1 && close<1. && stay>0.){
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
    if(stay>0.){
    // Mostly lamplight; here and there a cooler tube.
    vec3 hue=fract(a*7.3)>.87?vec3(.6,.62,.56):vec3(1.,.53,.14);
    vec3 light=home(e,ray,a,b,mix(burn(ink),hue,.8),2.*aa/pane.xy)*(.5+.6*b);
    if(close>0.){
      vec3 scene=office(e,ray,chosen,a)*(.52+.51*b);
      if(chosen<.5){
        if(b<.6) scene=light*vec3(1.,.82+.27*a,.67+.56*a);
        // Half-drawn roller shades, or curtains sweeping across a side.
        float blind=b<.32?step(e.y,b-.28):smoothstep(.25,.38,abs(e.x+.2*(a-.5))+.042*cos(e.y*7.));
        blind*=aside(e.x);
        scene=mix(scene,vec3(.22,.1,.042)*(.7+.45*cos(e.x*82.)),blind);
      }
      float tall=.5*pane.y/pane.x;
      scene=settle(scene,e,ray,tall,tall-.05,vec3(1.,.55,.21),1./px);
      if(what>=0.) scene=keepsake(vec2(e.x+ray.x*.12,(e.y+ray.y*.12)*2.*tall),tall,what,vec3(1.,.55,.21),1./px)*1.6;
      light=mix(light,scene,close);
    }
    lit=min(1.,1.6*level*stay);
    glass+=light*level*stay*(1.-.92*bars*detail);
    c+=gold*level*stay*(.12+.45*rim)*exp(-abs(sd)*1.7);
    }
  }
  show(cover(c,glass+image*(1.-.68*bars)*(1.-.95*lit),inside),.96);
}
`;

export const solidVS = edit(edit(vertex, harborVertex, `
  if(kind==${STAY}){
    mat2 turn=mat2(grid.x,grid.y,-grid.y,grid.x);
    local.xy=turn*local.xy;
    n.xy=turn*n.xy;
  }else if(kind==${HULL}){
    // Each frame of plating runs from one height and width to the next.
    float along=vertex.x+.5;
    if(vertex.y>0.) local.y+=mix(grid.x,grid.y,along);
    else if(dimensions.w<1.5){local.z*=.7; local.x-=8.*along*dimensions.w;}
    local.z*=mix(grid.z,grid.w,along);
    n=normalize(n+vec3(abs(n.z)*(grid.z-grid.w)*.5*dimensions.z/dimensions.x,0.,0.));
  }else if(kind!=${ROCK} && kind!=${NET} && kind!=${BUOY}) ${harborVertex}
`), "pos=center.xyz+local;", `pos=center.xyz+local;
  if(kind>=${IRON} && windowInfo.x>0.) pos.y+=.67*sin(traffic*1.6)+.29*sin(traffic*2.7);`);

export const shoreFS = head + `
// Round things in a box: the box stands for the ellipsoid inside it, dented
// by the first argument. Leaves out the pixels that miss it, returns its normal.
float lumps(vec3 v,float seed){return noise(v.xy+seed)+noise(v.yz+seed*1.7)+noise(v.zx+seed*2.3)-1.5;}
vec3 carve(float rough,float grain,float seed){
  vec3 size=.5*shape.xyz, o=(eye-pos+local)/size, d=normalize((pos-eye)/size);
  vec3 c=o-d*dot(o,d);
  float m=dot(c,c), r=1.-rough+rough*.55*lumps(normalize(c+1e-4)*1.7,seed);
  if(m>r*r) discard;
  vec3 at=c-d*sqrt(r*r-m);
  r=1.-rough+rough*.55*lumps(normalize(at)*1.7,seed);
  at=c-d*sqrt(max(.02,r*r-m));
  vec3 q=at*grain+seed;
  return normalize(at/size*size.x+rough*3.4*(vec3(noise(q.yz),noise(q.zx),noise(q.xy))-.5));
}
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
  float pool=1./(1.+dot(bulb,bulb)*.026);
  // Light falls on the brick, it does not cover it.
  vec3 c=brick(pos.xy)*(1.+.9*fade(1.6,2.8,abs(arch-2.)))*(1.+vec3(15.,11.,6.5)*pool);
  c+=gold*.6*exp(-dot(bulb,bulb)*.09);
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
  return mix(c,door*smoothstep(0.,3.,-arch)+gold*pool*.09,fade(-aa,aa,arch));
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
    vec3 m=carve(.24,2.3,cells.x);
    float lichen=noise(pos.xy*.2+cells.x), pits=mix(.5,noise(pos.xy*.9+cells.x),fade(.25,.9,fwidth(pos.x)));
    float moonlit=max(0.,dot(m,normalize(vec3(-.6,.7,.4))));
    // Lamps on the quay and over the door behind catch the upper sides.
    float warm=max(0.,dot(m,normalize(vec3(sin(cells.x),.75,.25))));
    float wet=fade(-7.,1.,pos.y+3.*lichen), high=smoothstep(-.55,.75,m.y);
    c=vec3(.034,.034,.035)*(.45+.65*lichen)*(.6+.7*pits);
    c=mix(c,vec3(.024,.028,.012),.55*smoothstep(.45,.75,lichen)*(1.-wet));
    c*=.05+1.6*high*(.1+moonlit);
    c+=gold*vec3(1.,1.15,1.6)*.05*warm*warm*(.4+pits)*(1.-.6*wet)+cool*.013*moonlit*moonlit;
    c+=(vec3(.05,.075,.09)+gold*.04)*wet*pow(moonlit,9.)*pits;
  }else if(kind==${QUAY}){
    c=ashlar(p)*(.43+key)+gold*(.014+.27*lamp)*grit*exp(-.19*abs(pos.y-2.));
    if(shape.w>.5) c+=gold*.083;
  }else if(kind==${PAVING}){
    float near=shape.w, deep=pos.z-street.w;
    vec2 t=pos.xz+vec2(10.*mod(floor(pos.z/11.),2.),0.);
    float dx=near>.5?mod(local.x-62.+72.5,145.)-72.5:lampOffset(pos.x);
    float pool=1./(1.+sq(dx*.105)+near*sq((deep-14.)*.042));
    float fine=mix(.5,noise(pos.xz*2.1),fade(.25,.8,2.1*fwidth(pos.x)));
    float slab=hash(floor(t/vec2(20.,11.))), worn=noise(pos.xz*vec2(.21,.33));
    c=(vec3(.014,.019,.024)*(.6+.7*slab)+vec3(.5,.2,.045)*pool*(near>.5?.42:1.5)*(.55+.45*slab))*(.3+.6*worn+.5*fine);
    if(near>.5){
      // Damp stone under the lamps: the hollows keep a broken amber gleam.
      float damp=smoothstep(.42,.72,worn*.75+.25*noise(pos.xz*vec2(.9,.22)));
      c+=gold*vec3(1.,1.2,1.4)*damp*(.35+.9*fine)*(1.25*pool*pool+.1/(1.+sq(dx*.03)+sq(deep*.02)));
    }
    c*=1.-.82*seam(t,vec2(20.,11.),.26);
  }else if(kind==${TYRE}){
    float r=length(local.xy/shape.xy);
    if(r>.49 || r<.28) discard;
    c=vec3(.009,.013,.017)*(.47+smoothstep(-.4,.4,local.y/shape.y));
    c+=vec3(.08)*exp(-sq((r-.445)*29.));
  }else if(kind==${CRATE}){
    vec2 q=abs(local.xy/shape.xy);
    c=vec3(.12,.056,.021)*grit*(.57+lamp)*(1.-.53*joints(pos.x,2.1,.2));
    c+=gold*.13*step(.39,max(q.x,q.y));
  }else if(kind==${LAMP} || kind==4){
    c=gold*shape.w+vec3(1.,.85,.52)*fade(.15,.6,length(local.xy/shape.xy));
  }else if(kind==${HULL}){
    // Measured down from the gunwale, so that strakes follow the sheer.
    float down=.5*shape.y+mix(cells.x,cells.y,local.x/shape.x+.5)-local.y;
    float stain=noise(vec2(pos.x*.62,down*.11)), chip=noise(vec2(pos.x*1.1,down*1.4)+7.)*.7+.3*noise(vec2(pos.x*3.1,down*.5));
    float glow=exp(-sq((pos.x-skiff.x-16.)*.03));
    if(shape.w>1.5) c=vec3(.21,.052,.02)*(.5+.7*stain)*(.35+.8*key);
    else if(n.y>.5) c=(vec3(.05,.033,.022)+gold*.05*glow)*(.5+.8*noise(vec2(pos.x*.13,pos.z*1.7)))*(1.-.6*joints(pos.z,2.3,.16));
    else{
      c=vec3(.15,.023,.011)*(.3+.95*stain);
      c=mix(c,vec3(.06,.024,.012),.85*smoothstep(.55,.85,chip+.18*stain));
      c*=1.-.45*joints(pos.x,17.,.16)-.4*joints(down-6.4,40.,.22);
      c*=.42+.3*n.x+.42*fade(2.,17.,down);
      c+=vec3(.3,.13,.055)*fade(.7,1.2,down)*(.35+.5*stain);
      c+=gold*.045*fade(.9,2.4,abs(down-3.))*chip;
      c=mix(c,vec3(.016,.012,.01),smoothstep(.4,-.6,pos.y+4.6));
      c+=vec3(.05,.07,.075)*fade(.0,.7,abs(pos.y+6.4))*chip;
    }
  }else if(kind==${CABIN}){
    float streak=noise(vec2(pos.x*1.3+pos.z,pos.y*.16));
    c=vec3(.36,.3,.215)*(.3+.75*key+.22*n.z)*(.62+.55*streak);
    c=mix(c,vec3(.13,.05,.018),.75*smoothstep(.66,.85,streak)*fade(-.2,.5,local.y/shape.y));
    c*=1.-.35*joints(local.x,9.,.12);
    c+=gold*.12*exp(-sq((local.y-.8)*.3))*n.z;
  }else if(kind==${NET}){
    vec3 m=carve(.3,2.,shape.w);
    vec2 t=vec2(pos.x+pos.y,pos.x-pos.y)+2.5*m.xz;
    float mesh=max(joints(t.x,2.1,.2),joints(t.y,2.1,.2));
    c=vec3(.03,.085,.05)*(.25+.9*max(0.,dot(m,vec3(-.4,.7,.6))))*(.35+1.15*mesh);
    c+=gold*vec3(1.,1.3,.8)*.06*max(0.,dot(m,vec3(.6,.6,.5)))*mesh;
  }else if(kind==${BUOY}){
    vec3 m=carve(.02,1.,1.);
    float sun=.16+.8*max(0.,dot(m,normalize(vec3(-.5,.7,.6))));
    c=(shape.w>1.5?vec3(.12,.075,.04)*(.4+.6*step(.4,fract(length(local.xy)*.9))):shape.w>.5?vec3(.4,.37,.31):vec3(.62,.115,.022))*sun;
    c+=vec3(.3,.24,.18)*pow(max(0.,dot(m,normalize(vec3(-.35,.6,.75)))),24.)*step(shape.w,1.5);
  }else if(kind==${ROPE}){
    vec2 e=2.*local.xz/shape.xz;
    float r=length(e), lay=(r-.4)*7.;
    if(n.y<.5 || r>1. || r<.4) discard;
    c=vec3(.23,.135,.062)*(.3+.9*sin(3.1416*fract(lay)))*(.72+.28*sin(atan(e.y,e.x)*46.+lay*5.));
    c*=.3+1.4/(1.+sq((local.x+19.)*.05));
  }else if(kind==${CASTING}){
    // Round off the sectors; worn iron, bright where hands and ropes rub.
    vec3 m=normalize(n.y>.5?vec3(local.x*.12,2.,local.z*.12):vec3(local.x,.001+n.y*4.,local.z));
    float rub=noise(vec2(pos.x*1.1,pos.z*.7+pos.y*1.4));
    c=vec3(.052,.036,.026)*(.35+.9*rub)*(.3+.9*max(0.,dot(m,vec3(-.62,.55,.55))));
    c+=gold*.16*pow(max(0.,dot(m,normalize(vec3(.35,.75,.55)))),3.)*(.4+.6*rub);
    c+=cool*.02*sq(1.-abs(dot(m,normalize(eye-pos))));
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
    // Rust runs down from the seams between the bands.
    float run=noise(vec2(atan(n.x,n.z)*9.+p.x*.5,pos.y*.05))*(.35+.65*fract(level));
    c=mix(c,vec3(.1,.036,.013)*(.2+sun),.7*smoothstep(.45,.75,run));
    c+=cool*.05*rim+gold*.23*exp(-.14*(shape.y*.5-local.y));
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
    if(abs(pos.x-beacon.x)<60.) c=vec3(.052,.047,.042)*grit*(.4+key)+gold*.03*exp(-abs(pos.y-24.)*.1);
    else{
      // Old copper: verdigris in runs, bare brown metal between, standing seams.
      float run=noise(vec2(pos.z*.16,local.x*.13+pos.x*.02));
      c=mix(vec3(.036,.03,.022),copper*1.35,smoothstep(.2,.62,run))*(.34+key+.6*joints(pos.z,3.5,.27))*grit;
      c+=copper*(.7*step(.5,n.y)*step(shape.z*.5-1.2,local.z)+.75*step(.6,n.z));
    }
  }else if(kind==24){
    float face=pow(max(0.,dot(sweep.xy,normalize(eye.xz-beacon.xz))),16.);
    c=(gold+vec3(.26,.29,.21))*(1.1+2.*face+2.*exp(-sq(local.y*.13)))*(.8+.2*cos(local.y*1.9));
  }else if(kind==25){
    c=vec3(.41,.047,.014)*grit*(.28+.86*key)+gold*.36*exp(-abs(pos.y-beacon.y)*.065);
  }else if(kind==27){
    c=ashlar(p)*(.66+.9*key)+gold*.47*grit*exp(-length(vec2(local.x,pos.y-23.))*.119);
  }else if(kind==21){
    if(abs(pos.x-beacon.x)<60.) c=vec3(.06,.05,.042)*grit*(.35+key);
    c+=gold*.24*exp(-abs(pos.y-beacon.y)*.046);
    // The keeper's door, painted green under its lamp.
    if(shape.x==14. && shape.y==22.) c=vec3(.03,.082,.042)*(.5+.5*grit)*(.5+2.6*exp(-(22.-pos.y)*.11))*(1.-.5*joints(local.x,4.6,.2));
  }
  show(c,pos.z>500.?.5:1.);
}
`;
