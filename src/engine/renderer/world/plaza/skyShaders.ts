// The night over the square: rain cloud lit from below, the city beyond in
// layers of haze; and the flooded stone that carries the picture upside down.
import { fade } from "../homeShaders";
import { finish as composite, sky as night } from "../shaders";
import { edit, market } from "./shaders";

function section(src: string, start: string, end: string, body: string): string {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b < 0) throw Error(`the shared shader changed: ${start}`);
  return src.slice(0, a) + body + src.slice(b);
}

const beyond = `
${fade}${market}
// Light of the city on the underside of the cloud and in the rain below it,
// for a line of sight given by its tangents.
vec3 dusk(vec2 v){
  float up=max(0.,v.y), d=(v.x-.315)/(.115+.3*up);
  return rose*(.72*exp(-d*d)*exp(-up*8.6)+1.7*exp(-3.*d*d)*exp(-up*17.))+vec3(.036,.028,.125)*exp(-up*3.8)*(.75+.25*exp(-sq(v.x*2.4)));
}
// Towers behind towers, each row a little paler. They keep clear of the middle.
vec3 quarter(vec3 c,vec2 v){
  if(v.y>.3) return c;
  vec2 lean=(eye.xy-vec2(middle,120.))*vec2(1.,.5);
  for(int i=0;i<4;i++){
    float j=float(i), wide=.017+.0065*j;
    vec2 p=v+lean/(6400.-1300.*j);
    float at=p.x/wide+j*.37, id=floor(at), k=hash(vec2(id,j*7.+1.)), u=fract(at);
    float open=smoothstep(.06,.4,abs(p.x-.02));
    float top=(.012+.012*j)+(.028+.15*open)*(.2+.8*k*k)*(1.-.12*j);
    // Steps and a mast on some.
    float s=hash(vec2(id+3.,j)); top+=.011*step(.45,s)*step(abs(u-.35-.3*s),.2);
    if(s>.74) top=max(top,top+.03*step(abs(u-.5),.02+.01*j));
    if(u>.93-.1*s) top-=.03;
    float under=top-p.y;
    if(under<0.) continue;
    vec3 body=mix(dusk(p)*(.86-.12*j)+skyUpper*.4,vec3(.0045,.0075,.017),.1+.17*j);
    // Windows: rows of specks, most of them out.
    vec2 g=vec2(u*(4.+j),p.y*(210.-24.*j)), w=vec2(fract(g.x),fract(g.y));
    float on=step(.66,hash(floor(g)+vec2(id*13.,j)))*step(.2,w.x)*step(w.x,.72)*step(.25,w.y)*step(w.y,.75);
    vec3 tone=mix(vec3(1.,.55,.25),vec3(.5,.75,1.),step(.6,hash(vec2(id,floor(g.y)+j))));
    body+=tone*on*(.1+.05*j)*(.5+k);
    // Tubes up the edges and masts of a few, paler with distance.
    float neon=hash(vec2(id+11.,j+2.));
    // None stands next to the writing.
    if(neon>.38&&abs(p.x)>.31){
      vec3 tube=neon>.86?vec3(.1,.5,1.):neon>.68?vec3(1.,.16,.6):vec3(.4,.2,1.);
      float px=.00042/wide;
      body+=tube*(.34+.2*j)*(.75+.5*open)*(fade(px,2.4*px,abs(u-.05))+fade(px,2.4*px,abs(u-.88))+.7*fade(.0004,.0011,under)+.8*step(.74,s)*step(top-.03,p.y)*step(abs(u-.5),.02+.01*j)+.16*exp(-9.*min(u,1.-u))*exp(-under*22.));
    }
    c=mix(c,body,smoothstep(0.,.0011,under));
  }
  return c;
}
void main(){
  vec3 dir=normalize(ray);`;

