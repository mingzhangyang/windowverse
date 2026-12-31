// The residential waterfront's own programs. Nothing here is compiled for the
// six cities, and nothing here branches on them: ../shaders lends the common
// prelude, the edge smoothing and the glow chain, the rest is this scene.
//
// Kinds: 1 message tower, 4 emitter, 5 far block, 6 ground, 7 dark structure
// and quay wall, 8 tree, 10 shopfront, 11 river, 42 plaster house, 43 stone,
// 44 apartment bays, 45 slate and metal, 46 floodlit crown, 47 glass rail,
// 48 stone beside addressed windows, 53–56 ferry, 57 railing.
import { bounce, fade, glass, joints, panes, rooms } from "../homeShaders";
import { common, DEPTH_A, DEPTH_B, finish as cityFinish, lookups } from "../shaders";
import { keepsakes } from "../keepsakes/shaders";
import { roomScale } from "../lights";

/** River level, and half the width of a bay pier, in world units. */
export const riverY = -27;
export const pierHalf = 1.65;

const shared = common + `
uniform vec3 sweep; // only .z, the mist, is used here
#define sunset moonTone
${fade}// Lamp position and flux in the cell of the quay that holds x. Keep in sync
// with the poles in build.ts.
vec2 quayLight(float x){
  float centre=(floor(x/street.x)+.5)*street.x;
  float lamp=centre+34.*sin(centre*.71);
  return vec2(lamp,2.2+1.1*sin(centre*.37));
}
// The blue hour in a direction. Sky, haze, glass and river all read this.
vec3 dusk(vec3 dir){
  float e=max(dir.y,0.);
  vec3 c=mix(skyHorizon,skyUpper,smoothstep(.0,.21,e));
  c=mix(c,skyTop,smoothstep(.19,.42,e));
  return c+vec3(.034,.017,.018)*fade(-.62,.12,dir.x)*(1.-smoothstep(.16,.42,e));
}
`;

export const sky = shared + `
uniform mat3 basis;
uniform float seconds;
in vec2 uv;
in vec3 ray;
uniform sampler2D vapor;
// Blurred levels of the baked clouds: soft bodies without speckle.
float vapour(vec2 st,float level){return textureLod(vapor,st,level).r;}
float slope(float x,float layer){
  float far=.196+.062*x+.036*smoothstep(.05,.25,x)+.02*smoothstep(.42,.56,x)-.05*fade(-.48,-.12,x);
  float mid=.132+.03*smoothstep(-.05,.3,x)+.052*smoothstep(.4,.57,x)-.02*fade(-.5,-.2,x);
  float near=.122+.045*smoothstep(-.1,.3,x)+.03*smoothstep(.4,.6,x)+.022*fade(-.56,-.3,x);
  return layer<.5?far:layer<1.5?mid:layer<2.5?near:.1+.03*smoothstep(.34,.62,x);
}
float crest(float x,float layer){
  float u=x+layer*3.7, h=slope(x,layer);
  h+=.022*(noise(vec2(u*6.5,layer))-.5)+.009*(noise(vec2(u*23.,4.))-.5);
  // Tree tops: single crowns a few pixels wide, some of them taller.
  float crowns=noise(vec2(u*330.,2.)), few=noise(vec2(u*41.,9.));
  return h+.0034*(.35+few)*sqrt(crowns)+.0012*noise(vec2(u*900.,7.));
}
void main(){
  vec3 dir=normalize(ray);
  float e=dir.y, x=dir.x/max(.2,-dir.z);
  vec3 c=dusk(dir);
  // Long, thin cloud drawn out by high wind, with clear sky between.
  vec2 st=vec2(x*.34+e*.62,e*1.5-x*.13)+seconds*vec2(.0005,.0001);
  float body=vapour(st,3.), veil=.6*vapour(st*vec2(1.,2.6)+.31,2.)+.4*vapour(st*vec2(2.1,6.)+.13,1.5);
  c*=.95+.12*smoothstep(.3,.7,body);
  c+=vec3(.075,.084,.098)*smoothstep(.53,.78,.4*body+.6*veil)*smoothstep(.1,.26,e);
  // The last of the sunset behind bars of dark cloud, low on the left.
  float low=exp(-sq((x+.6)/.21)-sq((e-.158)/.042));
  float bars=smoothstep(.34,.62,.55*vapour(vec2(x*.5,e*5.2),1.5)+.45*vapour(vec2(x*1.3,e*11.)+.4,1.));
  c=mix(c,sunset*mix(vec3(.8,1.,1.15),vec3(1.4,1.,.82),bars),low*(.22+.78*bars));
  float px=fwidth(e)*.8+1e-5;
  vec3 mist=mix(skyHorizon,hazeTone,.7);
  // No ridge reaches higher than .31 or lights a pixel above itself.
  // The nearest that stands here hides the rest: start from it.
  float tops[4]; int first=e>.33?4:3;
  for(;first<4;first--){
    // Well above it, whatever its trees do.
    tops[first]=slope(x,float(first))+.022<e-.034?-1.:crest(x,float(first));
    if(first==0||tops[first]-e>px) break;
  }
  for(int i=first;i<4;i++){
    float k=float(i), depth=tops[i]-e;
    if(depth<-.034) continue;
    // Every ridge is darker than the air above it and dissolves into the
    // mist lying at its foot, which drifts higher in some valleys.
    if(depth>-px){
      float lie=.45*noise(vec2(x*7.+k*5.,e*21.+k))+.35*noise(vec2(x*19.-k*3.,e*52.))+.066*k;
      vec3 wood=hazeTone*mix(vec3(.5,.68,.82),vec3(.7,.84,.9),.3*k);
      float leaves=noise(vec2(x*430.,e*620.+k*9.))*.6+noise(vec2(x*170.,e*330.))*.4;
      wood*=.86+.28*leaves;
      wood=mix(wood,mist*(1.+.1*lie),.95*smoothstep(-.012,.066,depth-.05*(1.-lie)+.012));
      // Sunset light in the air in front of the western hills.
      wood+=vec3(.055,.036,.05)*fade(-.62,-.3,x);
      c=mix(c,wood,smoothstep(-px,px,depth));
    }
    if(i==0 && x>.38 && x<.56){
      // One road along the far ridge: lamps in twos and threes, a few cars'
      // red lights, and two masts.
      float road=.2404-.133*(x-.42)+.0032*sin(x*71.)+.0014*sin(x*190.);
      float cell=(x-.4)/.0033, id=floor(cell);
      float r=hash(vec2(id,8.)), s=hash(vec2(id,21.));
      float d2=sq((fract(cell)-.5-.6*(hash(vec2(id,3.))-.5))*.0033)+sq(e-road-.0022*(s-.5));
      float on=step(0.,id)*step(id,44.)*step(.1,r)*(.4+2.4*r*r*r)*smoothstep(-.1,.4,noise(vec2(id*.21,5.)));
      c+=mix(vec3(1.7,.74,.27),vec3(1.7,.13,.07),step(.9,s))*on*(exp(-d2/4.2e-7)+.06*exp(-d2/8e-6));
      vec2 m1=vec2(x-.4585,e-road), m2=vec2(x-.4872,e-crest(.4872,0.));
      float mast=min(length(m1-vec2(0.,.0165)),length(m2-vec2(0.,.0225)));
      float low2=min(length(m1),length(m2-vec2(0.,.011)));
      c=mix(c,vec3(.03,.035,.06),.6*fade(0.,px,max(abs(m1.x)-.0002,max(-m1.y,m1.y-.0165))));
      c=mix(c,vec3(.03,.035,.06),.6*fade(0.,px,max(abs(m2.x)-.0004*(1.-m2.y/.03),max(-m2.y,m2.y-.0225))));
      c+=vec3(1.9,.17,.09)*(exp(-sq(mast/.0007))+.08*exp(-sq(mast/.003))+.5*exp(-sq(low2/.0006)));
    }
  }
  c=mix(c,mist*1.05,sweep.z*(.25+.6*exp(-max(0.,e)*5.)));
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),.75);
}`;

