// The night of 静夜留白: fog with one light behind it; and the lake, which is
// almost a mirror.
import { fade } from "../homeShaders";
import { common, finish as composite } from "../shaders";
import { veil } from "./shaders";

function edit(source: string, from: string, to: string): string {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`the shared shader changed: ${from.slice(0, 80)}`);
  return parts.join(to);
}
function section(src: string, start: string, end: string, body: string): string {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b < 0) throw Error(`the shared shader changed: ${start}`);
  return src.slice(0, a) + body + src.slice(b);
}

export const sky = common + fade + veil + `
uniform vec3 eye, sweep;
uniform vec4 stage;
in vec2 uv;
in vec3 ray;
uniform sampler2D vapor;
float density(vec2 st){return textureLod(vapor,st,0.).r;}
void main(){
  vec3 dir=normalize(ray);
  vec2 v=dir.xy/max(.05,-dir.z);
  v.y=max(0.,v.y);
  float up=v.y, seconds=stage.w;
  // Banks of fog, long and flat, moving so slowly that one has to look twice.
  vec2 st=vec2(v.x*.13+seconds*.0009,v.y*1.15+.17);
  float bank=textureLod(vapor,st,2.).r*.7+density(st*vec2(2.7,2.3)+vec2(-seconds*.0013,.41))*.3;
  float thick=smoothstep(.34,.70,bank);
  vec3 c=veil(v)*mix(1.,.56+.88*thick,smoothstep(.02,.12,up));
  // Higher up the fog thins to wisps.
  c+=silver(.0036*thick*thick*exp(-up*2.));
  // The far shore: a line of hills that the fog has almost taken.
  float hill=.017+.024*exp(-sq((v.x+.33)*3.1))+.011*exp(-sq((v.x-.08)*6.))+.017*exp(-sq((v.x-.62)*4.))
    +.006*(noise(vec2(v.x*17.,1.))-.5)+.002*(noise(vec2(v.x*71.,2.))-.5);
  float under=hill-v.y;
  c*=1.-.34*smoothstep(-.0012,.002,under)*sq(smoothstep(.0,.05,v.y+.01*(bank-.5)));
  // A few stars where the sky is clear, right at the top.
  vec2 at=v*83., id=floor(at), k=vec2(hash(id),hash(id+9.));
  vec2 d=fract(at)-.2-.6*vec2(hash(id+3.),hash(id+5.));
  c+=silver(.16)*sq(sq(k.y))*step(.945,k.x)*exp(-dot(d,d)*900.)*smoothstep(.2,.5,up)*(1.-thick)*(1.-sweep.z);
  c=mix(c,fogTone(),sweep.z*(.22+.62*exp(-up*5.)));
  pixel=vec4(.5*sqrt(max(c,vec3(0.)))+dither(),.75);
}`;

// What falls in front of a double must not be drawn out with it. Flakes and
// streaks are at most 16 pixels wide, brighter than the wall on both sides, and
// bluer than any concrete, which tells them from the piers between dark windows.
const SETTLED = `
vec4 settled(vec2 at){
  vec4 s=texture(scene,at);
  if(sweep.z>0.&&abs(s.a-.2)<.015){
    vec2 side=vec2(9./float(textureSize(scene,0).x),0.);
    float blue=smoothstep(.004,.011,s.b-s.r-.05*s.g);
    s.rgb=mix(s.rgb,min(s.rgb,max(texture(scene,at-side).rgb,texture(scene,at+side).rgb)),blue);
  }
  return s;
}
`;

