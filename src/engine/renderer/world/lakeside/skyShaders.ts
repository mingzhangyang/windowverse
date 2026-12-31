// The night over the lake: moon, cirrus, snowy ranges with mist and hill
// villages, chimney smoke; and the water that carries their light.
import { fade } from "../homeShaders";
import { finish as composite, sky as night } from "../shaders";
import { edit } from "./shaders";

function section(src: string, start: string, end: string, body: string): string {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b < 0) throw Error(`the shared shader changed: ${start}`);
  return src.slice(0, a) + body + src.slice(b);
}

const country = `
uniform vec3 flues[4];
uniform vec2 stage;
${fade}
// Summits as tangents of the study's view: x, y and how steeply they fall.
const vec3 far0[4]=vec3[4](vec3(-.53,.27,.3),vec3(-.33,.222,.26),vec3(.12,.176,.24),vec3(.53,.222,.34));
const vec3 near0[7]=vec3[7](vec3(-.452,.279,.6),vec3(-.375,.236,.5),vec3(.034,.2,.52),vec3(.07,.172,.4),vec3(.408,.196,.5),vec3(.489,.227,.56),vec3(.302,.152,.42));
float jag(float x,float s){return (density(vec2(x*.9,s))-.5)*.06+(density(vec2(x*3.7,s+.37))-.5)*.022;}
float spurs(vec2 q){
  vec3 d=abs(vec3(density(q),density(q*2.9+.3),density(q*7.3+.7))-.5);
  return -dot(d,vec3(.5,.75,.8))-.55*abs(density(q*17.+.1)-.5);
}
// Rock and snow below a crest, in spurs that run down from it. The moon
// lights the sides turned to it.
vec3 massif(vec2 p,float under,float snow){
  float side=sign(moon.x/max(.1,-moon.z)-p.x);
  vec2 q=vec2(p.x*1.05+under*.45*side,p.y*.9+.1), to=vec2(.0046*side,.0026);
  float face=clamp((spurs(q)-spurs(q+to))*6.5+.36,0.,1.);
  float lies=smoothstep(.3,.95,face*(.28+2.4*snow*exp(-under*24.))+.9*(density(q*4.7+.6)-.5));
  return mix(vec3(.0046,.0122,.029)*(.55+1.1*face),vec3(.07,.108,.185)*(.1+1.15*face),lies);
}
float beads(vec2 p,vec2 a,vec2 b,float seed){
  float t=(p.x-a.x)/(b.x-a.x), sum=0.;
  if(t<0.||t>1.) return 0.;
  float y=p.y-mix(a.y,b.y,t)-.012*(noise(vec2(p.x*23.,seed))-.5);
  if(abs(y)>.014) return 0.;
  for(int r=0;r<3;r++){
    float lx=p.x*(330.+41.*float(r)), k=floor(lx), h=hash(vec2(k,seed+float(r)));
    vec2 d=vec2(fract(lx)-.3-.4*fract(h*37.),(y-(fract(h*57.)-.5)*.0085)*330.);
    sum+=step(.4+.17*float(r),h)*(.2+1.5*sq(fract(h*91.)))*exp(-dot(d,d)*26.);
  }
  return (sum*step(.36,noise(vec2(p.x*57.,seed+4.)))+.008*exp(-abs(y)*330.))*smoothstep(0.,.07,t)*fade(.93,1.,t);
}
vec3 land(vec3 c,vec2 v){
  if(v.y>.32) return c;
  vec2 lean=(eye.xy-vec2(stage.x,120.))*vec2(1.,.4);
  // Wooded foothills in three depths, each rising to the sides of the lake.
  // Find the nearest one that stands here: nothing behind it needs drawing.
  float over[3], x, h, under, near=-1., back=-1.; int first=-1; vec2 p, q;
  for(int i=2;i>=0;i--){
    float j=float(i);
    p=v+lean/(16000.-j*4200.); x=p.x;
    h=(x<0.?.052+.335*max(0.,-x-.095):.046+.27*max(0.,x-.035))*(1.-.27*j)-.012*j;
    // Well above it, whatever its trees do.
    if(h-p.y<-.032){over[i]=-1.; continue;}
    h+=.03*(noise(vec2(x*9.,j*3.+1.))-.5);
    under=h-p.y;
    if(abs(under+.007)<.009) under+=.008*noise(vec2(x*41.,j))+.0035*noise(vec2(x*190.,j))+.0022*noise(vec2(x*470.,j));
    over[i]=under;
    if(under>.0006){first=i; break;}
  }
  if(first<0){
    p=v+lean/30000.;
    h=0.;
    for(int i=0;i<7;i++) h=max(h,near0[i].y-near0[i].z*abs(p.x-near0[i].x)+.25*sq(p.x-near0[i].x));
    // No crag stands more than .041 above the line of its crest.
    if(h+.042>p.y) near=h+jag(p.x,.71)-p.y;
    if(near<.0009){
      q=v+lean/60000.;
      h=0.;
      for(int i=0;i<4;i++) h=max(h,far0[i].y-far0[i].z*abs(q.x-far0[i].x));
      if(h+.042>q.y) back=h+jag(q.x,.13)-q.y;
    }
    // Most of the sky is above all of it.
    if(max(near,max(back,max(over[0],max(over[1],over[2]))+.0005))<=0.) return c;
  }
  float drift=density(vec2(v.x*.62+seconds*.0007,v.y*2.6+.11)), wisp=density(vec2(v.x*1.7-seconds*.0011,v.y*6.3+.4));
  float mist=.6*drift+.4*wisp;
  vec3 pale=mix(vec3(.036,.076,.162),vec3(.108,.2,.39),smoothstep(-.32,.2,v.x)*(1.-.35*smoothstep(.24,.5,v.x)));
  if(first<0){
    if(back>0.) c=mix(c,mix(mix(massif(q*1.3+.4,back,.7),pale*.45,.5),pale*.8,smoothstep(.02,.1,back+.3*(mist-.5))),smoothstep(0.,.0009,back));
    under=near;
    if(under>0.){
      vec3 m=mix(massif(p,under,.6),pale,.05+.16*smoothstep(0.,.3,v.x));
      // Banks of cloud lie on the shoulders and fill the valley.
      float bank=smoothstep(.41,.6,mist+1.9*(under-.088)-.4*fade(.02,.05,under));
      c=mix(c,mix(m,pale*(.4+1.7*wisp*mist*1.6),.95*bank),smoothstep(0.,.0008,under));
    }
  }
  for(int i=max(0,first);i<3;i++){
    float j=float(i);
    under=over[i];
    if(under<-.0005) continue;
    p=v+lean/(16000.-j*4200.);
    float wood=.55+.55*noise(p*vec2(170.,250.))+.35*noise(p*vec2(47.,70.));
    vec3 m=mix(vec3(.0046,.0125,.0275),vec3(.0024,.0068,.015),j*.5)*wood+vec3(.006,.012,.022)*exp(-under*260.);
    float low=smoothstep(.02,.11-.02*j,under+.34*(mist-.5));
    // The valley floor drowns in it, most of all under the moon.
    low=max(low,fade(.035,.135-.02*j,p.y+.09*(mist-.5))*(1.-.16*j));
    // Moonlit air lies between the ridges, thickest on the right.
    m=mix(m,pale*.75,(.3-.11*j)*smoothstep(-.3,.3,v.x));
    m=mix(m,pale*(.55+1.8*mist*mist),(.94-.12*j)*low);
    if(i==0) m+=vec3(1.7,.78,.24)*(p.x<0.?beads(p,vec2(-.545,.17),vec2(-.325,.113),1.)+beads(p,vec2(-.45,.17),vec2(-.33,.142),2.)
      :beads(p,vec2(.385,.14),vec2(.53,.166),3.)+beads(p,vec2(.275,.098),vec2(.425,.106),4.));
    c=mix(c,m,smoothstep(-.0005,.0005,under));
  }
  return c;
}
vec3 smoke(vec3 c,vec3 dir){
  for(int i=0;i<4;i++){
    vec2 d=(eye+dir*((flues[i].z-eye.z)/dir.z)).xy-flues[i].xy;
    if(d.y<0. || d.y>58. || abs(d.x-9.)>34.) continue;
    float curl=textureLod(vapor,vec2(d.x*.005+float(i)*.31,d.y*.007-seconds*.012),1.).r-.5;
    float lean2=d.y*(.1+.006*d.y)+curl*(2.+.55*d.y), width=1.3+.12*d.y, u=(d.x-lean2)/width;
    float body=textureLod(vapor,vec2(d.x*.012+float(i)*.17,d.y*.01-seconds*.02),0.).r;
    float thick=exp(-u*u)*exp(-d.y*.04)*smoothstep(0.,2.,d.y)*fade(36.,58.,d.y)*(.2+1.3*body);
    c=mix(c,vec3(.13,.17,.27),min(.62,thick));
  }
  return c;
}
void main(){
  vec3 dir=normalize(ray);`;