export const solidVS = `#version 300 es
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 center;
layout(location=3) in vec4 dimensions;
layout(location=4) in vec4 grid;
layout(location=5) in vec4 windowInfo;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform float ferryOffset, texel; // texel: height of a pixel, −1…1 over the frame
flat out vec4 shape, cells, pane;
flat out vec3 n;
flat out int kind;
out vec3 pos, local;
void main(){
  kind=int(center.w);
  shape=dimensions; cells=grid; pane=windowInfo;
  n=normal; local=vertex*dimensions.xyz;
  // Hipped roofs and hulls: grid.xy narrows the top edge in x and z.
  if(kind==45 || kind==53){
    if(vertex.y>0.) local.xz*=1.-grid.xy;
    n.y+=dot(abs(n.xz)*grid.xy,dimensions.xz)*.5/dimensions.y;
    n=normalize(n);
  }
  pos=center.xyz+local;
  if(kind>=53 && kind<=56) pos.x+=ferryOffset;
  vec3 view=basis*(pos-eye);
  gl_Position=vec4(view.xy*lens.xy+lens.zw*view.z,${DEPTH_A}*view.z${DEPTH_B},view.z);
  // A tree is one card facing the river. Drop the other five faces here.
  if((kind==8 || kind==57) && normal.z<.5) gl_Position=vec4(2.,2.,2.,1.);
  // A ledge between two floors that is a pixel or two high comes and goes as
  // the camera moves. By then the wall behind it paints the edge (floorEdge,
  // storey) and the ledge has taken on its colour.
  bool ledge=kind==48?dimensions.x>dimensions.y:kind==43&&grid.x!=0.;
  if(ledge && dimensions.y*lens.y<3.*texel*(basis*(center.xyz-eye)).z) gl_Position=vec4(2.,2.,2.,1.);
}`;

const surfaces = `
// Light on an edge, 1 at 0 and gone at h, averaged over a pixel x ± w.
float lip(float x,float h,float w){
  vec2 t=clamp(vec2(x+w,x-w)/h,0.,1.);
  t-=t*t*t*(1.-.5*t);
  return (t.x-t.y)*h/(2.*w);
}
// Half the width to average over. From afar two pixels: a line a pixel high
// then keeps its brightness wherever it falls between the rows.
float reach(float pixel){return max(.012,pixel*(.5+.5*smoothstep(.1,.5,pixel)));}
// Honed limestone: large slabs, a slightly different tone each, fine grain.
vec3 limestone(vec2 st){
  vec2 slab=st/vec2(9.,6.9);
  float tone=.88+.2*hash(floor(slab+.5))+.12*(noise(st*vec2(1.1,2.7))-.5);
  return stoneTone*tone*(1.-.34*joints(st.y,6.9,.1));
}
// The edge of a floor slab between two rows of windows: a lit nosing over a
// shaded edge. y: down from the windows above, gap: to those below. The
// colour is weighted by its share of the pixel, a.
vec4 floorEdge(float y,float gap,float deep,vec3 stone,vec3 near,float w){
  float on=band(y,0.,gap,w), nosing=lip(y,.62,w);
  vec3 c=stone*(.5+.2*deep)*(on-.45*band(y,.5*gap,gap,w))+stoneTone*(.4+.3*deep)*nosing;
  // Beside a stroke the stone steps back, so that the strokes keep their edges.
  return vec4(c*(1.-.4*min(1.,max(near.r,max(near.g,near.b))))+near*.05*nosing,on);
}
// The same on walls without addresses. y: up from the floor line.
vec3 storey(float y,vec3 stone,float w){
  return stone*mix(vec3(.24,.27,.32),vec3(.5),band(y,-1.05,1.05,w))+stoneTone*.45*lip(y,.6,w);
}
// What the windows see from there: a hint of the last rose in the east and
// blue above it, a hazy shore, the river. The returns between the towers look
// past the camera and catch the west.
vec3 across(vec3 d){
  vec2 at=d.xy/max(.3,abs(d.z));
  vec3 blue=dusk(d);
  if(d.z<0.) return blue*(.5+1.05*banks(at));
  vec3 rose=vec3(.034,.014,.02)*exp(-sq((at.y-.1)/.07));
  return prospect(at,blue*.5,blue*1.55+rose,hazeTone*.5,.026,vec3(1.5,.66,.2));
}
// Unlit windows: a dim room, a pale curtain here and there, and over it all
// the evening on the glass. s: what to average over, as shares of the pane.
vec3 glazing(vec2 e,float a,float b,vec2 s){
  vec3 view=normalize(pos-eye);
  bool three=b>.6;
  float bar=a>.5?.19:-.19, leaf=three?floor((e.x+.5)*3.):step(bar,e.x);
  vec3 c=wallTone*(.35+.4*fade(-.5,.1,e.y));
  float cloth=step(.56,b)*smoothstep(.1+.3*a,.16+.3*a,abs(e.x+.5*(a-.5)));
  c=mix(c,stoneTone*(.4+.1*sin(e.x*55.+a*20.)),.6*cloth);
  // Glass balustrade and its handrail on about half the balconies.
  float rail=step(.48,fract(a*7.3+b*3.1)), low=rail*smoothstep(-1.,1.,(e.y-.145)/max(.015,s.y));
  c+=across(mirrored(view,n,e,fract(a*3.7+b*5.3+leaf*.37)))*sheen(view,n)*(1.-.35*cloth)*(1.+.3*low);
  float sash=three?joints((e.x+.5)*3.,1.,.1):band(e.x,bar-.045,bar+.045,max(.015,s.x));
  c=mix(c,wallTone*.42,.8*sash*(1.-.6*low));
  return c+stoneTone*.36*rail*band(e.y,.114,.166,max(.014,s.y));
}
`;

