// HDR scene values use a display-referred palette with extra headroom for
// luminous surfaces. Alpha stores distance to the eye for the focus pass.
const noise = /* glsl */ `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float field(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float clouds(vec2 p) {
  float v=0., a=.52;
  for(int i=0;i<6;++i){
    v+=a*field(p);
    p=mat2(1.67,1.22,-1.22,1.67)*p+7.21;
    a*=.503;
  }
  return v;
}
const vec3 gold=vec3(1.,.617,.254);
const vec3 ice=vec3(.42,.694,1.);
`;

export const skyVS = `
varying vec3 direction;
void main() {
  direction = position;
  gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position.z = gl_Position.w;
}`;

export const skyFS = /* glsl */ `
varying vec3 direction;
uniform float seconds;
uniform bool aerial;
${noise}
void main() {
  vec3 d=normalize(direction);
  vec3 lunar=normalize(vec3(.423,.266,-1.));
  float r=length(d-lunar);
  float sun=exp(-r*3.);
  float h=max(d.y,0.);
  vec3 ink=vec3(.009,.022,.079);
  vec3 c=mix(vec3(.123,.201,.347),ink,smoothstep(.0,.39,h));
  c+=vec3(.23,.099,.046)*exp(-h*21.);
  c+=vec3(.21,.362,.57)*(sun*.43+.56*exp(-14.*r));
  vec2 cell=vec2(atan(d.x,-d.z),asin(d.y))*41.;
  float star=hash(floor(cell));
  vec2 delta=fract(cell)-vec2(.13+.74*hash(floor(cell)+.2),.13+.74*hash(floor(cell)-.4));
  c+=vec3(.9,.96,1.)*step(.56,star)*(.8+.2*sin(seconds*.6+star*81.))*
     exp(-dot(delta,delta)*mix(1600.,290.,pow(star,7.)));
  if (r<.03) {
    vec2 q=(d.xy-lunar.xy)/.027;
    float rock=clouds(q*3.+sqrt(max(0.,1.-dot(q,q)))*.68);
    vec3 moon=vec3(1.,.94,.814)*(.72+.45*smoothstep(.34,.65,rock)+.12*field(q*26.)-.16*q.x);
    c=mix(c,moon,1.-smoothstep(.026,.0274,r));
  }
  c+=vec3(1.,.78,.53)*.19*exp(-abs(r-.027)*92.);
  // Two wind speeds and a warped sampling domain break up parallel bands.
  vec2 st=vec2(atan(d.x,-d.z)*5.,h*23.)-vec2(seconds*.019,0.);
  st.y+=.55*clouds(st*.87)+.63*field(st*.31);
  float a=clouds(st+2.4);
  float b=clouds(st*vec2(1.28,1.84)+vec2(seconds*.024,6.));
  float density=a*.75+b*.25;
  float fringe=smoothstep(.48,.56,density)-smoothstep(.56,.69,density);
  vec3 vapor=mix(vec3(.78,.39,.28),vec3(.143,.204,.33),smoothstep(.0,.24,h));
  vapor+=ice*.67*exp(-r*6.);
  vapor*=.18+.52*b+.55*fringe;
  c=mix(c,vapor,smoothstep(.416,.687,density)*(.91-.72*exp(-r*16.)));
  c+=vec3(.21,.093,.044)*exp(-h*12.-abs(d.x+.38)*2.);
  // In free orbit, steep downward views can see below the cloud deck.
  if(aerial) c=mix(c,vec3(.34,.24,.25),1.-smoothstep(-.038,.023,d.y));
  gl_FragColor=vec4(c,1.);
}`;

export const solidVS = /* glsl */ `
attribute vec4 style;
flat varying vec4 data;
varying vec3 world, axis, span;
centroid varying vec2 local;
void main() {
  data=style;
  vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
  world=w.xyz;
  axis=normalize(mat3(instanceMatrix)*normal);
  span=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
  local=uv;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const solidFS = /* glsl */ `