const DISC = `moonTone*.56*albedo*(.62+.38*limb)*mix(.05,1.,smoothstep(-.05,.3,day))`;
export const sky = section(edit(edit(night, `void main(){
  vec3 dir=normalize(ray);`, country), DISC,
  // Earthshine keeps the night side a shade above the sky.
  `mix(vec3(.05,.066,.108)*(.55+.6*albedo),vec3(.62,.6,.8)*albedo*1.12*(.72+.28*limb),smoothstep(-.08,.36,day))`),
`float lift=max(e,0.)`, `c=mix(c,fogTone(),sweep.z`, `
  vec2 v2=dir.xy/max(.1,-dir.z);
  // Combed cirrus: one plume over the roofs, one streaming in from the right.
  vec2 at=mat2(.97,-.24,.24,.97)*v2, st=at*vec2(.75,3.9)+vec2(seconds*.0009,.2);
  st.y+=.11*(density(at*vec2(.9,1.3))-.5);
  float strand=.06+density(st)*.66+density(st*vec2(2.3,3.1)+.4)*.34;
  float where=.95*exp(-sq((v2.x-.09)*7.5)-sq((v2.y-.3)*17.))+exp(-sq((v2.x-.47)*5.5)-sq((v2.y-.245)*13.))+.28*exp(-sq((v2.x+.3)*4.)-sq((v2.y-.31)*16.));
  float silver=sq(smoothstep(.42,.76,strand))*min(1.,1.5*where)*smoothstep(1.,1.25,r);
  c+=(vec3(.058,.094,.175)+vec3(.15,.18,.26)*exp(-max(0.,r-1.)*.55))*silver;
  // Moonlight in the high haze.
  c+=(vec3(.042,.085,.17)*exp(-max(0.,r-1.)*1.05)+vec3(.05,.07,.105)*exp(-max(0.,r-1.)*5.))*step(1.,r);
  if(dir.z<-.05){ c=land(c,v2); c=smoke(c,dir); }
  `);

