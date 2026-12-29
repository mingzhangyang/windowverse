// The rest of 静夜留白: walls without windows, the shaft with its one, the
// bare tree, the paper boat, and the tone the lake starts from.
import { BOAT, BRANCH, SHAFT } from "./parts";
import { head, people } from "./shaders";

export const shoreFS = head + people + `
// Whoever wrote the letter, at the window of the shaft: up late, a lamp on
// the desk behind them. e: −½…½ across the opening, y down.
vec3 vigil(vec2 e,vec2 ray){
  vec2 u=vec2(e.x*.63,e.y), v=u+ray*.2, d=v-vec2(.13,.1);
  float soft=max(.004,.9*fwidth(e.y)), glow=exp(-dot(d,d)*6.5);
  vec3 c=mix(vec3(.42,.15,.04),vec3(3.1,1.6,.62),glow)+vec3(2.4,1.7,.9)*exp(-dot(d,d)*120.);
  vec2 m=u-vec2(-.1,0.);
  float body=min(length((m-vec2(0.,-.13))*vec2(1.08,1.))-.052,min(limb(m,vec2(0.,.02),vec2(-.005,.5),.075),limb(m,vec2(.0,-.08),vec2(0.,.02),.025)));
  c=mix(c,vec3(.05,.02,.01)+vec3(.5,.2,.06)*fade(0.,.03,abs(body))*step(0.,m.x),fade(-soft,soft,body));
  c=mix(c,vec3(.05,.02,.01),fade(-soft,soft,box2(u-vec2(.14,.3),vec2(.2,.012))));
  return c;
}
void main(){
  if(kind==11){
    // The water itself is laid on afterwards; here is only what it must not
    // cover: the mist it runs out into.
    vec4 far=shoreless((pos.xy-eye.xy)/max(1.,eye.z-pos.z),sweep.z);
    pixel=vec4(.5*sqrt(far.rgb*far.a)+dither(),0.);return;
  }
  if(kind==${BRANCH}){
    // Wet bark, black against the fog; its right side catches a little of it.
    vec3 at=from(), c=silver(.0035)+silver(.03)*max(0.,n.x+.55*local.y)*step(.6,local.x);
    vec2 v=(pos.xy-at.xy)/max(1.,at.z-pos.z);
    show(mix(veil(v)*.9,c,local.x),1.);return;
  }
  if(kind==${BOAT}){
    // A sheet of letter paper, folded. p: units from the middle of the waterline, y up.
    vec2 p=vec2(local.x,local.y+.5*shape.y-.9);
    float aa=max(.02,.8*fwidth(p.x)), x=abs(p.x);
    // The hull leans out to two raised tips; the sail stands behind its rim.
    float rim=6.5+.0125*x*x, hull=max(p.y-rim,dot(vec2(x-7.2,p.y),vec2(.79,-.613)));
    float sail=max(dot(vec2(x,p.y-16.4),vec2(.845,.535)),5.-p.y), back=max(p.y-rim-1.5*(1.-sq(x/13.5)),rim-p.y);
    back=max(back,x-12.6);
    float body=min(hull,min(sail,back));
    if(body>aa) discard;
    // The houses shine through it from behind: paper glows where it is single.
    float fold=.5+.5*tanh(p.x*2.);
    vec3 c=silver(.105+.11*fold)*(.66+.034*p.y);
    c*=1.-.3*fade(.05,.05+aa,abs(p.x))*min(1.,.1/aa);
    vec3 inside=silver(.055);
    c=mix(c,inside,fade(-aa,aa,back)*step(0.,sail));
    // The front of the hull is two sheets thick, and its writing shows.
    vec3 front=silver(.045+.075*smoothstep(-13.,13.,p.x)+.013*p.y);
    float crease=abs(p.y-1.2-.42*x), line=fract(p.y/1.15+.1), ink=step(.55,line)*step(line,.8)*step(.32,hash(vec2(floor(p.x*1.15+3.*floor(p.y/1.15)),floor(p.y/1.15))));
    front*=(1.-.22*fade(.05,.05+aa,crease))*(1.+.16*step(1.2+.42*x,p.y));
    front*=1.-.3*ink*fade(.12,.5,aa)*step(x,7.5)*step(1.4,p.y)*step(p.y,5.8);
    front+=silver(.2)*fade(.1,.1+aa,abs(p.y-rim));
    c=mix(c,front,fade(-aa,aa,hull));
    c*=.55+.45*smoothstep(0.,2.6,p.y);
    pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),under>.5?.3:.6);return;
  }
  vec2 at=n.y>.5?pos.xz:n.x>.5||n.x<-.5?vec2(pos.z,pos.y):vec2(pos.x,pos.y);
  vec3 rock=concrete(at+vec2(3.1,1.7),vec2(21.6,23.5),hash(shape.xz)), c=rock*lightOn(n)*shape.w;
  float w=max(.01,.55*fwidth(pos.y)), lip=.5*shape.y-local.y;
  if(n.z>.5){
    float side=.5*shape.x-local.x, wx=max(.01,.55*fwidth(pos.x));
    plain=side>1.5;
    c*=.78+.95*exp(-side*.055)-.2*exp(-(.5*shape.x+local.x)*.05);
    c+=rock*silver(.2)*(band(side,0.,.55,wx)+.8*band(lip,0.,.5,w));
  }
  float dry=pos.y-W-5.5-1.1*noise(vec2(at.x*.13,3.))-.5*noise(vec2(at.x*.9,7.));
  if(n.y<.5) c*=1.-.6*fade(-.5,.4,dry);
  if(kind==${SHAFT}&&n.z>.5){
    // cells: middle of the window from the middle and the top, half its size.
    vec2 q=vec2(local.x-cells.x,lip-mix(cells.y,pane.x,stage.y)), h=cells.zw, aa=max(vec2(.01),.55*fwidth(q));
    vec3 to=from();
    vec2 ray=(pos.xy-to.xy)*vec2(1.,-1.)/max(1.,to.z-pos.z), g=q+ray*3.2;
    float a=max(aa.x,aa.y), sd=max(abs(q.x)-h.x,abs(q.y)-h.y), inner=max(abs(g.x)-h.x,abs(g.y)-h.y);
    vec3 warm=vec3(1.,.44,.13), glass=vigil(g/(2.*h),ray);
    glass=mix(glass,rock*warm*(.7+.9*exp(-inner*2.)),smoothstep(-a,a,inner));
    c=mix(c,glass,fade(-a,a,sd));
    // Its light on the wall: close around it, and further down than up.
    vec2 far=vec2(q.x,q.y>0.?q.y*.55:q.y);
    c+=rock*warm*step(0.,sd)*(.55*exp(-1.1*max(0.,sd))+.16*exp(-.012*dot(far,far)));
    plain=plain&&dot(far,far)>400.;
  }
  show(c,1.);
}
`;