export const solidFS = shared + `
flat in vec4 shape, cells, pane;
flat in vec3 n;
flat in int kind;
in vec3 pos, local;
uniform vec3 eye;
uniform sampler2D lamps;
uniform float bustle, focus; // focus: address of the opening shot's window
uniform vec4 lens;
${joints}${panes}${rooms}${glass}${surfaces}${keepsakes}
// Flat fronts of piers turn from the last light in the west to shade.
float relief(float width){
  float x=local.x/width;
  return (.98-.34*x)*(1.+.34*(1.-smoothstep(.0,.7,local.x+width*.5))-.42*smoothstep(-.8,.0,local.x-width*.5));
}
// Warm light climbing from the gardens, and what the quay lamps add low down.
vec3 fromBelow(){
  float dx=pos.x-quayLight(pos.x).x;
  return accent*(.62*exp(-max(0.,pos.y-20.)*.021)+.4/(1.+.004*(dx*dx+sq(pos.y-20.))));
}
#ifdef SHORE
// One tree per card: seven leafy clumps, the nearest one at each pixel gives
// the normal, so clumps shade each other and lamps light them from below.
// Whole seeds mark a roof garden, lit by the terrace instead of the quay.
vec3 tree(vec2 q,float value){
  float seed=fract(value), size=shape.y;
  bool roof=value>=1.;
  vec2 st=pos.xy+seed*57.;
  float spray=noise(st*.15), leaf=noise(st*.43+spray*2.), tip=noise(st*1.05);
  vec2 w=q+(vec2(spray,leaf)-.5)*.1+(vec2(tip,leaf)-.5)*2.4/size;
  w*=1.3;
  float turn=seed*6.283, high=-1.;
  vec2 arm=vec2(cos(turn),sin(turn));
  vec3 bulge=vec3(0.,0.,1.);
  for(int i=0;i<11;i++){
    float k=float(i), reach=.108*sqrt(k*1.15);
    float vary=fract(seed*9.7+k*.618);
    vec2 at=vec2(arm.x*reach*1.15,.11+arm.y*reach*(.8+.35*seed));
    float R=.2-.0085*k+.06*vary;
    vec2 d=(w-at)/R;
    float z2=1.-dot(d,d), z=z2>0.?sqrt(z2)*R+.035*vary:-1.;
    if(z>high){ high=z; bulge=vec3(d,sqrt(max(0.,z2))); }
    arm=mat2(-.7374,.6755,-.6755,-.7374)*arm;
  }
  float lean=(fract(seed*5.3)-.5)*.16;
  float bole=abs(q.x-lean*(q.y+.5))-.013-.02*fade(-.5,-.3,q.y);
  bole=min(bole,abs(abs(q.x-lean*.4)-.42*max(0.,q.y+.24))-.007);
  bool wood=high<0.;
  if(wood && (bole>0. || q.y>.16)) discard;
  if(!wood && bulge.z<.62 && tip*.5+leaf*.5<.43) discard;
  vec3 N=normalize(bulge+vec3(spray-.5,leaf-.5,.12)*.9);
  vec2 lamp=quayLight(pos.x);
  vec3 L=vec3(lamp.x-pos.x,25.-pos.y,9.);
  if(roof) L=vec3(size*(seed-.5),-size*.4,size*.3);
  float d2=dot(L,L);
  float pool=roof?.95*fade(-.1,.45,q.y):lamp.y/(1.+d2*.0058)+.46*exp(-max(0.,pos.y-6.)*.017);
  float facing=max(0.,.12+.88*dot(N,L)/sqrt(d2));
  float grain=.3+1.05*leaf*tip+.5*tip;
  // Shaded depths, a little sky on the crowns, gold where a lamp is near.
  float open=smoothstep(.1,.85,bulge.z);
  vec3 c=vec3(.0044,.0074,.0076)+vec3(.0155,.0215,.019)*max(0.,N.y)*(.4+N.y)*open;
  c+=vec3(.27,.18,.034)*pool*facing*(.1+.9*spray)*(.35+.65*open);
  c*=grain;
  if(wood) c=vec3(.011,.0105,.0105)+vec3(.12,.06,.018)*pool*.5;
  return c;
}
#else
${bounce}
// Windows without an address: podium, penthouses, houses, side walls.
vec3 flats(vec2 st,vec2 bay,vec2 open,float seed,vec3 wall,float share,vec2 ray){
  vec2 g=st/bay, id=floor(g), f=fract(g)-.5;
  float a=hash(id+seed*17.3), b=hash(id.yx+seed*31.7+4.);
  float home=hash(vec2(floor(id.x*.5),id.y)+seed*53.);
  vec2 d=(abs(f)-open*.5)*bay;
  float sd=max(d.x,d.y), aa=max(.02,.55*max(fwidth(st.x),fwidth(st.y)));
  float inside=1.-smoothstep(-aa,aa,sd);
  vec2 e=f/open;
  e.y=-e.y;
  float px=open.x*bay.x/max(.0001,fwidth(st.x));
  float w=reach(fwidth(st.y));
  vec3 glass=glazing(e,a,b,w/(open*bay));
  if(home>1.-(seed>=8.?.05:share)) glass=room(e,ray,a,b,warmRoom,smoothstep(3.,10.,px))*(.26+.6*a);
  // Sill catches light, the lintel shades the top of the opening.
  wall*=f.y<0.?1.+.4*lip(d.y,.8,w):1.-.3*lip(d.y,1.1,w);
  glass*=1.-.45*fade(-.5,-.32,e.y);
  return mix(wall,glass,inside);
}
#endif
void main(){
  if(kind==11){ pixel=vec4(.5*sqrt(waterDeep),0.); return; }
  vec2 wall=vec2(n.x==0.?local.x:local.z,-local.y);
  vec2 span=vec2(n.x==0.?shape.x:shape.z,shape.y);
  vec2 p=wall+span*.5; // from the top left, y down
  float edge=min(p.x,span.x-p.x), up=pos.y;
  float top=step(.5,n.y);
  float haze=1.-exp(-max(0.,street.z-pos.z-70.)*.00125);
  vec2 ray=(pos.xy-eye.xy)*vec2(1.,-1.)/max(1.,eye.z-pos.z);
  // Diffuse sky: most on what faces up, least on returns and soffits.
  float ambient=n.y>.5?1.35:n.y<-.5?.3:n.z>.5?1.:n.x<0.?.74:.5;
  vec3 c=wallTone;
  // Alpha as in ../shaders: .96 marks window grids, filtered here already.
  float mark=(kind==1||kind==5||kind==44)&&n.z>.5?.96:1.;
#ifdef SHORE
  if(kind==8){
    c=tree(local.xy/shape.xy,shape.w);
  } else if(kind==57){
    // Quay railing: posts, a hand rail and thin bars that fade with distance.
    float post=joints(pos.x,14.,.42), bar=joints(pos.x,1.7,.13);
    float rail=max(1.-step(.62,p.y),joints(p.y-shape.y*.62,99.,.16));
    float solid=max(max(post,rail),.55*bar);
    if(solid<.3) discard;
    float dx=pos.x-quayLight(pos.x).x;
    c=vec3(.026,.027,.033)+accent*.13/(1.+dx*dx*.012);
  } else if(kind==54){
    // Saloon: tall panes between pale posts, passengers against the light.
    vec2 q=vec2(fract(p.x/7.6),p.y/shape.y);
    float k=hash(vec2(floor(p.x/7.6),4.));
    float open=smoothstep(.07,.13,min(q.x,1.-q.x))*smoothstep(.13,.2,q.y)*(1.-smoothstep(.7,.76,q.y));
    vec3 inside=room(vec2(q.x-.5,(q.y-.44)*1.6),vec2(0.),k,fract(k*7.),warmRoom,.6)*(.5+.5*k);
    inside*=1.-.75*step(.47,q.y)*step(abs(q.x-.35-.3*k),.13)*step(.3,k);
    c=mix(vec3(.075,.063,.054)*ambient,inside,open);
  } else if(kind==56){
    float ring=length(local.xy/shape.xy);
    if(ring>.5 || ring<.27) discard;
    c=mix(vec3(.5,.075,.02),vec3(.42),step(abs(local.x*local.y),.71));
  } else if(kind==55) c=vec3(3.8,.17,.03);
  else {
    // Hull and deckhouse trim: value 0 is black paint, 1 is cream.
    c=mix(vec3(.012,.014,.02),vec3(.082,.071,.064),min(shape.w,1.))*ambient;
    c+=accent*.05*shape.w*(1.-top);
  }
#else
  if(kind==1 && n.z>.5){
    vec2 cell=(p-cells.xy-.5*pane.xy)/cells.zw;
    vec2 id=floor(cell+.5), q=(cell-id)*cells.zw;
    // However small the frame, a dark pixel stays between two windows.
    vec2 size=min(pane.xy,cells.zw-1.7*fwidth(p));
    float rows=floor(shape.w), bays=floor(fract(shape.w)*10.+.5);
    bool valid=id.x>=0.&&id.x<pane.z&&id.y>=0.&&id.y<rows;
    // Piers stand on column lines 2, n-2 and evenly between. They take a
    // little of the window on either side, so bays read as bays.
    float inner=pane.z-4., j=clamp(floor((cell.x-1.5)*bays/inner+.5),0.,bays);
    float pier=abs(cell.x-1.5-floor(inner*j/bays+.5))*cells.z-${pierHalf};
    vec2 d=abs(q)-size*.5;
    float sd=max(max(d.x,d.y),-pier);
    float aa=max(.02,.55*max(fwidth(p.x),fwidth(p.y))), w=reach(fwidth(p.y));
    // Down from the lower edge of the windows above, and which floor that is.
    float below=step(0.,q.y), gap=cells.w-size.y, y=q.y+cells.w*(1.-below)-.5*size.y;
    float deep=step(.5,fract((id.y+below)/3.)*3.-1.);
    // Glass, and glass without its frame, as shares of the pixel.
    float side=max(d.x,-pier), clear=1.-smoothstep(-aa,aa,side);
    float inside=valid?clear*(1.-band(y,0.,gap,w)):0.;
    float frame=1.-(1.-smoothstep(-aa,aa,side+.5))*(1.-band(y,-.5,gap+.5,w))/max(.001,inside);
    float a=hash(id+pane.w*.37), b=hash(id.yx+pane.w*.71+9.);
    if(inside<.999){
      // Floor slabs, deeper every third floor. Mullion strips stay darker
      // than the piers.
      vec3 stone=limestone(pos.xy), near=bounce(cell,vec2(pane.z,rows),pane.w,vec2(0.));
      vec4 slab=floorEdge(y,gap,deep,stone,near,w);
      // Of the wall in this pixel, the slab's part and the mullion's.
      c=(slab.rgb+stone*vec3(.24,.27,.32)*(1.-slab.a)*(1.-clear*float(valid)))/max(.001,1.-inside);
      c=mix(c,stone*.95,1.-smoothstep(-aa,aa,pier));
      c+=stoneTone*fromBelow()*.8;
      if(edge<cells.x) c=stone*.9+stoneTone*fromBelow();
      c+=near*.05*(1.-.45*fade(-1.,1.5,pier));
    }
    if(inside>.001){
      int index=int(pane.w+id.y*pane.z+id.x);
      vec4 data=texelFetch(lamps,ivec2(index&255,index>>8),0);
      float power=round(data.a*255.);
      vec3 ink=data.rgb*data.rgb;
      vec2 fine=max(vec2(.012),.5*fwidth(p)), e=within(q,.5*size,fine)/size;
      float px=size.x/max(.0001,fwidth(p.x)), detail=smoothstep(3.5,11.,px);
      // Behind a lamp at full light nothing shows of the glass.
      vec3 glass=power>=208.?vec3(0.):glazing(e,a,b,w/size);
      // Painted frame just inside the opening.
      glass=mix(glass,stoneTone*.4,.75*frame);
      glass*=(1.-.4*fade(-.5,-.3,e.y))*(.6+.4*smoothstep(0.,4.5,pier));
      if(power>=128.){
        float light=(power-128.)/127.;
        vec3 lit=room(e,ray,a,b,burn(ink),detail,2.*fine/size)*(.95+.55*fract(a*5.+b*3.));
        lit*=1.-.5*frame*detail;
        glass=mix(glass,lit,min(1.,light*1.6))*mix(1.,light,step(.625,light));
        // Everything a text pane covers is light, but for a hair around it.
        vec2 lamp=.5*size-.65*fine;
        inside=band(q.x,-lamp.x,lamp.x,fine.x)*band(q.y,-lamp.y,lamp.y,fine.y)*clamp(.5+.5*pier/fine.x,0.,1.);
      } else if(power>0.){
        // Homes go dark while the writing is up. A few stay on, in ones and
        // twos; while the city is busy every addressed window counts.
        float home=hash(vec2(floor((id.x+floor(4.*hash(vec2(id.y,pane.w))))*.5),id.y)+pane.w);
        float close=smoothstep(.03,.062,size.x*lens.x/max(1.,eye.z-pos.z));
        float stay=mix(smoothstep(.82,.86,home),1.,max(close,bustle));
        // Beside a stroke they turn down, so that no letter gains a window.
        vec3 text=vec3(0.);
        if(stay>0.) for(int k=0;k<8;k++){
          int m=k<4?k:k+1;
          text=max(text,emission(id+vec2(m%3-1,m/3-1),vec2(pane.z,rows),pane.w));
        }
        stay*=1.-.86*min(1.,2.*max(text.r,max(text.g,text.b)))*(1.-close);
        float level=power/${roomScale.toFixed(1)}*stay*(.55+.75*a*a);
        vec3 tone=mix(ink,vec3(1.,.55,.21),.78);
        vec3 lit=level>0.?room(e,ray,a,b,mix(burn(ink),vec3(1.,.46,.12),.8),detail,2.*fine/size):vec3(0.);
        if(close>0.){
          // Near enough to look in: a lamp, someone at a desk, drawn curtains.
          // The room slides behind the frame as the camera moves.
          vec2 in3=vec2(e.x+ray.x*.5,(e.y+ray.y*.25)*size.y/size.x);
          float soft=1.5/px, tall=.5*size.y/size.x;
          // Every home is furnished its own way. The window the letter opens
          // on is the one where somebody is sure to be sitting.
          float own=1.-step(.5,abs(float(index)-focus)), what=found(index), shift=(1.-own)*.3*(b-.62);
          in3.x+=shift;
          vec2 bulb=in3-vec2(.17,.33);
          float lamp=1./(1.+dot(bulb,bulb)*11.);
          vec3 inner3=mix(tone*tone*.42,tone*1.75,lamp);
          inner3*=1.-.35*smoothstep(-.1,-.1-soft,in3.y+.52)*step(abs(in3.x+.2),.13);
          float shadeH=clamp((in3.y-.17)/.17,0.,1.);
          float shade=fade(0.,soft,abs(in3.x-.17)-(.06+.07*shadeH))*step(.17,in3.y)*step(in3.y,.34);
          inner3=mix(inner3,mix(tone,vec3(1.),.4)*3.1,shade);
          float person=min(length((in3-vec2(-.13,.28))*vec2(1.12,1.))-.085,
            max(length((in3-vec2(-.15,.7))*vec2(1.,.72))-.235,in3.y-.7));
          inner3=mix(inner3,tone*(.05+.3*exp(-abs(person)*42.)*smoothstep(-.21,-.03,in3.x)),fade(-soft,soft,person)*max(own,step(.6,fract(a*13.7))*step(guest,0.)));
          inner3*=1.-.86*smoothstep(.56-soft,.56+soft,in3.y);
          float hem=.33-.06*cos(in3.y*1.7)-(1.-own)*.17*fract(b*9.1);
          float cloth=smoothstep(hem-soft,hem+soft,abs(e.x));
          inner3=mix(inner3,mix(tone*tone,tone,.5)*(.42+.5*lamp)*(.7+.3*sin(abs(e.x)*88.+2.*sin(e.y*5.))),cloth*.93*aside(e.x));
          inner3=settle(inner3,e,ray,tall,tall-.05,tone,1./px);
          if(what>=0.) inner3=keepsake(vec2(e.x+ray.x*.12,(e.y+ray.y*.12)*size.y/size.x),tall,what,tone,1./px);
          vec2 bar=vec2(abs(e.x),abs(e.y+.24)*size.y/size.x);
          float sash=max(smoothstep(.462-soft,.462+soft,bar.x),smoothstep(tall-.05-soft,tall-.05+soft,abs(e.y)*size.y/size.x));
          if(what<0.) sash=max(sash,1.-smoothstep(.016,.016+soft,min(bar.x,bar.y)));
          lit=mix(lit,mix(inner3,stoneTone*.5,sash),close);
          level=mix(level,power/${roomScale.toFixed(1)},close);
        }
        lit*=mix(vec3(1.),vec3(1.,.86,.62),(1.-close)*fade(.3,1.1,level));
        glass=mix(glass,lit*level*(1.-.5*frame*(1.-close)),clamp(level*3.,0.,1.));
      }
      c=cover(c,glass,inside);
    }
  } else if(kind==48){
    // Piers, slabs and jambs beside addressed windows, in full relief.
    bool across=shape.x>shape.y;
    c=limestone(across?pos.xy:vec2(n.x==0.?pos.x:pos.z*1.7,up))*ambient*shape.w;
    if(across) c*=.72+.55*(1.-smoothstep(.0,.5,p.y));
    else c*=(1.-.3*joints(up-cells.y+.5*cells.w,cells.w,.22))*(n.z>.5?relief(span.x):1.);
    c+=stoneTone*fromBelow()*shape.w*(.8+.6*abs(n.x));
    // cells: first pane centre and pitch; pane: columns, rows, first address.
    vec2 cell=(pos.xy-cells.xy)*vec2(1.,-1.)/cells.zw;
    // Uplights in the planting catch the tower's corners.
    if(!across && span.x>5.) c+=vec3(.6,.235,.078)*1.1*exp(-max(0.,up-84.)*.055)*(n.z>.5?relief(span.x):.4);
    vec3 near=bounce(cell,pane.xy,pane.z,n.xy*vec2(1.,-1.));
    c+=near*(.045+.1*abs(n.y)+.09*abs(n.x))/(1.+sq((pos.z-street.z)*.4));
    if(across && n.z>.5){
      // pane.w: from the windows above to those below, with this ledge halfway.
      float deep=step(.5,fract((floor(cell.y)+1.)/3.)*3.-1.), solid=smoothstep(3.,5.,shape.y/fwidth(p.y));
      vec4 slab=floorEdge(.5*pane.w-local.y,pane.w,deep,limestone(pos.xy),near,reach(fwidth(p.y)));
      c=mix(slab.rgb/max(.001,slab.a)+stoneTone*fromBelow()*.8+near*.05,c,solid);
      if(solid<.5) mark=.96;
    }
  } else if(kind==1){
    // Returns between the towers: piers and ordinary windows.
    vec2 st=vec2(p.x,up);
    c=flats(st,vec2(11.,10.36),vec2(.5,.66),shape.x,limestone(vec2(pos.z,up))*ambient,.1,ray);
    c*=.86;
    c+=stoneTone*fromBelow();
    if(top>.5) c=wallTone*1.3;
  } else if(kind==5){
    // The city behind. shape.w is the storey height, cells: bay width, share
    // of lit rooms, finish, seed.
    float seed=cells.w, finish=cells.z;
    float count=max(1.,floor(span.x/cells.x+.5)), storeys=max(1.,floor(span.y/shape.w+.5));
    vec2 bay=p/span*vec2(count,storeys), id=floor(bay), q=fract(bay)-.5, w=fwidth(bay);
    // Fronts are symmetrical: what a column is, its mirror image is too.
    float column=hash(vec2(min(id.x,count-1.-id.x),seed*61.));
    if(finish>2.5) c=vec3(2.6,.16,.05);
    else if(finish>1.5){
      vec3 plaster=mix(stoneTone*.7,vec3(.05,.055,.072),.62)*(.92+.16*noise(pos.xy*.3))*ambient;
      c=flats(vec2(p.x,span.y-p.y),span/vec2(count,storeys),vec2(column<.3?.4:.74,.62),seed,plaster,n.z>.5?cells.y:.06,ray);
    } else {
      vec3 body=mix(vec3(.03,.049,.09),vec3(.105,.116,.168),finish)*(.82+.36*fract(seed*7.3))*ambient;
      body*=1.12-.3*(local.x/shape.x+.5)*n.z;
      // Columns are blank piers, stair windows, wide rooms with a balcony,
      // or a dark recess from roof to ground.
      float stair=step(.18,column)*step(column,.42), recess=step(.8,column), blank=step(column,.18);
      vec2 half2=mix(mix(vec2(.33,.3),vec2(.2,.24),stair),vec2(.4,.5),max(recess,finish*step(.62,column)))*(1.-blank);
      vec2 open2=clamp((half2-abs(q))/max(w,vec2(.001))+.5,0.,1.);
      float wide=smoothstep(.4,.9,max(w.x,w.y)), open=mix(open2.x*open2.y,4.*half2.x*half2.y,wide)*n.z;
      vec3 glass=mix(body*.42,hazeTone*vec3(.3,.4,.5),.6);
      c=mix(body*(1.-.5*recess)*(.8+.42*blank+.3*fract(column*17.)),glass,open*(.85-.2*finish));
      // A pale rib between columns, a dark joint where the wing turns back.
      c*=1.+.22*clamp((abs(q.x)-.43)/max(w.x,.001)+.5,0.,1.)*(1.-smoothstep(.3,.7,w.x))*n.z;
      c*=1.-.4*(1.-smoothstep(.5,1.6,edge))*n.z;
      // Balcony edges catch the sky above a line of shade.
      float slab=clamp((.1-abs(q.y-.42))/max(w.y,.001)+.5,0.,1.)*(1.-wide);
      c*=1.+slab*(1.-stair)*(1.-blank)*(.3-.16*finish)*n.z;
      // Homes above one another keep the same hours: light runs in columns.
      float a=hash(id+seed*37.), home=hash(vec2(id.x,floor(id.y*.5))+seed*91.);
      float string=hash(vec2(id.x,seed*23.));
      float rate=cells.y*(.25+2.4*string*string+1.7*stair*step(.4,string));
      float on=step(1.-rate,.35*home+.65*a), level=fract(a*57.);
      vec3 glow=mix(vec3(.74,.33,.12),vec3(.5,.42,.34),step(.72,fract(a*13.+string)))*(.2+1.5*level*level*level);
      // Only part of a wide opening is the lit room.
      vec2 lamp2=clamp((min(half2,vec2(.23,.3))-abs(q-vec2(.1*(a-.5),0.)))/max(w,vec2(.001))+.5,0.,1.);
      c+=glow*mix(lamp2.x*lamp2.y*on*(1.-blank),rate*.1,wide)*(1.-.5*recess)*n.z;
      if(top>.5) c=body*1.2;
    }
    haze=min(haze,.68);
    // Mist and street light at the foot of everything, gold in places.
    if(finish<2.5){
      float foot=exp(-max(0.,up-(finish>1.5?80.:124.))*.024), street2=smoothstep(.45,.8,noise(vec2(pos.x*.021,pos.z*.01)));
      c=mix(c,vec3(.09,.097,.142),(finish>1.5?.08:.42)*foot);
      c+=vec3(.26,.105,.034)*foot*(.12+.88*street2)*(finish>1.5?.25:.8);
      // Below the crowns of the trees on the rise it is simply dark.
      if(finish<1.5) c=mix(vec3(.012,.017,.022),c,smoothstep(84.,122.,up));
    }
  } else if(kind==42){
    // Plaster houses on the quay, under slate.
    vec3 plaster=mix(stoneTone*.5,vec3(.036,.037,.045),.6)*(.94+.14*noise(pos.xy*.35))*ambient;
    plaster*=.8+.2*smoothstep(0.,4.,p.y);
    c=flats(vec2(p.x,shape.y-p.y),vec2(span.x/max(1.,floor(span.x/17.+.5)),span.y/max(1.,floor(span.y/16.+.5))),
      vec2(.58,.6),shape.w,plaster,n.z>.5?.45:.1,ray);
    c+=stoneTone*fromBelow()*.45;
  } else if(kind==44){
    vec3 stone=limestone(pos.xy)*ambient;
    if(cells.x>0.){
      // Between piers: the tower's own dark strips and pale floor edges.
      stone=storey((fract((shape.y-p.y)/cells.y+.5)-.5)*cells.y,stone,reach(fwidth(p.y)));
    } else stone*=.72;
    c=flats(vec2(p.x,shape.y-p.y),cells.x>0.?cells.xy:vec2(12.7,12.9),vec2(.74,.7),shape.w,stone,cells.x>0.?.17:.3,ray);
    c+=stoneTone*fromBelow()*.7;
    c*=1.-.3*(1.-smoothstep(0.,4.,p.y));
  } else if(kind==43){
    c=limestone(vec2(n.x==0.?pos.x:pos.z*1.7,up))*ambient*(.55+.45*min(shape.w,1.4));
    if(n.z>.5 && span.y>span.x) c*=relief(span.x);
    c+=stoneTone*fromBelow()*(.7+.5*shape.w);
    // cells.x: how far the floor line runs below the middle of a ledge.
    if(cells.x!=0. && n.z>.5){
      float solid=smoothstep(3.,5.,shape.y/fwidth(p.y));
      c=mix(storey(local.y+cells.x,limestone(pos.xy),reach(fwidth(p.y)))+stoneTone*fromBelow()*.7,c,solid);
      if(solid<.5) mark=.96;
    }
  } else if(kind==46){
    // Floodlit from the ledge below: gold at the lamps, stone at the top.
    float rise=shape.y-p.y, lampX=abs(fract(wall.x/9.+.5)-.5)*9.;
    float flute=.55+.45*smoothstep(.04,.3,abs(fract(pos.x/4.6)-.5));
    float wash=2.5*exp(-rise*.13)*(.6+.6*exp(-sq(lampX)*.16))+.4*exp(-rise*.05);
    c=limestone(pos.xy)*ambient*.8+vec3(.6,.235,.078)*wash*mix(1.,flute,.35)*(n.z>.5?relief(span.x):.4);
    if(shape.w>.5){
      // The glazed shaft: a lit stair behind mullions, fading as it climbs.
      float bars=max(joints(p.x,span.x/5.,.32),.8*joints(rise,5.2,.26));
      vec3 lit=vec3(1.,.47,.13)*(1.5*exp(-rise*.17)+.17*exp(-rise*.03))*(.72+.5*noise(pos.xy*vec2(.5,.22)));
      c=mix(wallTone*.9+lit,stoneTone*.5+lit*.25,bars);
    }
    if(top>.5) c=stoneTone*.9;
  } else if(kind==45){
    // Slate and dark metal. Roof courses run with the slope.
    c=vec3(.0165,.0245,.038)*ambient*(1.-.28*joints(p.y,2.1,.16))*(.88+.24*hash(floor(pos.xy/vec2(3.,2.1))));
    c=mix(c,stoneTone*.7*ambient,min(shape.w,1.));
    c+=stoneTone*fromBelow()*.1;
  } else if(kind==47){
    c=wallTone*1.1+cool*.016+cool*.05*band(p.y,0.,.5,reach(fwidth(p.y)));
  } else if(kind==4){
    c=accent*shape.w;
    if(shape.w>=1.) c=mix(accent*1.4,vec3(1.,.86,.62)*2.,1.-smoothstep(.1,.6,length(wall/span)))*shape.w;
  } else if(kind==10){
    // Shops and cafés at street level: bright, shallow, half hidden by trees.
    float bay=p.x/11.;
    vec2 q=vec2(fract(bay)-.5,p.y/span.y-.5);
    float k=hash(vec2(floor(bay),shape.w*7.));
    c=room(q*vec2(1.05,1.),ray,k,fract(k*7.7),warmRoom,.8)*(.35+.75*k);
    c=mix(stoneTone*.5,c,fade(.44,.5,abs(q.x))*fade(.4,.5,abs(q.y)));
  } else if(kind==6){
    vec2 lamp=quayLight(pos.x);
    vec2 d=vec2(lamp.x-pos.x,pos.z-street.y);
    c=vec3(.03,.032,.04)+accent*.3*lamp.y/(1.+dot(d,d)*.02);
    c=mix(c,hazeTone*.6,fade(-260.,-60.,pos.z));
  } else if(kind==7 && shape.w>0.){
    // Embankment: coursed stone, damp below, warm under each lamp.
    vec2 st=vec2(pos.x/17.+.5*floor(p.y/5.4),p.y/5.4);
    float block=hash(floor(st));
    c=vec3(.0175,.021,.03)*(.6+.35*block+.6*noise(pos.xy*vec2(.13,.4)))*(.75+.4*noise(pos.xy*vec2(.9,1.6)));
    c*=1.-.42*max(joints(p.y,5.4,.13),joints(pos.x+8.5*floor(p.y/5.4),17.,.13));
    vec2 lamp=quayLight(pos.x);
    c+=accent*lamp.y*.022/(1.+sq((pos.x-lamp.x)*.07))*exp(-p.y*.13);
    c*=.5+.5*smoothstep(shape.y,shape.y*.55,p.y);
    c+=stoneTone*.3*(1.-smoothstep(.6,1.3,p.y));
  } else {
    c=vec3(.02,.021,.026)*ambient+accent*.06*exp(-sq((pos.y-25.)*.12));
  }
#endif
  // Aerial perspective towards the air behind; mist lies low over the river.
  if(haze>.004) c=mix(c,mix(hazeTone,skyHorizon,.35*smoothstep(0.,300.,up)),haze);
  if(sweep.z>0.){
    float fog=sweep.z*(1.-exp(-max(0.,length(pos-eye)-260.)*.0012))*(.22+.78*exp(-max(up,0.)*.006));
    c=mix(c,mix(skyHorizon,hazeTone,.5),(kind==1?.2:.86)*fog);
  }
  pixel=vec4(sqrt(max(c,vec3(0.)))*.5+dither(),mark);
}`;