flat varying vec4 data;
varying vec3 world,axis,span;
centroid varying vec2 local;
uniform float seconds;
uniform samplerCube environment;
uniform bool reflections;
${noise}
void main() {
  vec3 V=cameraPosition-world;
  float distanceToEye=length(V);
  V/=distanceToEye;
  vec3 N=normalize(axis);
  float kind=data.w;
  float altitude=max(world.y,0.);
  vec3 c=data.rgb;
  bool pane=kind<0.;
  if(pane) {
    float energy=abs(kind)-1.;
    bool letter=kind < -4.;
    if(letter) {
      c*=min(1.07,(energy-4.)*1.09)*(.966+.034*local.y);
    } else {
      float room=hash(floor((world.xy-local*span.xy+.01)/vec2(5.,9.)));
      float blind=mix(.48,1.,smoothstep(.1,.33,local.x))*(.75+.25*local.y);
      c=c*energy*blind*mix(vec3(1.,.81,.58),vec3(.53,.85,1.),step(.83,room));
      c+=ice*(.032+.042*room);
    }
  } else if(kind < 4.) {
    // 0 = private message facade, 1 = procedural tower, 2 = crown, 3 = plant.
    float side=abs(N.x);
    vec2 dims=vec2(mix(span.x,span.z,side),span.y);
    vec2 xy=clamp(local,0.,1.)*dims;
    vec2 edge=min(xy,dims-xy);
    float roof=step(.5,abs(N.y));
    float key=data.x;
    c=vec3(.028,.046,.083)+ice*min(altitude*.00031,.12);
    c*=.72+.28*max(0.,dot(N,normalize(vec3(.44,.53,.77))));
    if(roof>.5) {
      // Rooftop expansion joints, membrane and edge flashing.
      vec2 deck=local*span.xz;
      float seam=min(fract(deck.x/7.),fract(deck.y/8.));
      c+=ice*(.034+.045*step(.1,seam));
      c+=gold*.31*exp(-min(min(deck.x,span.x-deck.x),min(deck.y,span.z-deck.y))*.8);
    } else {
      vec2 count=max(vec2(1.),floor(dims/vec2(4.5+key*3.,7.1+key*3.)));
      vec2 cell=local*count, slot=fract(cell), id=floor(cell);
      float rand=hash(id+key*122.);
      float floorLight=hash(vec2(id.y,key));
      float rib=1.-smoothstep(.018,.14,min(slot.x,1.-slot.x));
      c+=ice*(rib*.063+step(.938,slot.y)*.049);
      if(kind==1. || (kind==0. && N.z<.5)) {
        float windowMask=smoothstep(.04,.18,slot.x)*(1.-smoothstep(.84,.975,slot.x))*
                     smoothstep(.035,.19,slot.y)*(1.-smoothstep(.77,.91,slot.y));
        float activeRoom=step(.67,rand*.72+floorLight*.28);
        vec3 tone=mix(vec3(1.,.68,.341),ice,step(.77,hash(id*.23+key)));
        float brightness=(.17+.93*pow(rand,6.))*(.47+.53*slot.y);
        c+=tone*windowMask*brightness*activeRoom;
        if(data.y>.6) c+=gold*.43*exp(-abs(edge.x-2.)*1.95);
        if(data.z>.68) c+=ice*.24*step(.971,slot.y)*step(.51,floorLight);
      }
      if(kind==2.) {
        float strip=fract(local.x*max(3.,floor(dims.x/3.8)));
        c+=gold*(.14+1.37*step(.53,strip))*(.29+.71*local.y);
      }
      if(kind==3.) c*=.59;
      c+=gold*(.77*exp(-(dims.y-xy.y)*1.12)+.33*exp(-edge.x*1.14));
      c+=gold*.165*exp(-altitude*.026);
    }
  }
  if(kind==5. && N.y>.5) {
    float dx=world.x+822., z=world.z;
    float lane=abs(dx);
    c=mix(vec3(.047,.059,.102),vec3(.085,.099,.15),step(33.,lane));
    float head=mod(z-seconds*sign(dx)*59.+floor(lane/9.)*32.,71.);
    c+=gold*.6*exp(-length(vec2(lane-35.,mod(z-1168.,24.)-12.))*.093);
    if(lane<29.) {
      float streak=exp(-abs(mod(lane,9.)-4.5)*.68)*exp(-head*.089);
      c+=streak*(dx>0. ? vec3(3.,.28,.07) : vec3(1.42,2.,2.7));
    }
  }
  if(kind==6.) {
    float glass=step(.17,local.y)*step(local.y,.78)*step(.19,fract(local.x*6.));
    c=vec3(.029,.048,.092)+mix(gold,ice,step(.83,data.x))*(glass*(.35+data.x*.56)+.33*local.y);
    if(N.y>.5) c=vec3(.052,.068,.107);
  }
  if(reflections && (kind<2. && kind>-4.) && abs(N.y)<.5) {
    // Schlick Fresnel on the glazed faces. Use a blurred probe for the
    // spandrels and a sharper reflection on the recessed window glass.
    vec3 R=reflect(-V,N);
    float fresnel=.045+.955*pow(1.-max(dot(V,N),0.),5.);
    vec3 env=textureLod(environment,R,pane ? 1.4 : 2.9).rgb;
    c+=env*(.083+fresnel*.76);
  }
  float fog=1.-exp(-max(0.,distanceToEye-965.)*.00084);
  vec3 air=mix(vec3(.33,.24,.225),vec3(.135,.217,.366),smoothstep(10.,510.,altitude));
  c=mix(c,air,fog*.91);
  gl_FragColor=vec4(clamp(c,0.,5.),min(1.,distanceToEye/4000.));
}`;
export const waterVS = `
varying vec3 world;
void main(){
  world=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;

export const waterFS = /* glsl */ `
varying vec3 world;
uniform mat4 reflectedVP;
uniform sampler2D mirrored;
uniform float seconds;
uniform float ferryX;
${noise}
void main(){
  vec4 clip=reflectedVP*vec4(world,1.);
  vec2 uv=clip.xy/clip.w*.5+.5;
  vec3 V=cameraPosition-world;
  float dist=length(V);
  vec2 q=world.xz*vec2(.072,.435);
  float swell=field(q*vec2(.13,.12)+vec2(.31,.51)*seconds);
  float ripple=field(q+vec2(-.59,1.12)*seconds+swell*1.68);
  float chop=field(q*vec2(1.69,1.93)+vec2(1.59,-.8)*seconds);
  float slope=.19*swell+.51*ripple+.30*chop-.5;
  float depth=clamp((world.z-70.)*.0024,0.,1.);
  vec2 warped=uv+vec2(.024*slope+.003*(chop-.5),slope*.113)*(.23+depth);
  vec3 mirror=texture2D(mirrored,clamp(warped,.001,.999)).rgb;
  vec3 c=vec3(.009,.031,.075)+mirror*(.68+.48*slope);
  float sparkle=smoothstep(.57,.87,ripple*.61+chop*.39);
  c+=ice*sparkle*(.053+.31*exp(-abs(V.x/dist+.408)*22.));
  vec2 bow=world.xz-vec2(ferryX,254.);
  float wake=abs(abs(bow.y)-bow.x*.125+slope*5.);
  c+=ice*smoothstep(0.,18.,bow.x)*exp(-wake*.57-max(0.,bow.x)*.011)*.54;
  c=mix(c,vec3(.16,.22,.35),smoothstep(1200.,4400.,dist));
  gl_FragColor=vec4(c,dist/4000.);
}`;

export const postVS = `
varying vec2 v;
void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}
`;
export const postFS = /* glsl */ `
varying vec2 v;
uniform sampler2D scene;
uniform float focus, strength;
${noise}
void main() {
  vec4 pix=textureLod(scene,v,0.);
  float distanceToEye=pix.a*4000.;
  float blur=clamp(abs(focus-distanceToEye)*.0015-.19,0.,1.);
  if (distanceToEye>3890.) blur=0.;
  vec3 c=mix(pix.rgb,textureLod(scene,v,1.48).rgb,blur*strength);
  // Broad halation and a tight glow. Preserve the dark gaps in glyphs.
  vec3 h=textureLod(scene,v,2.).rgb*.21+textureLod(scene,v,4.).rgb*.42+
         textureLod(scene,v,5.).rgb*.25;
  float peak=max(c.r,max(c.g,c.b));
  c+=max(h-.093,0.)*max(.0,1.-peak);
  c*=1.125;
  float m=max(c.r,max(c.g,c.b));
  if(m>.82) c*= (.82+.18*(1.-exp(-5.56*(m-.82))))/m;
  vec2 r=(v-.5)*vec2(1.,1.16);
  c*=1.-.44*dot(r,r);
  c+=(hash(gl_FragCoord.xy)-.5)*.012;
  gl_FragColor=vec4(c,1.);
}`;