export const sky = section(edit(edit(night, `void main(){
  vec3 dir=normalize(ray);`, beyond),
  // No stars through falling rain.
  "c+=stars*night.y", "c+=stars*night.y*fade(0.,.1,sweep.z)"), `float lift=max(e,0.)`, `c=mix(c,fogTone(),sweep.z`, `
  vec2 v2=dir.xy/max(.1,-dir.z);
  // A low deck that drifts to the left, torn here and there; its folds take
  // the colour of the streets below.
  float lift=max(e,0.)+.16;
  vec2 st=vec2(dir.x,dir.z)/lift*vec2(.1,.2)+vec2(.23+seconds*.0009,.31);
  float f=density(st)*.66+density(st*2.6+.37)*.34, fold=density(st+vec2(-.012,.02))*.66+density((st+vec2(-.012,.02))*2.6+.37)*.34;
  float cover=smoothstep(.36,.62,f), rim=clamp((f-fold)*6.+.45,0.,1.);
  c+=dusk(v2)*(.75+1.1*cover*rim);
  c=mix(c,skyUpper*(.55+.8*rim)+dusk(v2)*(.5+1.2*rim),.7*cover*smoothstep(.02,.2,e));
  if(dir.z<-.05) c=quarter(c,v2);
  `);

// The flooded square: polished stone under a skin of water. The lookup goes to
// the facades the ray would meet, row by row, so a letter keeps its shape; the
// same light, drawn out towards the camera, lies over it in long streaks.
export const finish = section(edit(edit(edit(composite, "uniform vec4 lens;\nuniform float seconds", `uniform vec4 lens;\n${fade}${market}uniform float seconds`),
  "t=(-7.0-eye.y)/down", "t=(-1.-eye.y)/down"),
  ".rgb)*.012+decode(texture(mediumGlow,uv).rgb)*.034+wide*.15", ".rgb)*.035+decode(texture(mediumGlow,uv).rgb)*.08+wide*.125"),
  `const vec2 tile=vec2(620,190);`, `return mix(water,fogTone()`, `
  vec2 at=hit.xz-vec2(middle,0.), foot=vec2(abs(dx.x)+abs(dy.x),abs(dx.y)+abs(dy.y));
  // Slabs, 26 by 26, with a gutter at every sixth.
  vec2 g=abs(fract(at/26.+.5)-.5)*26., aa=max(vec2(.02),.6*foot), gut=abs(fract(at/156.+.5)-.5)*156.;
  vec2 line=(1.-smoothstep(vec2(.16)-aa,vec2(.16)+aa,g))*min(vec2(1.),.32/aa), drain=(1.-smoothstep(vec2(.9)-aa,vec2(.9)+aa,gut))*min(vec2(1.),1.8/aa);
  float seam=max(line.x,line.y), channel=max(drain.x,drain.y), slab=hash(floor(at/26.+.5)+.5);
  float road=1.-smoothstep(64.,66.,hit.z);
  // Hollows hold water, the rest is wet.
  float low=textureGrad(weather,at/vec2(560.,330.)+vec2(.18,.4),dx/vec2(560.,330.),dy/vec2(560.,330.)).r+.07*(slab-.5);
  low+=.05*(textureGrad(weather,at/130.,dx/130.,dy/130.).r-.5);
  float pool=(.72+.28*smoothstep(.36,.54,low))*(1.-.8*channel)*(1.-.5*seam)*(1.-.35*road);
  // Rain: rings that spread and fade, and the shiver they leave.
  vec2 slope=(textureGrad(weather,hit.xz/vec2(150.,64.)+seconds*vec2(.008,-.02),dx/vec2(150.,64.),dy/vec2(150.,64.)).gb-.5)*(.3+.75*wet);
  for(int i=0;i<2;i++){
    float size=i<1?17.:29.;
    vec2 cell=hit.xz/size+float(i)*.37, id=floor(cell);
    float born=hash(id+float(i)*31.), life=seconds*(1.1-.4*float(i))+born*7., age=fract(life);
    vec2 d=(fract(cell)-.5-.36*(vec2(hash(id+floor(life)),hash(id.yx+floor(life)+3.))-.5))*size;
    float r=length(d), ring=sin((r-age*size*.42)*2.6)*exp(-sq((r-age*size*.42)*.62))*(1.-age);
    slope+=d/max(.3,r)*ring*1.5*min(1.,wet*3.)*min(1.,2.2/max(.01,foot.y))*step(born,.35+.6*wet);
  }
  vec3 reflected=reflect(view,normalize(vec3(-.009*slope.x,1.,-.017*slope.y)));
  reflected.y=max(.004,reflected.y);
  float back=max(0.,hit.z-street.z), rise=reflected.y/max(.05,-reflected.z), aside=reflected.x/max(.05,-reflected.z);
  vec3 clear=vec3(0.), film=vec3(0.);
  for(int i=0;i<5;i++){
    float k=float(i)-2.;
    // Low rays meet the traffic before they meet the towers.
    float Y=back*rise-1.+k*(.7+.0012*back), z=street.z;
    float Y1=(hit.z-38.)*rise-1.+k*1.4;
    vec3 far=vec3(hit.x+back*aside,max(.4,Y),z);
    if(hit.z>38.&&Y1<12.) far=vec3(hit.x+(hit.z-38.)*aside,max(.2,Y1),38.);
    vec2 s=clamp(onScreen(far),vec2(.004),vec2(.996));
    clear+=decode(textureLod(small,s,0.).rgb)*(k==0.?.4:abs(k)<1.5?.2:.1);
    vec2 m=clamp(onScreen(vec3(far.x+2.*slope.x,max(.4,(Y+4.)*exp2(k*.75)),z)),vec2(.004),vec2(.996));
    film+=decode(textureLod(mediumGlow,m,0.).rgb)*(k==0.?.3:abs(k)<1.5?.22:.13);
  }
  // Colour streaks over the stone; white light stays in the mirror, so the
  // letters keep their strokes.
  float most=max(film.r,max(film.g,film.b)), least=min(film.r,min(film.g,film.b));
  film*=smoothstep(.3,.8,1.-least/max(.0004,most));
  // The shops and the lit trees at the kerb reach further: columns of their
  // colour run down the square and leave the stone under the letters dark.
  float down2=back*rise, column=hit.x+back*aside;
  vec2 k1=clamp(onScreen(vec3(column+2.*slope.x,9.,street.z)),vec2(.004),vec2(.996)), k2=clamp(onScreen(vec3(column+3.*slope.x,24.,street.z)),vec2(.004),vec2(.996));
  vec3 kerb=decode(textureLod(small,k1,1.).rgb)*1.5*exp(-.0135*down2)+decode(textureLod(mediumGlow,k2,0.).rgb)*exp(-.0085*down2);
  most=max(kerb.r,max(kerb.g,kerb.b));
  film+=kerb*(.25+.75*kerb/max(.0004,most))*smoothstep(.01,.2,most)*(.3+.95*noise(vec2(column*.19,down2*.03)))*.6*step(66.,hit.z);
  float grazing=clamp(1.+view.y,0.,1.), fresnel=.14+.68*sq(sq(grazing))*grazing;
  vec3 stone=vec3(.0095,.0095,.027)*(.6+.55*slab+.25*noise(at*.5))*(1.-.6*seam);
  stone+=murk(hit.x,0.)*.12*(.7+.6*slab)+shop*.022*exp(-max(0.,hit.z-10.)*.02);
  if(road>0.){
    // Asphalt with lane marks, between the kerb and the square.
    float lane=abs(abs(hit.z-35.)-12.), dash=step(.4,fract(hit.x/26.));
    vec3 tar=vec3(.0048,.006,.0105)*(.8+.5*noise(hit.xz*.8));
    tar+=vec3(.05,.055,.065)*(fade(.3,.5+aa.y,lane)*dash+fade(.3,.6+aa.y,abs(hit.z-35.)))*min(1.,.7/aa.y);
    stone=mix(stone,tar,road);
  }
  vec3 water=stone*mix(.9,.45,pool)+film*fresnel*(2.1-.5*pool)*(.8+.4*slab)+clear*fresnel*2.05*pool;
  water=mix(water,stone*.4,.55*channel);
  `);
