// Homes behind glass: what the residential previews (./waterfront, ./winter)
// share. Each part is a piece of GLSL without colours of its own: walls,
// frames and the light outside belong to the city that uses it.

export const fade = `
// 1 below the first edge, 0 above the second. smoothstep is undefined for falling edges.
float fade(float from,float to,float x){return 1.-smoothstep(from,to,x);}
`;

/** Lines at multiples of `pitch`. The width is in world units. Courses
 *  narrower than a pixel fade to their mean instead of flashing during the dolly. */
export const joints = `
float joints(float at,float pitch,float width){
  float x=abs(fract(at/pitch+.5)-.5)*pitch;
  float aa=max(.012,.55*fwidth(at));
  return (1.-smoothstep(width-aa,width+aa,x))*min(1.,2.*width/aa);
}
`;

/** burn(): a lamp's colour as light. home(): a home seen from across the river,
 *  room(): the same behind modern casements. Needs `fade` and `joints`. */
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
vec3 home(vec2 e,vec2 ray,float a,float b,vec3 ink){
  vec3 deep=ink*mix(ink,vec3(1.),.3), hot=mix(ink,vec3(1.),.3);
  vec2 h=e+ray*.35;
  vec2 lamp=vec2((a-.5)*.7,-.2+.26*b);
  vec2 d=(h-lamp)*vec2(1.1,1.);
  float r=dot(d,d), halo=exp(-r*5.2), core=exp(-r*34.);
  vec3 wall=mix(deep*.95,ink*1.75,halo);
  wall*=1.1-.42*smoothstep(-.05,.5,h.y);
  wall+=hot*3.4*core;
  // Curtains are drawn a different way in every flat.
  float gap=.24+.2*b, cloth=smoothstep(gap,gap+.05,abs(e.x+.22*(a-.5)));
  wall=mix(wall,mix(deep,ink,.4)*(1.05+.3*sin(e.x*58.+a*9.)),.82*cloth);
  float item=hash(vec2(floor(h.x*5.+a*3.),b*31.));
  float furniture=smoothstep(-.03,.03,h.y-(.44-.27*item*item))*(1.-cloth);
  return wall*(1.-.74*furniture);
}
vec3 room(vec2 e,vec2 ray,float a,float b,vec3 ink,float detail){
  vec3 wall=home(e,ray,a,b,ink);
  // A casement beside a wide pane, or three sashes; and a transom.
  float sash=b>.6?joints((e.x+.5)*3.,1.,.1):fade(.03,.06,abs(e.x-(a>.5?.19:-.19)));
  float transom=1.-smoothstep(.018,.045,abs(e.y+.27));
  wall*=1.-.66*max(sash,.6*transom);
  return mix(ink*vec3(1.12,1.,.88),wall,detail);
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
