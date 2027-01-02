// Materials of ./town.ts and ./railway.ts. Pieces of GLSL for ./shaders.ts,
// which supplies brick, stone, snow, frames, homes and the light on them.
import { roomScale } from "../lights";
import { LAMP_HEIGHT, LAMP_PHASE } from "./town";

/** The shared shaders count lamps from x = 0. */
export const lampsAt = `float lampOffset(float x){return mod(x-${LAMP_PHASE.toFixed(1)}+.5*street.x,street.x)-.5*street.x;}`;

/** Kind 66, a limb: turned to its direction, never thinner than a pixel. */
export const limbVertex = `if(kind==66){
    float far=(basis*(center.xyz-eye)).z;
    float width=max(mix(dimensions.y,dimensions.z,vertex.x+.5),1.05*fine.y*far/lens.y);
    vec2 across=vec2(-grid.y,grid.x);
    local=vec3(grid.xy*(vertex.x+.5)*dimensions.x+across*vertex.y*width,vertex.z*width);
    n=vec3(grid.xy*normal.x+across*normal.y,normal.z);
  }`;

export const town = `
const float ground2=33.;
vec3 paint(float tone,vec2 st,vec2 px2){
  if(tone<.5) return mix(brick(st,px2),vec3(.135,.092,.09),.62);
  float worn=.74+.3*noise(st*.09)+.14*noise(st*.7)+.08*noise(st*vec2(2.1,.3));
  if(tone>1.5&&tone<2.5){
    float row=floor(st.y/4.2);
    return vec3(.112,.1,.094)*worn*(.86+.24*hash(vec2(floor(st.x/7.+.5*mod(row,2.)),row)));
  }
  return (tone<1.5?vec3(.262,.205,.154):vec3(.232,.166,.116))*worn;
}
// How far the gable rises over the eaves at x. way: 1 bell, 2 steep.
float gable(float x,float w,float rise,float way){
  float s=min(1.,abs(x)/w);
  if(way>1.5) return rise*(1.03-sqrt(s*s+.0016)-.07*sin(3.1416*s));
  return rise*(.05+.95*pow(max(0.,cos(1.5708*s)),1.6));
}
// One window with its painted surround. g: from its middle, y up; level: its light.
vec3 window2(vec3 c,vec2 g,vec2 size,float level,vec3 ink,float a,float b,vec3 light,vec2 w){
  vec2 h=.5*size, e=vec2(g.x,-g.y)/size;
  float frame=band(g.x,-h.x-1.3,h.x+1.3,w.x)*band(g.y,-h.y-1.,h.y+1.3,w.y);
  float open=band(g.x,-h.x,h.x,w.x)*band(g.y,-h.y,h.y,w.y);
  // Light on the wall around, then the surround, the sill and its snow.
  vec2 off=max(vec2(0.),abs(g)-h);
  c+=level*vec3(.05,.026,.01)*exp(-.42*length(off))*(1.-frame);
  c=mix(c,vec3(.25,.25,.27)*light,frame);
  c=mix(c,vec3(.5,.55,.64)*light*.9,band(g.x,-h.x-1.8,h.x+1.8,w.x)*band(g.y,-h.y-1.2,-h.y+.5+.5*a,w.y));
  if(open>0.){
    vec3 glass=darkGlass(e,a,b);
    if(level>0.) glass=glass*max(.1,1.-1.4*level)+home(e,vec2(0.),a,b,mix(burn(ink),vec3(1.,.5,.15),.72))*level;
    float bars=max(band(g.x,-.42,.42,w.x),band(e.y,-.2-.36/size.y,-.2+.36/size.y,w.y/size.y));
    bars=max(bars,1.-band(g.x,-h.x+.6,h.x-.6,w.x)*band(g.y,-h.y+.6,h.y-.6,w.y));
    glass=mix(glass,(level>0.?vec3(.055,.052,.055):vec3(.15,.155,.17))*light,bars*.86);
    c=mix(c,glass*(1.-.4*fade(-.5,-.38,e.y)),open);
  }
  return c;
}
// Light of one room of the authored city, 0 to about 1.
float roomAt(float col,float row,out vec3 ink){
  int i=int(pane.w+clamp(floor(row),0.,shape.w-1.)*pane.z+clamp(floor(col),0.,pane.z-1.));
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float power=round(data.a*255.);
  ink=data.rgb*data.rgb;
  return power>=128.?0.:min(1.,power/${roomScale.toFixed(1)});
}
// A house front. cells: bays, storey, seed, gable and wall; pane: eaves,
// rise, columns and address of the rooms it shows.
vec3 house(){
  vec2 px2=fwidth(pos.xy), w=max(vec2(.02),.5*px2);
  float x=local.x, y=pos.y, half2=.5*shape.x, seed=cells.z, way=mod(cells.w,10.), tone=floor(cells.w/10.);
  float eaves=pane.x, rise=pane.y, coping=99.;
  if(y>eaves){
    if(n.z<.5||way<.5) discard;
    float top=eaves+gable(x,half2,rise,way), slope=(gable(x+.4,half2,rise,way)-gable(x-.4,half2,rise,way))/.8;
    coping=(top-y)/sqrt(1.+slope*slope);
    if(coping<0.) discard;
  }
  vec3 light=lightOn(n);
  if(n.z<.5) return paint(tone,vec2(pos.z,y),px2.yy)*light;
  vec3 c=paint(tone,pos.xy,px2);
  // The ground floor is rendered smooth under a string course.
  float low=1.-step(ground2,y);
  if(low>0.) c=mix(paint(tone<.5?1.:tone,pos.xy,px2)*.8,c,.3)*(1.-.3*joints(y,5.,.12));
  c*=light;
  c=mix(c,stone(pos.xy)*light*1.05,band(y,ground2-.4,ground2+1.4,w.y));
  c=mix(c,vec3(.5,.55,.64)*light*.8,band(y,ground2+1.4,ground2+2.,w.y));
  float bays=cells.x, storey=cells.y, wide=(shape.x-7.)/bays;
  float i=clamp(floor(x/wide+.5*bays),0.,bays-1.), gx=x-(i+.5-.5*bays)*wide;
  float a=hash(vec2(i,floor(y/storey))+seed*71.), b=hash(vec2(floor(y/storey),i)+seed*37.);
  vec3 ink=vec3(1.);
  if(y>eaves){
    // One room under the gable and a small light above it.
    float mid=eaves+storey*.34;
    if(rise>40.||way>1.5){
      float level=roomAt(.5*pane.z,0.,ink);
      c=window2(c,vec2(x,y-mid),vec2(9.4,14.),level,ink,a,b,light,w);
    }
    c=window2(c,vec2(x,y-eaves-rise*.72),vec2(3.8,4.4),0.,ink,a,b,light,w);
  } else if(y>ground2+2.){
    float floors=floor((eaves-ground2-1.)/storey), k=floor((y-ground2-2.)/storey), high=(eaves-ground2-4.)/floors;
    k=min(floors-1.,floor((y-ground2-2.)/high));
    a=hash(vec2(i,k)+seed*71.); b=hash(vec2(k,i)+seed*37.);
    float level=roomAt((i+.5)/bays*pane.z,(floors-k-.5)/floors*shape.w,ink);
    c=window2(c,vec2(gx,y-ground2-2.-(k+.5)*high),vec2(min(10.6,wide*.54),high*.66),level,ink,a,b,light,w);
  } else {
    // A door in one bay, a shop or a parlour in the others.
    float door=floor(fract(seed*5.3)*bays), rooms=pane.z/bays;
    vec3 warm=vec3(1.,.5,.15);
    if(i==door){
      float round2=length(vec2(gx,max(0.,y-19.)))-5.2;
      vec3 leaf=vec3(.042,.026,.02)*(light+.15)*(1.-.5*joints(gx,99.,.14))*(1.-.4*joints(y,7.,.14));
      float glow=step(19.8,y)*(1.-.8*joints(atan(y-19.,gx),.62,.06));
      c=mix(c,stone(pos.xy)*light*1.2,1.-smoothstep(-w.x,w.x,round2-1.7));
      c=mix(c,leaf+warm*.5*glow,1.-smoothstep(-w.x,w.x,round2));
      vec2 bulb=vec2(abs(gx)-8.6,y-19.);
      if(gx>0.||bays>3.) c+=warm*(c*2.6+.012)/(1.+.05*dot(bulb,bulb))+warm*1.6*(1.-smoothstep(.7,1.2,length(bulb*vec2(1.,.7))));
    } else {
      bool shop=b>.42;
      float level=shop?.5+.2*a:roomAt((i+.5)*rooms,shape.w-1.,ink);
      c=window2(c,vec2(gx,y-(shop?15.6:17.)),shop?vec2(wide*.74,19.):vec2(9.6,17.),level,ink,a,b,light,w);
      if(shop) c+=warm*c*.9*exp(-max(0.,abs(y-15.)-10.)*.2);
    }
    // Steps and splashed plaster.
    c*=.72+.28*smoothstep(0.,5.,y);
  }
  // Party walls: a seam and a drainpipe.
  float side=half2-abs(x);
  if(y<eaves) c*=1.-.62*band(side,.9,1.9,w.x)*step(0.,x)-.4*fade(.0,.5,side);
  c*=1.-.4*step(way,.5)*fade(3.4,9.,eaves-y);
  // The gable's coping under uneven snow.
  if(coping<9.){
    float lying=1.5+1.1*noise(vec2(x*.35,seed*9.));
    c=mix(c,stone(pos.xy)*light*1.05,fade(lying+1.8-w.y,lying+1.8+w.y,coping));
    c=mix(c,snowOn(pos.xy,normalize(vec3(.12*sign(x),.8,.55))),fade(lying-w.y,lying+w.y,coping));
  }
  return c;
}
// Clock tower. shape.w: 1 for the stage with the dials.
vec3 clock(){
  vec2 st=vec2(n.x==0.?local.x:local.z,pos.y), w=max(vec2(.02),.5*fwidth(st));
  float half2=.5*shape.x, side=half2-abs(st.x);
  vec3 light=lightOn(n), c=stone(st)*1.02*(1.-.35*joints(st.y,6.2,.13));
  // Corner pilasters.
  c*=1.+.3*band(side,4.4,5.4,w.x)-.34*band(side,5.4,6.6,w.x);
  c*=light;
  if(shape.w>.5){
    vec2 d=vec2(st.x,pos.y-cells.z);
    float R=cells.w, r=length(d), turn=atan(d.x,d.y), aa=max(w.x,w.y);
    // An arched moulding, a bronze ring, the lit dial.
    c=mix(c,stone(st)*light*1.4,band(r,R+1.6,R+3.2,aa));
    c+=vec3(1.,.66,.32)*.09*exp(-max(0.,r-R)*.2);
    c=mix(c,vec3(.06,.045,.03)*light,fade(R+1.1-aa,R+1.1+aa,r));
    vec3 dial=vec3(.94,.68,.36)*(.96-.32*sq(r/R));
    float mark=band(r,R*.74,R*.93,aa)*fade(.055*R-aa,.055*R+aa,abs(sin(turn*6.))*r/6.*1.);
    mark=max(mark,.8*band(r,R*.95,R*.985,aa));
    // Nine minutes past ten.
    for(int k=0;k<2;k++){
      float at=k==0?5.3145:.9425, reach=k==0?.52:.8;
      vec2 dir=vec2(sin(at),cos(at));
      float along=dot(d,dir), off=abs(dot(d,vec2(dir.y,-dir.x)));
      mark=max(mark,fade(.42+.2*float(1-k)-aa,.42+.2*float(1-k)+aa,off)*band(along,-R*.14,R*reach,aa));
    }
    dial=mix(dial,vec3(.02,.014,.01),min(1.,mark));
    c=mix(c,dial,fade(R-aa,R+aa,r));
  } else {
    // Narrow windows up the shaft.
    float k=floor(pos.y/38.), y=pos.y-(k+.55)*38.;
    float open=band(st.x,-2.2,2.2,w.x)*band(y,-7.,7.,w.y);
    c=mix(c,stone(st)*light*1.3,band(st.x,-3.6,3.6,w.x)*band(y,-8.4,8.6,w.y));
    c=mix(c,k==2.?vec3(1.,.5,.16)*.42:darkGlass(vec2(st.x/4.4,-y/14.),.3,.2),open);
    c*=.7+.3*smoothstep(0.,26.,shape.y-pos.y)+.1;
  }
  return c;
}
// Copper crown of the clock tower, turned on a lathe: the card shows its
// outline and the shading of a round body. y: height over the stage.
vec3 crown(){
  if(n.z<.5) discard;
  float y=local.y+.5*shape.y, x=local.x, aa=max(.02,.5*fwidth(x)), R, tilt=0.;
  float t;
  if(y<2.4){ R=21.; }
  else if(y<15.){ t=(y-2.4)/12.6; R=mix(20.,11.4,pow(t,.55)); tilt=.7*(1.-t)+.1; }
  else if(y<17.){ R=13.2; tilt=.5*step(16.2,y); }
  else if(y<35.){ R=9.6; }
  else if(y<37.4){ R=12.2; tilt=.6*step(36.4,y); }
  else if(y<49.){ t=(y-37.4)/11.6; R=10.8*sqrt(max(0.,1.-t*t*.96)); tilt=t; }
  else if(y<51.5){ R=2.1; }
  else if(y<57.){ t=(y-54.2)/2.8; R=3.*sqrt(max(0.,1.-t*t))+.4; tilt=.5+.5*t; }
  else {
    R=.55;
    if(y>68.&&y<69.3) R=3.;
    if(y>72.&&y<74.) R=1.1;
  }
  // The stage's cornice arches over the dial in front of the roof.
  float arch=length(vec2(x,y+7.))-14.6;
  if(y<9.&&arch<0.&&abs(x)<13.) return mix(stone(pos.xy)*1.2*lightOn(n),snowOn(pos.xy,vec3(0.,.8,.6)),smoothstep(-1.5-aa,-1.5+aa,arch));
  if(abs(x)>max(R,aa*1.2)) discard;
  float s=clamp(x/R,-1.,1.);
  vec3 N=normalize(vec3(s*(1.-.6*tilt),tilt*1.3,sqrt(1.-s*s)*(1.-.5*tilt)+.05));
  float seams=joints(asin(s),.52,.05);
  vec3 c=vec3(.05,.082,.082)*(.7+.5*noise(vec2(x*.5,y*.4)))*(1.-.4*seams)*lightOn(N)*1.3;
  if(y>17.&&y<35.){
    // Lantern: eight columns, light between the front ones.
    float bay=abs(fract(asin(s)/.785+.5)-.5)*.785*sqrt(1.-s*s)*R;
    float open=fade(1.9-aa,1.9+aa,bay)*step(length(vec2(bay*1.4,max(0.,y-29.))),3.6)*step(19.,y);
    c=mix(c,vec3(1.,.5,.16)*(.4+.35*fade(19.,33.,y)),open);
  }
  float lie=smoothstep(.32,.62,tilt-.22*seams+.35*(noise(vec2(x*.45,y*.6))-.5));
  return mix(c,snowOn(vec2(x,y),N),lie*step(y,57.)*.92);
}
// A limb: dark bark, snow along its upper side. cells: direction, level and
// tone; pane.zw: where it starts; shape.w: how much snow.
vec3 limb(){
  vec2 rel=pos.xy-pane.zw, up=vec2(-cells.y,cells.x)*(cells.x<0.?-1.:1.);
  float thin=1.05*max(fwidth(pos.x),fwidth(pos.y)), width=max(mix(shape.y,shape.z,clamp(dot(rel,cells.xy)/shape.x,0.,1.)),thin);
  float v=cells.z<.5&&n.z<.5?.4:dot(rel,up)/width+.5, tone=cells.w, lean=abs(cells.x);
  vec3 light=lightOn(normalize(vec3(.3,.25,.9)));
  vec3 bark=vec3(.058,.041,.034)*(.6+.8*tone)*(.8+.5*v)*light;
  if(shape.w<.3) {
    // Against the sky: a twig thinner than a pixel is paler, not wider.
    float cover=clamp(mix(shape.y,shape.z,.5)/thin,.42,1.);
    return mix(skyHorizon*.9,bark*.5+skyHorizon*.12,cover);
  }
  // Snow lies thicker on level limbs. A twig as thin as a pixel keeps the mean.
  float depth=(cells.z<.5?.08+.2*lean:.1+.5*lean)*shape.w*(.55+.7*tone);
  float lie=clamp((v-1.+depth)*width/thin+.5,0.,1.);
  lie=mix(lie,.62*depth,smoothstep(2.2,1.1,width/thin));
  vec3 c=mix(bark,snowOn(pos.xy,vec3(0.,1.,.3))*.78,lie);
  // Lamplight from below reddens the underside.
  float dx=lampOffset(pos.x);
  return c+accent*.07*(1.-.5*lie)/(1.+.0022*(dx*dx+sq(pos.y-${LAMP_HEIGHT.toFixed(1)})));
}
vec3 quay(){
  vec2 w=max(vec2(.02),.5*fwidth(pos.xy));
  float dx=lampOffset(pos.x), row=floor((pos.y+8.)/2.7), shift=6.5*mod(row,2.);
  vec3 c=vec3(.115,.112,.115)*(.7+.5*hash(vec2(floor((pos.x+shift)/13.),row))+.3*noise(pos.xy*.5));
  if(shape.w>.5) c=vec3(.09,.075,.062)*(.7+.6*noise(pos.xy*vec2(1.5,.2)));
  else c*=1.-.6*max(joints(pos.y+8.,2.7,.16),joints(pos.x+shift,13.,.16));
  // Damp and dark at the waterline.
  c*=(.45+.55*smoothstep(-7.,-2.,pos.y))*lightOn(n)*1.1;
  return mix(c,vec3(dot(c,vec3(.33))),.8)+accent*.03*exp(-sq(dx*.045));
}
`;

