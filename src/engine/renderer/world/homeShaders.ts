// Homes behind glass: what the residential previews (./waterfront, ./winter)
// share. Each part is a piece of GLSL without colours of its own: walls,
// frames and the light outside belong to the city that uses it.

export const fade = `
// 1 below the first edge, 0 above the second. smoothstep is undefined for falling edges.
float fade(float from,float to,float x){return 1.-smoothstep(from,to,x);}
`;

/** Lines at multiples of `pitch`, `width` to either side, in world units: the
 *  share of the pixel they cover, so a line finer than a pixel weighs the same
 *  wherever it falls between two of them and does not blink during the dolly.
 *  Finer still, it fades: many hairlines would grey the wall. */
export const joints = `
float joints(float at,float pitch,float width){
  float w=max(.012,.5*fwidth(at));
  vec2 to=vec2(at+w,at-w), k=floor(to/pitch+.5), sum=2.*width*k+clamp(to-k*pitch,-width,width);
  return min(1.,(sum.x-sum.y)/(2.*w))*min(1.,.375+1.2*width/w);
}
`;

/** Lamps in their frames. band(): how much of the pixel x ± w lies between a
 *  and b. toned(): the tone curve of the last pass (`aces`). cover(): a pixel that is partly lamp and partly wall, as the screen
 *  adds the two, not the scene: a lamp is so bright that a tenth of it would
 *  pass for all of it. A stroke then weighs the same wherever its windows fall
 *  on the pixels, and does not swell and shrink during the dolly. within(): the
 *  middle of what a pixel q ± w has of a pane ± h, where to look at the room.
 *  dimmed(): what a lamp turned down to `level` leaves of its room, on top of
 *  how much of the room shows. Without a step, or the writing flashes as it
 *  fades; from .8 up, where it rests and breathes, simply the level. */
export const panes = `
vec2 within(vec2 q,vec2 h,vec2 w){return .5*(max(q-w,-h)+min(q+w,h));}
float band(float x,float a,float b,float w){return clamp((min(b,x+w)-max(a,x-w))/(2.*w),0.,1.);}
float dimmed(float level){return mix(1.,level,smoothstep(0.,.8,level));}
vec3 toned(vec3 c){c=min(c,vec3(4.));return c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);}
vec3 cover(vec3 under,vec3 over,float part){
  if(part<=0.) return under;
  if(part>=1.) return over;
  vec3 t=mix(toned(under),toned(over),part), b=.59*t-.03, a=2.51-2.43*t;
  return (b+sqrt(b*b+.56*a*t))/(2.*a);
}
`;

/** burn(): a lamp's colour as light. home(): a home seen from across the river,
 *  room(): the same behind modern casements. s: a pixel, as shares of the
 *  pane; what is finer melts into it. Needs `fade`, `joints` and `panes`. */
export const rooms = `
// The colour that names a light, as the light itself: warm whites burn amber,
// other colours only deepen.
vec3 burn(vec3 ink){
  float warm=smoothstep(.12,.5,ink.r-ink.b)*smoothstep(.02,.3,ink.g-ink.b);
  return mix(pow(ink,vec3(2.)),vec3(1.,.43,.105)*max(ink.r,ink.g),warm);
}
// A furnished room behind its glass. e: −½…½ across the pane, y down. The
// lamp is white-hot, the walls fall off to amber, curtains hang at the sides
// and the furniture stands dark against it.
vec3 home(vec2 e,vec2 ray,float a,float b,vec3 ink,vec2 s){
  vec3 deep=ink*mix(ink,vec3(1.),.3), hot=mix(ink,vec3(1.),.3);
  vec2 h=e+ray*.35;
  vec2 lamp=vec2((a-.5)*.7,-.2+.26*b);
  vec2 d=(h-lamp)*vec2(1.1,1.);
  float r=dot(d,d), halo=exp(-r*5.2), core=exp(-r*34.);
  vec3 wall=mix(deep*.95,ink*1.75,halo);
  wall*=1.1-.42*smoothstep(-.05,.5,h.y);
  wall+=hot*3.4*core;
  // Curtains are drawn a different way in every flat.
  float gap=.24+.2*b, cloth=smoothstep(gap-.5*s.x,gap+.05+.5*s.x,abs(e.x+.22*(a-.5)));
  wall=mix(wall,mix(deep,ink,.4)*(1.05+.3*max(0.,1.-140.*s.x*s.x)*sin(e.x*58.+a*9.)),.82*cloth);
  float at=h.x*5.+a*3.-.5, k=floor(at), high=mix(hash(vec2(k,b*31.)),hash(vec2(k+1.,b*31.)),clamp((at-k-.5)/max(.01,5.*s.x)+.5,0.,1.));
  float soft=.03+.5*s.y, furniture=smoothstep(-soft,soft,h.y-(.44-.27*high*high))*(1.-cloth);
  return wall*(1.-.74*furniture);
}
vec3 home(vec2 e,vec2 ray,float a,float b,vec3 ink){return home(e,ray,a,b,ink,vec2(0.));}
vec3 room(vec2 e,vec2 ray,float a,float b,vec3 ink,float detail,vec2 s){
  vec3 wall=home(e,ray,a,b,ink,s);
  // A casement beside a wide pane, or three sashes; and a transom.
  float x=e.x-(a>.5?.19:-.19), sash=b>.6?joints((e.x+.5)*3.,1.,.1):band(x,-.045,.045,max(.015,.5*s.x));
  float transom=band(e.y,-.3015,-.2385,max(.0135,.5*s.y));
  wall*=1.-.66*max(sash,.6*transom);
  return mix(ink*vec3(1.12,1.,.88),wall,detail);
}
vec3 room(vec2 e,vec2 ray,float a,float b,vec3 ink,float detail){return room(e,ray,a,b,ink,detail,vec2(0.));}
`;