const LAKE = `
  // Far out the fog has taken the lake.
  if(far.a>.998) return far.rgb;
  // Slow swell and a finer shiver. What stands near its own double shows it
  // clean; the higher it rises, the more the lake draws it out.
  const vec2 tile=vec2(310.,96.);
  float level=mip(dx/tile,dy/tile); // of the swell; the finer waves stand log2(3.1) above it
  vec2 swell=textureLod(weather,hit.xz/tile+seconds*vec2(.0035,-.011),level).gb-.5;
  vec2 fine=textureLod(weather,hit.xz/tile*3.1+seconds*vec2(-.011,.027),level+1.63).gb-.5;
  vec2 slope=(swell+.4*fine)*vec2(.0075,.016)*(1.+2.8*wet);
  float path=length(hit-eye);
  // Rings run out from the paper boat.
  vec2 about=hit.xz-boat; about.y*=1.15;
  float r=length(about), near=exp(-r*.052);
  slope+=about/max(1.,r)*sin(r*.62-seconds*1.9)*near*.012*smoothstep(3.,12.,r);
  if(wet>0.) for(int i=0;i<2;i++){
    float size=i<1?19.:33.;
    vec2 cell=hit.xz/size+float(i)*.37, id=floor(cell);
    float born=hash(id+float(i)*31.);
    if(born>.3+.6*wet) continue;
    float life=seconds*(1.05-.4*float(i))+born*7., age=fract(life);
    vec2 d=(fract(cell)-.5-.36*(vec2(hash(id+floor(life)),hash(id.yx+floor(life)+3.))-.5))*size;
    float out2=length(d), ring=sin((out2-age*size*.42)*2.4)*exp(-sq((out2-age*size*.42)*.6))*(1.-age);
    slope+=d/max(.3,out2)*ring*.05*min(1.,wet*3.)*min(1.,2.2/max(.01,abs(dx.y)+abs(dy.y)));
  }
  vec3 mirrored=reflect(view,normalize(vec3(-slope.x,1.,-slope.y)));
  mirrored.y=max(.003,mirrored.y);
  // How far the light has come over the water, from the houses or from the boat.
  float back=max(0.,hit.z-street.z)/max(.05,-mirrored.z), way=mark>.25?5.:back, spread=way/(way+path);
  vec3 image=vec3(0.);
  for(int i=0;i<7;i++){
    float k=float(i)-3., weight=i==3?.22:abs(k)<1.5?.18:abs(k)<2.5?.13:.08;
    vec2 turn=2.*slope+vec2(0.,k*(.0004+.0062*sq(spread)));
    vec2 to=clamp(uv+.5*lens.xy*vec2(turn.x,-turn.y)*spread*vec2(1.,1.9),vec2(.002),vec2(.998));
    vec4 there=settled(to);
    if(mark<.25&&there.a>.25&&there.a<.68) there=vec4(0.);
    float solid=smoothstep(.02,.17,there.a);
    vec3 seen=vec3(0.);
    if(solid<1.) seen=veil(mirrored.xy/max(.05,-mirrored.z)+vec2(0.,k*.012));
    if(solid>0.) seen=mix(seen,mix(decode(there.rgb),decode(textureLod(small,to,0.).rgb),.75*smoothstep(.06,.4,spread)),solid);
    image+=weight*seen;
  }
  float grazing=clamp(1.+view.y,0.,1.), fresnel=.03+.97*sq(sq(grazing))*grazing;
  // The letter itself stays the brightest thing in the picture.
  float most=max(image.r,max(image.g,image.b));
  image*=1./(1.+.75*max(0.,most-.12));
  vec3 water=waterDeep+image*fresnel*1.05;
  // Mist on the water: long rags near the houses, and beyond them nothing else.
  float rag=textureLod(weather,vec2(hit.x*.00083+seconds*.0013,hit.z*.0027-.2),0.).r*.65+textureLod(weather,vec2(hit.x*.0029-seconds*.0019,hit.z*.0071+.3),0.).r*.35;
  float beyond=far.a, veiled=smoothstep(.36,.7,rag)*(.55*exp(-sq((hit.z-street.z-40.)/210.))+.35*beyond);
  vec3 lit=decode(texture(wideGlow,vec2(uv.x,min(.99,uv.y+.06))).rgb);
  water=mix(water,far.rgb*.8+lit*.35,veiled);
  water=mix(water,fogTone(),.42*sweep.z*exp(-max(0.,hit.z)*.006));
  return mix(water,far.rgb,beyond);
#endif
}
`;

export const finish = edit(edit(edit(section(edit(edit(composite,
  "uniform vec4 lens;\nuniform float seconds", `uniform vec4 lens;\nuniform vec2 boat;\n${fade}${veil}uniform float seconds`),
  "vec3 surface(vec3 rx,vec3 ry){", `${SETTLED}vec3 surface(vec3 rx,vec3 ry,float mark,vec4 far){`),
  "vec2 dx=(rx-ray*rx.y/down).xz*t", "vec4 silhouette(vec4 mid,float about){", `vec2 dx=(rx-ray*rx.y/down).xz*t, dy=(ry-ray*ry.y/down).xz*t;${LAKE}`),
  // The lake is not only where nothing stands, but also where a double lies.
  "float river=1.-smoothstep(.0,.48,raw.a);", "float river=1.-smoothstep(.34,.56,raw.a);"),
  "c=max(vec3(0.),c+river*(surface(rx,ry)-waterDeep));", `vec4 far=shoreless(ray.xy/max(.05,-ray.z),sweep.z);
    vec4 here=texture(scene,uv);
    vec3 lake=surface(rx,ry,here.a,far);
    // Snow and rain in front of the lake stay: over open water in the
    // difference, over a double in what stands out from its plain wall.
    if(here.a<.1) c=max(vec3(0.),c+river*(lake-far.rgb*far.a));
    else {
      vec3 fallen=here.a<.215?decode(here.rgb)-decode(settled(uv).rgb):vec3(0.);
      c=mix(c,lake+fallen,river);
    }`),
  ".rgb)*.012+decode(texture(mediumGlow,uv).rgb)*.034+wide*.15", ".rgb)*.022+decode(texture(mediumGlow,uv).rgb)*.062+wide*.125");