// Light on the lake. Every wave looks up the lit shore at the height it would
// mirror, so arches lie near the quay and the writing further out, both as
// broken gold; the moon has a road of its own.
// Every lamp has a halo and the night between them stays black: more of the
// two tighter glows than the other cities have, less of the widest.
export const finish = section(edit(composite, ".rgb)*.012+decode(texture(mediumGlow,uv).rgb)*.034+wide*.15", ".rgb)*.03+decode(texture(mediumGlow,uv).rgb)*.1+wide*.085"), `const vec2 tile=vec2(620,190);`, `return mix(water,fogTone()`, `
  const vec2 tile=vec2(118,78);
  float level=mip(dx/tile,dy/tile); // of the swell; the finer waves stand log2(2.3) above it
  vec2 slope=textureLod(weather,hit.xz/tile+seconds*vec2(.006,-.019),level).gb-.5;
  vec2 fine=textureLod(weather,hit.xz/tile*2.3+seconds*vec2(-.017,.04),level+1.20).gb-.5;
  vec2 ripple=(slope+.6*fine)*(1.+wet);
  float crest=ripple.y+.25*ripple.x, glint=smoothstep(-.06,.3,crest), spark=smoothstep(.02,.26,crest);
  vec3 reflected=reflect(view,normalize(vec3(-.07*ripple.x,1.,-.12*ripple.y)));
  float back=hit.z-street.z, x=hit.x+back*reflected.x/max(.1,-reflected.z);
  vec3 water=waterDeep*(.85+.75*glint)+vec3(.012,.0215,.037)*glint*glint*(.5+.7*smoothstep(500.,0.,hit.z));
  // How high up the far shore this stretch of water looks.
  float up=back*(eye.y+7.)/max(1.,eye.z-hit.z), u;
  vec3 foot=basis*(vec3(x,0.,street.z)-eye);
  u=clamp(rise(foot,0.).x,.008,.992);
  vec3 sum=vec3(0.);
  for(int i=0;i<7;i++){
    float v=rise(foot,5.+up*(.7+.1*float(i))+(6.+5.*float(i))*ripple.y).y;
    sum+=decode(textureLod(small,vec2(u,clamp(v,.01,.99)),0.).rgb);
  }
  float lit=dot(sum,vec3(.3,.6,.1))/7.;
  vec3 gold=mix(sum/7.,vec3(1.7,.66,.14)*lit,.8)*smoothstep(.03,.3,lit);
  water+=gold*(.16+1.9*glint*glint+11.*spark*spark)*(.9+.6*fine.x);
  // The quay's lanterns draw thin lines from the shore.
  float lx=hit.x+(hit.z-street.y)*reflected.x/max(.12,-reflected.z), k=hash(vec2(floor(lx/street.x),3.));
  float post=(.25+k)/(1.+sq((lampOffset(lx)-9.*(k-.5))/(1.7+.004*back)));
  water+=accent*vec3(1.,.8,.45)*post*exp(-back*(.004+.008*k))*(.1+1.5*glint+4.*spark);
  if(moon.w>0.){
    float away=ray.x/max(.1,-ray.z)-moon.x/max(.1,-moon.z)+.03*ripple.x;
    float road=exp(-sq(away/(.021+.000018*back))), wide=exp(-sq(away/.075));
    float facet=smoothstep(.0,.3,crest+.16*road);
    water+=vec3(.86,.83,.98)*(road*(.05+1.25*facet*facet)+wide*.12*spark)*smoothstep(-10.,30.,back)*(1.-.75*sweep.z);
  }
  // Mist lies on the far water and drifts; it takes the colour of the shore.
  float veil=textureLod(weather,vec2(hit.x*.0011+seconds*.0016,back*.0035-.2),0.).r*.7+textureLod(weather,vec2(hit.x*.0031-seconds*.0023,back*.009+.3),0.).r*.3;
  veil=smoothstep(.3,.66,veil+.12*exp(-max(0.,back)*.02))*exp(-sq(back/380.))*.85;
  water=mix(water,vec3(.044,.08,.152)+gold*.7+accent*vec3(1.,1.1,1.2)*.045*exp(-max(0.,back)*.02),veil);
  `);