export const shoreFS = solidFS.replace("\n", "\n#define SHORE\n");

const silhouette = cityFinish.slice(cityFinish.indexOf("vec4 silhouette("), cityFinish.lastIndexOf("void main(){"));

export const finish = shared + `
in vec2 uv;
in vec3 ray;
uniform sampler2D scene, small, mediumGlow, wideGlow, weather;
uniform vec3 eye;
uniform mat3 basis;
uniform vec4 lens;
uniform float seconds, wet, bloom;
uniform vec4 spot;
uniform vec3 riverfront; // ferry xz, centre of the waterfront
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
vec3 decode(vec3 c){return c*c*4.;}
${lookups}vec2 onScreen(vec3 p){vec3 v=basis*(p-eye);return v.z>1.?.5+.5*(v.xy/v.z*lens.xy+lens.zw):vec2(-9.);}
// Waves keep a similar size on screen from the quay to the frame's lower
// edge, growing half as fast as perspective would make them. The coordinates
// are fixed to the water, in pixels of the resting 1080 px shot.
vec2 waves(vec2 at){
  float y=146500./max(90.,1110.-at.y), k=sqrt(y/132.);
  return vec2((at.x-riverfront.z)*y*.00658/k,264.*k);
}
// Weather.gb holds the slopes of a seamless height field. The pixel's own
// footprint picks the mip, so far waves fade instead of sparkling.
vec2 ripples(vec2 st,vec2 dx,vec2 dy,vec2 tile,vec2 drift){
  return textureLod(weather,(st+drift*seconds)/tile,mip(dx/tile,dy/tile)).gb-.5;
}
vec3 river(vec3 hit,vec3 view,vec2 dx,vec2 dy){
  vec2 at=hit.xz, st=waves(at), sx=waves(at+dx)-st, sy=waves(at+dy)-st;
  float reach=max(0.,hit.z);
  mat2 cross2=mat2(.998,-.055,.055,.998);
  vec2 chop=ripples(cross2*st,cross2*sx,cross2*sy,vec2(330,27),vec2(3.1,-1.7));
  vec2 fine=ripples(st+chop*2.,sx,sy,vec2(171,17),vec2(-4.3,-2.3));
  // Lanes of calmer and rougher water, slow and wide.
  float lane=textureLod(weather,st/vec2(2300.,410.)+seconds*vec2(.0011,-.002),3.).r;
  float gust=(.72+.6*smoothstep(.34,.66,lane))*(1.+wet*.6);
  float crest2=(1.05*chop.y+1.2*fine.y)*gust;
  float drift=(.8*chop.x+.9*fine.x)*gust;

  // The ferry's wake: fronts spreading from the stern.
  vec2 boat=at-riverfront.xy;
  float aft=max(0.,boat.x-36.);
  float side=abs(boat.y)-7.-.085*aft;
  float wash=smoothstep(0.,22.,aft)*exp(-aft*.0042);
  float front=wash*exp(-abs(side)/(3.+.02*aft));
  crest2+=front*.4*sin(side*.6+chop.x*9.);

  // Rough water draws every light out into a column as long as the river is
  // wide. Gather the bank from the gardens to the roofs along this column.
  float turn=view.x/max(.1,-view.z);
  float foot=hit.x+turn*(hit.z-street.z)+drift*13.;
  vec3 bank=vec3(0.);
#ifndef NO_BLOOM
  vec3 below=basis*(vec3(foot,30.+16.*crest2,street.z)-eye);
  for(int i=0;i<8;i++){
    vec2 s=rise(below,52.*float(i));
    if(abs(s.x-.5)<.499 && abs(s.y-.5)<.499) bank+=decode(textureLod(wideGlow,s,0.).rgb);
  }
#endif
  bank*=.125;
  float facet=clamp(.5+2.7*crest2,0.,1.7), dark=1.-smoothstep(.0,.55,facet);
  vec3 fromSky=dusk(normalize(vec3(view.x,-view.y+.16+.3*crest2,view.z)));
  float fresnel=.05+.42*sq(sq(clamp(1.+view.y,0.,1.)));
  vec3 c=waterDeep*(.66+.46*facet)+fromSky*fresnel*(.2+.34*facet);
  c*=1.-.3*dark;
  // Lit facets catch the towers; the troughs between them stay dark. Lamp
  // light deepens on its way over the water.
  float catchLight=smoothstep(.12,1.25,facet);
  float glint=.3+1.25*catchLight*catchLight;
  vec3 gold=max(vec3(0.),bank-hazeTone*.8);
  float flux=max(gold.r,max(gold.g,gold.b));
  gold=mix(gold/max(flux,.001),vec3(1.,.47,.1),.86)*flux*flux/(flux+.045);
  c+=gold*glint*3.3*(.7+.3*exp(-reach*.003));

  // Quay lamps: narrow, bright columns broken by the same facets.
  float toQuay=hit.x+turn*(hit.z-street.y)+drift*(9.+reach*.02);
  float start=floor(toQuay/street.x-.5), spec=0.;
  for(int j=0;j<2;j++){
    vec2 lamp=quayLight((start+float(j)+.5)*street.x);
    float u=(toQuay-lamp.x)/(9.5+reach*.004);
    spec+=lamp.y*exp(-u*u);
  }
  c+=accent*vec3(1.,.9,.7)*spec*glint*.36*exp(-reach*.0016);
  // The embankment darkens the first metres of water.
  c*=.45+.55*smoothstep(0.,40.,reach);
  float deck=abs(at.x-riverfront.z-493.);
  c*=1.-.5*(1.-smoothstep(74.,84.,deck))*exp(-abs(at.y-38.)*.05);

  // Under the boat: its hull, then its lit saloon, stretched and broken.
  float bx=boat.x+turn*(boat.y-10.)+drift*22., by=boat.y-10.;
  float under=(1.-smoothstep(40.,47.,abs(bx)))*step(0.,by);
  c=mix(c,waterDeep*.5,under*exp(-by*.05)*.9);
  float panes=.35+.65*smoothstep(.1,.3,abs(fract(bx/7.6)-.5));
  c+=warmRoom*under*panes*.7*glint*smoothstep(6.,26.,by)*exp(-by*.0085)*(1.-smoothstep(33.,40.,abs(bx)));
  float foam=front*smoothstep(.45,1.1,facet+.5*noise(at*vec2(.3,.9)));
  float bow=exp(-sq((boat.x+43.)/7.)-sq((abs(boat.y)-9.)/4.));
  return c+vec3(.2,.24,.31)*(.62*foam+.16*wash*exp(-abs(boat.y)*.12)*facet+.5*bow*facet);
}
vec3 surface(vec3 rx,vec3 ry){
#ifdef NO_WATER
  return waterDeep;
#else
  vec3 view=normalize(ray);
  float down=min(-.0001,ray.y), t=(${riverY.toFixed(1)}-eye.y)/down;
  vec3 hit=eye+ray*t;
  vec2 dx=(rx-ray*rx.y/down).xz*t, dy=(ry-ray*ry.y/down).xz*t;
  vec3 c=river(hit,view,dx,dy);
  return mix(c,mix(skyHorizon,hazeTone,.5),.5*sweep.z*exp(-max(0.,hit.z)*.005));
#endif
}
${silhouette}
// A branch on the near bank, far outside the focal plane: soft leaves over
// the left edge of the frame.
vec4 nearBranch(){
  if(eye.z<street.w+40. || ray.z>-.01) return vec4(0.);
  // Fixed to the bank where the resting frame ends, whatever its shape.
  vec2 q=eye.xy+ray.xy*((street.w-eye.z)/ray.z)-vec2(riverfront.z-376./lens.x-6.,0.);
  if(q.x<-190. || q.x>62. || q.y>170.) return vec4(0.);
  // Fewer leaves away from the trunk; twigs hang down and to the right.
  float reachOut=fade(-48.,58.,q.x+.3*max(0.,q.y-62.)-.2*clamp(62.-q.y,0.,90.));
  float cover=0., lit=0.;
  for(int k=0;k<2;k++){
    float s=k==0?9.:6.5;
    vec2 g=q/s+float(k)*3.7, id=floor(g);
    for(int j=0;j<4;j++){
      vec2 cell=id+vec2(j&1,j>>1)-step(fract(g),vec2(.5));
      float a=hash(cell+float(k)*19.), b=hash(cell.yx+7.);
      vec2 d=g-cell-vec2(.25+.5*a,.25+.5*b);
      float turn2=-.9+1.9*b; 
      d=mat2(cos(turn2),sin(turn2),-sin(turn2),cos(turn2))*d;
      float leaf=fade(.22,1.12,length(d*vec2(1.,1.75)))*smoothstep(.05,.4,reachOut-.6*a+.06);
      cover+=leaf*(1.-cover);
      lit=max(lit,leaf*b*b);
    }
  }
  cover=max(cover,smoothstep(.72,1.,reachOut));
  vec3 shade=vec3(.0085,.0082,.0036)+vec3(.05,.037,.0085)*lit*smoothstep(20.,130.,q.y);
  return vec4(shade,cover*smoothstep(90.,275.,eye.z-street.w)*.985);
}
void main(){
  vec3 rx=dFdx(ray), ry=dFdy(ray);
  vec4 near=texture(small,uv), raw=silhouette(texture(scene,uv),near.a);
  // Restore the acutance the edge smoothing and the glow take away, on the
  // city only: the sky and the river have no edges to restore.
  if(raw.a>.9){
    vec2 px=1./vec2(textureSize(scene,0));
    vec3 ring=.25*(texture(scene,uv+vec2(px.x,0.)).rgb+texture(scene,uv-vec2(px.x,0.)).rgb
      +texture(scene,uv+vec2(0.,px.y)).rgb+texture(scene,uv-vec2(0.,px.y)).rgb);
    raw.rgb=max(vec3(0.),raw.rgb+clamp((raw.rgb-ring)*.45,-.05,.05));
  }
  vec3 c=decode(raw.rgb);
  float water=1.-smoothstep(.0,.48,raw.a);
  if(water>0.) c=max(vec3(0.),c+water*(surface(rx,ry)-waterDeep));
#ifndef NO_BLOOM
  vec3 wide=decode(texture(wideGlow,uv).rgb);
  float grid=1.-smoothstep(.0,.03,abs(raw.a-.96));
  vec3 glow=decode(near.rgb)*.012+decode(texture(mediumGlow,uv).rgb)*.03+wide*.085;
  c+=glow*bloom*(1.-.6*grid);
  if(ray.z<-.01 && eye.z>street.y){
    // Quay lamps through the lens: a small halo with six short rays, fixed
    // to the projected lamp heads through the dolly.
    vec2 bank=eye.xy+ray.xy*((street.y-eye.z)/ray.z);
    vec2 lamp=quayLight(bank.x), o=bank-vec2(lamp.x,25.);
    float r2=dot(o,o);
    if(r2<900.){
      vec2 u=abs(o);
      float star=exp(-min(u.x,min(abs(.5*u.x-.866*u.y),abs(.5*u.x+.866*u.y)))*2.6)*exp(-sqrt(r2)*.3);
      c+=accent*(.2/(1.+r2*.16)+.55*star)*lamp.y*bloom*smoothstep(350.,840.,eye.z);
    }
  }
#endif
  vec4 leaves=nearBranch();
  c=mix(c,leaves.rgb,leaves.a);
  vec2 a=uv-.5;
  c*=1.-.62*dot(a,a);
  vec3 shown=sqrt(aces(c));
  if(spot.z>0.){
    float d=length((uv-spot.xy)*vec2(spot.w,1.))/(.48*max(spot.w,1.));
    float shade=d<.42?.72*d/.42:mix(.72,.92,clamp((d-.42)/.58,0.,1.));
    shown=mix(shown,sqrt(aces(skyTop*.35)),shade*spot.z);
  }
  pixel=vec4(shown+dither(),1.);
}`;