/** Glass with nobody behind it. A hole swallows the light; glass hands some of
 *  it back: one picture of the night on the camera's side, running on from
 *  window to window and sliding over them as the camera moves. The city says
 *  what stands there, these say which part of it a pane shows and how clearly.
 *  Needs `hash`, `noise`, `pos` and `eye`. */
export const glass = `
// Where a sash looks. view: from the eye, m: outwards, e: −½…½ across the
// window, k: 0…1, one for each sash. None hangs quite true, and each bows a
// little in its frame, so the picture breaks at every bar.
vec3 mirrored(vec3 view,vec3 m,vec2 e,float k){
  vec2 lean=vec2(k,fract(k*57.31))-.5+vec2(.5,-.4)*e;
  return reflect(view,normalize(m+.05*(lean.x*vec3(m.z,0.,-m.x)+vec3(0.,lean.y,0.))));
}
// How clearly: faintly straight on, almost a mirror along the wall.
float sheen(vec3 view,vec3 m){
  float f=1.-min(1.,abs(dot(view,m)));
  return .4+.6*f*f*f;
}
// Broken cloud over there, 0…1. at: tangents of the direction.
float banks(vec2 at){
  float f=.62*noise(at*vec2(5.,13.)+7.)+.38*noise(at*vec2(13.,37.)+at.yx*9.);
  return smoothstep(.3,.74,f);
}
// Lamps along a low shore and their light on the water before it. at.y: 0 at
// the waterline. They stand in groups, a few bright ones among many faint.
float shoreLamps(vec2 at){
  if(at.y>.04||at.y<-.16) return 0.;
  float sum=0.;
  for(int i=0;i<2;i++){
    float per=i<1?43.:71., x=at.x*per+.37*float(i), h=hash(vec2(floor(x),float(i)+5.)), power=fract(h*17.);
    float dx=fract(x)-.3-.4*fract(h*37.), up=(at.y-.005-.02*fract(h*91.))*per;
    float road=exp(-dx*dx*90.)*exp(min(0.,at.y)*24.)*(.14+.2*noise(vec2(at.x*90.,at.y*420.)))*step(at.y,0.);
    sum+=step(.45,h)*(.12+1.3*power*power)*(exp(-(dx*dx+up*up)*150.)+.1*exp(-(dx*dx+up*up)*14.)+road);
  }
  return sum*smoothstep(.28,.6,noise(vec2(at.x*7.,2.)));
}
// The whole picture: sky from its thin parts to its lit cloud, a coast rising
// this high, water that repeats the sky, lamps. From across the river it
// melts into broad tones: outlines and lamps would break up the writing.
vec3 prospect(vec2 at,vec3 thin,vec3 lit,vec3 coast,float rise,vec3 lamp){
  float far=smoothstep(380.,900.,distance(pos,eye)), soft=mix(.002,.05,far);
  vec3 c=mix(thin,lit,banks(at));
  float crest=.008+rise*(.75*noise(vec2(at.x*9.,4.))+.25*noise(vec2(at.x*43.,9.)));
  if(at.y>crest+soft) return c;
  // Each distance only pays for what it shows.
  float swell=0.; vec3 shore=vec3(0.);
  if(far>0.) swell=far*.8*banks(at.yx*1.7+3.);
  if(far<1.){swell+=(1.-far)*(.12+.45*noise(at*vec2(30.,260.))); shore=lamp*shoreLamps(at)*(1.-far);}
  vec3 water=mix(thin,lit,swell)*(.95+2.*max(at.y,-.2));
  vec3 low=mix(water,mix(coast,water,.75*far),smoothstep(-.002,.002,at.y));
  return mix(low,c,smoothstep(crest-soft,crest+soft,at.y))+shore;
}
`;

/** Light that written windows throw on the wall around them. Needs the sampler
 *  `lamps`. */
export const bounce = `
// Emission of one addressed window, for the stone around it. The atlas holds
// two different curves in alpha.
vec3 emission(vec2 id,vec2 count,float start){
  if(any(lessThan(id,vec2(0.))) || any(greaterThanEqual(id,count))) return vec3(0.);
  int i=int(start+id.x+count.x*id.y);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float a=round(data.a*255.);
  if(a>=128.) return data.rgb*data.rgb*vec3(1.,.8,.6)*((a-128.)/127.);
  return vec3(0.);
}
vec3 bounce(vec2 cell,vec2 count,float start,vec2 toward){
  vec2 base=floor(cell), w=clamp(fract(cell)+.38*toward,0.,1.);
  return mix(mix(emission(base,count,start),emission(base+vec2(1,0),count,start),w.x),
    mix(emission(base+vec2(0,1),count,start),emission(base+1.,count,start),w.x),w.y);
}
`;