export const railway = `
// Snow on the camera's bank. shape.w: 0 the track bed and its slope, 2 the field.
vec3 bank(){
  float depth=pos.z-street.w;
  vec2 st=pos.xz;
  float drift=noise(st*vec2(.009,.022))*.5+noise(st*vec2(.037,.09)+5.)*.32+noise(st*vec2(.21,.33))*.18;
  vec3 N=normalize(vec3(.5*(noise(st*vec2(.05,.1)+3.)-.5),1.,.55*(drift-.4)));
  vec3 c=mix(cool,vec3(1.),.5)*(.2+.16*smoothstep(.2,.8,drift)+.12*max(0.,dot(N,vec3(.7,.58,.18))))*(.95+.1*noise(st*2.3));
  // The slope below the track faces away from the moon; night closes in
  // towards the camera.
  c*=mix(.84,1.,smoothstep(16.,74.,depth+30.*drift))*exp(-max(0.,depth-60.)*.0032);
  if(depth<14.&&shape.w<1.&&n.y>.5){
    // Two beds of sleepers, half buried, and the dark ballast between them.
    float z=depth+18.;
    vec2 w=max(vec2(.02),.5*fwidth(st));
    for(int k=0;k<2;k++){
      // A row of pixels spans more than a rail or the snow between the beds:
      // each counts by its share of the row, and the grain evens out.
      float q=z-15.*float(k), rough=2.2*(noise(st*.35)-.5), even=smoothstep(.6,2.4,w.y);
      float bed=band(q,rough-5.3,5.3-rough,max(1.1,w.y));
      float buried=smoothstep(.36,.62,mix(noise(st*vec2(.11,.5)+float(k)*7.)*.6+noise(st*vec2(.6,1.1))*.4,.49,even));
      float tie=1.-joints(pos.x,3.4,.9), rail=band(abs(q),2.1,3.7,max(.4,w.y));
      vec3 stones=vec3(.024,.023,.026)*(.6+.9*noise(st*2.6));
      vec3 bedding=mix(stones,vec3(.034,.027,.024),1.-tie);
      c=mix(c,bedding,bed*max(.85*(1.-buried),.8*rail));
    }
  }
  // At the water's edge the snow thins out and darkens, or its rim would be a
  // bright thread that is now one pixel high and now two.
  if(shape.w<1.) c*=mix(.1,1.,sq(smoothstep(-29.5,-24.5,depth)));
  // The train's windows light the snow beside it.
  float along=pos.x-middle-trainX;
  float beside=smoothstep(116.,88.,abs(along))*exp(-abs(depth+12.)*.09);
  c+=vec3(1.,.55,.2)*.05*beside*step(shape.w,1.)*(.6+.4*sin(along*.42));
  float head=max(0.,along-98.);
  c+=vec3(1.,.72,.42)*.16*step(98.,along)*exp(-head*.022)*exp(-sq((depth+18.)/(4.+head*.12)));
  return c;
}
// The side of one coach: red below, cream around the windows, a dark roof
// line. shape.w: its number; the first and the last have a cab.
vec3 coach(){
  const float k=.74;
  vec2 w=max(vec2(.02),.5*fwidth(vec2(local.x,pos.y)))/k;
  float x=local.x/k+42., y=(local.y+.5*shape.y)/k;
  vec3 light=vec3(.34,.37,.45)+.5*lightOn(n);
  vec3 red=vec3(.098,.0145,.0125), cream=vec3(.3,.235,.165), c;
  if(n.z<.5){
    c=red*light;
    return mix(c,vec3(.03),band(y,.0,1.6,.1));
  }
  float cab=shape.w<.5?x-69.:shape.w>1.5?15.-x:-1.;
  float upper=band(y,7.2,15.6,w.y)*step(cab,0.);
  c=mix(red,cream,upper);
  // Boards, a gold line, grime from the wheels, a soft sheen.
  c*=1.-.22*joints(x,3.,.06)*(1.-upper);
  c=mix(c,vec3(.5,.36,.17),.8*band(y,6.7,7.2,w.y));
  c=mix(c,vec3(.36,.24,.12),.5*band(y,2.3,2.6,w.y));
  c*=light*(1.+.5*band(y,4.6,5.4,1.)-.5*fade(0.,2.6,y));
  // Doors at a third from either end, windows between them.
  float door=min(abs(x-20.),abs(x-64.));
  vec2 at=vec2(door<4.6?door:mod(x-26.4,8.)-4.,y-11.4);
  bool isDoor=door<4.6, glazed=isDoor||(x>27.&&x<57.6)||(x>2.4&&x<14.4&&shape.w<1.5)||(x>69.6&&x<81.&&shape.w>.5);
  if(!isDoor&&x<20.) at.x=mod(x-2.4,6.)-3.;
  if(!isDoor&&x>64.) at.x=mod(x-69.6,5.7)-2.85;
  if(isDoor){
    c=mix(c,red*.5*light,band(at.x,-4.3,4.3,w.x)*band(y,.9,15.9,w.y));
    c=mix(c,vec3(.012),max(band(at.x,4.2,4.6,w.x),band(at.x,-.1,.18,w.x))*step(.9,y));
  }
  vec2 size=isDoor?vec2(1.5,5.8):vec2(x<20.||x>64.?2.4:3.3,5.6);
  vec2 q=vec2(isDoor?at.x-2.:at.x,at.y);
  float cell=isDoor?90.+floor(x/9.):floor((x-2.4)/6.), a=hash(vec2(cell,shape.w+3.)), b=hash(vec2(shape.w,cell+9.));
  if(glazed){
    float open=band(q.x,-size.x,size.x,w.x)*band(q.y,-.5*size.y,.5*size.y,w.y);
    c=mix(c,vec3(.03,.02,.016),band(q.x,-size.x-.5,size.x+.5,w.x)*band(q.y,-.5*size.y-.5,.5*size.y+.5,w.y));
    vec3 warm=vec3(1.,.47,.13);
    float up=q.y/size.y+.5;
    vec3 inside=warm*(.38+.62*smoothstep(.1,.95,up))+vec3(1.,.82,.55)*.9*exp(-sq((up-.93)*9.));
    // Luggage rack, seat backs and the passengers against the light.
    inside*=1.-.45*band(up,.74,.79,.02);
    inside*=1.-.5*fade(.18,.26,up);
    vec2 person=vec2(q.x-(a-.5)*2.6,q.y+.5*size.y);
    float body=min(length(person-vec2(0.,2.9))-.72,max(length((person-vec2(0.,.2))*vec2(1.,.8))-1.55,person.y-2.4));
    if(b>.38) inside*=1.-.8*fade(-.12,.2,body);
    inside*=1.-.8*band(q.y,1.25,1.5,w.y)*(isDoor?0.:1.);
    c=mix(c,inside*.86,open);
  }
  if(cab>0.){
    // Driver's cab: dark raked glass and a rail along it.
    float slant=band(cab,3.,6.4,w.x)+band(cab,7.6,12.2,w.x);
    c=mix(c,vec3(.018,.022,.03)+skyHorizon*.3*smoothstep(8.,15.,y),min(1.,slant)*band(y,8.4,14.4,w.y));
  }
  // Snow blown against the sills.
  c=mix(c,vec3(.3,.33,.4),.5*band(y,.4,.4+1.1*noise(vec2(x*.6,shape.w)),w.y));
  c=mix(c,vec3(.02,.018,.02),band(y,15.9,17.,w.y));
  return c;
}
`;

export const townMaterials = `if(kind==64) c=house();
  else if(kind==65) c=clock();
  else if(kind==66) c=limb();
  else if(kind==67) c=quay();
  else if(kind==68) c=crown();
  else if(kind==69) c=coach();
  else if(kind==70) c=bank();
  else `;
