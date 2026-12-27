// Angular silhouettes stay attached to the horizon as the camera moves.
export const hills = `
  if(waterfront>.5){
    float x=atan(dir.x,-dir.z);
    float dusk=exp(-sq((x+.54)*3.9)-sq((e-.13)*13.));
    c+=vec3(.25,.057,.016)*dusk*(.34+.59*thin)*(.56+.66*noise(vec2(x*16.,e*111.)));
    for(int i=0;i<3;i++){
      float layer=float(i), u=x+layer*3.;
      float ridge=.133+.117*x-.037*layer+.042*noise(vec2(u*7.,layer))
        +.017*noise(vec2(u*27.,5.))+.004*noise(vec2(u*120.,3.))+.002*noise(vec2(u*700.,.6));
      float fog=clamp((ridge-e)*4.,0.,.4);
      float road=ridge-.026-.009*sin(x*34.);
      float lights=step(.71,hash(vec2(floor(x*280.),layer)));
      float point=exp(-sq((e-road)*1600.)-sq((fract(x*280.)-.5)*4.));

      vec3 stone=mix(skyUpper,skyTop,.24+.25*layer)+hazeTone*(.14+fog);
      c=mix(c,stone,1.-smoothstep(ridge-.0007,ridge+.0007,e));
      c+=accent*point*lights*.33*smoothstep(.29,.41,x)*step(.5,layer);
    }
  }`;

// The two components are the position and flux of the lamp in this cell.
// Keep these in sync with the poles in buildWorld.
export const quayLights = `
vec2 quayLight(float x){
  float centre=(floor(x/street.x)+.5)*street.x;
  float lamp=centre+11.*sin(centre*.038);
  return vec2(lamp,1.7+1.5*sin(lamp*.041));
}
`;

export const canopy = `
vec3 garden(vec2 q,vec3 pos,float seed){
  if(n.z<.5) discard;
  vec2 st=pos.xy+seed*17.;
  float tuft=noise(q*5.2+seed);
  float sprig=noise(st*vec2(.32,.23));
  float leaf=noise(st*vec2(.8,1.21)+sprig);
  float fill=.38*tuft+.33*sprig+.29*leaf;
  float rim=2.*length(q)+.92*(.52-fill);
  if(rim>.91 || (rim>.58 && leaf+.37*sprig<.33)) discard;

  // An outward normal for the clump, perturbed at the scale of a spray.
  vec3 normal=normalize(vec3(2.*q+vec2(tuft,leaf)-.5,max(.16,1.-rim*rim)));
  float sky=max(0.,dot(normal,vec3(.4,.8,.31)));
  vec2 lamp=quayLight(pos.x);
  vec2 light=vec2(lamp.x,25.)-pos.xy;
  float pool=lamp.y/(1.+dot(light,light)*.0038);
  float facing=max(0.,dot(normal,normalize(vec3(light,6.))));
  float scatter=smoothstep(.37,.69,fill);
  float shine=smoothstep(.58,.92,leaf);
  vec3 c=wallTone*.29+vec3(.003,.009,.003)*scatter;
  c+=cool*sq(sky)*(.013+.038*shine);
  c+=vec3(.022,.034,.008)*sky*scatter;
  c+=accent*pool*(.021+.26*facing)*(.11+scatter*shine+.3*scatter);
  return c*(.62+.78*sprig);
}
`;

// Additional materials share the instanced building pass.
export const residentialMaterials = `
  if(kind==43 || kind==48){
    bool horizontal=shape.x>shape.y;
    vec2 st=horizontal?pos.yx:vec2(n.x==0.?pos.x:pos.z,pos.y);
    float bevel=horizontal?2.*min(p.y,span.y-p.y):edge;
    float wash=exp(-p.y*.052)+.56*exp(-pos.y*.036);
    c=cutStone(st,bevel,moonLit,top)*(.68+.27*shape.w);
    if(horizontal){
      float lip=1.-smoothstep(.0,.44,p.y);
      c=c*(.48+.74*lip)+cool*.024*lip;
      c+=stoneTone*(.25+.46*lip)*shape.w;
    } else {
      float uplight=exp(-abs(pos.y-125.)*.047)*step(.5,shape.w);
      c+=accent*shape.w*(.008+.17*wash+.078*uplight)*(.52+.48*moonLit);
      c+=stoneTone*.28*joints(p.x,3.6,.17);
    }
    if(kind==48 && pos.y>120.){
      vec2 cell=(pos.xy-cells.xy)*vec2(1.,-1.)/cells.zw;
      vec3 light=bounce(cell,pane.xy,pane.z,n.xy*vec2(1.,-1.));
      float falloff=1./(1.+sq((pos.z-street.z)*.52));
      c+=light*falloff*(.058+.079*abs(n.y)+.042*abs(n.x));
    }
  } else if(kind==49){
    float bark=noise(pos.xy*vec2(2.3,.13));
    vec2 lamp=quayLight(pos.x);
    float pool=lamp.y/(1.+sq((pos.x-lamp.x)*.083)+sq((pos.y-25.)*.064));
    c=(wallTone*.55+accent*.074*pool)*(.46+.66*bark);
  } else if(kind==44){
    vec2 bay=p/vec2(9.,12.);
    vec2 q=fract(bay);
    float k=hash(floor(bay)+shape.w*15.);
    float suite=hash(floor(bay*vec2(.34,1.))+shape.w*39.);
    float frame=smoothstep(.02,.12,min(q.x,1.-q.x))*smoothstep(.12,.25,q.y)*(1.-smoothstep(.78,.86,q.y));
    float drape=.33+.67*smoothstep(.04,.31,abs(q.x-k));
    float lamp=smoothstep(.66,.91,.64*suite+.36*k);
    float light=.43+.4*exp(-sq((q.y-.35)*6.));
    float inset=.48+.52*smoothstep(.0,.31,min(q.x,1.-q.x));
    float lintel=exp(-q.y*7.);
    c=stoneTone*(.57+.33*moonLit+.31*q.y)*(.73+.27*inset);
    c+=accent*.055*lamp*inset;
    vec3 inside=wallTone*(.42+.36*k)+warmRoom*lamp*drape*light*.56;
    c=mix(c,inside,frame);
    c+=stoneTone*.54*step(.91,q.y)+cool*.014*step(.96,q.y);
    c*=1.-.59*lintel;
    c*=1.-.42*(1.-smoothstep(.015,.087,abs(q.x-.5)));
    c+=accent*lamp*.037*q.y;
    c*=.54+.46*smoothstep(.02,.23,q.y);
  } else if(kind==45){
    float seam=.76+.24*step(.17,fract(pos.x*.43));
    c=wallTone*(.53+.66*moonLit+.4*shape.w)*seam;
    c+=cool*.025*exp(-p.y*2.);
  } else if(kind==46){
    float flute=.33+.67*smoothstep(.0,.12,fract(pos.x*.25));
    c=stoneTone+accent*(.063+1.18*exp(-(shape.y-p.y)*.105))*flute;
  } else if(kind==47){
    c=wallTone+.014*cool+.032*stoneTone+cool*.046*step(.9,fract(pos.x*.19));
  } else`;

// All addresses are local to a single tower. Decode the current emission
// before interpolation: the atlas stores two different curves for alpha.
export const adjacentLight = `
vec3 emission(vec2 id,vec2 count,float start){
  if(any(lessThan(id,vec2(0.))) || any(greaterThanEqual(id,count))) return vec3(0.);
  int i=int(start+id.x+count.x*id.y);
  vec4 data=texelFetch(lamps,ivec2(i&255,i>>8),0);
  float a=round(data.a*255.);
  vec3 ink=data.rgb*data.rgb;
  if(a>=128.) return mix(accent,ink,.28)*((a-128.)/127.);
  float suite=hash(vec2(floor(id.x/3.),id.y)+start);
  float resident=mix(.03+smoothstep(.65,.93,suite),1.,bustle);
  return mix(warmRoom,ink,.26)*(.28*sq(a/ROOM_SCALE)*resident);
}
// Bilinear footprint in window units. A wall facing away from a window
// gets the diffuse term only; the reveal facing it receives most of the light.
vec3 bounce(vec2 cell,vec2 count,float start,vec2 normal){
  vec2 base=floor(cell);
  vec2 f=fract(cell);
  vec2 weight=clamp(f+.38*normal,0.,1.);
  vec3 a=mix(emission(base,count,start),emission(base+vec2(1,0),count,start),weight.x);
  vec3 b=mix(emission(base+vec2(0,1),count,start),emission(base+1.,count,start),weight.x);
  return mix(a,b,weight.y);
}
// Joint width is specified in world units. Filter narrow courses when the
// facade is only a few pixels across, avoiding flashing seams during a dolly.
float joints(float coordinate,float pitch,float width){
  float x=abs(fract(coordinate/pitch+.5)-.5)*pitch;
  float aa=max(.015,.55*fwidth(coordinate));
  return (1.-smoothstep(width-aa,width+aa,x))*min(1.,2.*width/aa);
}
vec3 cutStone(vec2 st,float edge,float sun,float up){
  float seed=hash(floor(st/vec2(6.,13.)));
  float fleck=noise(st*vec2(2.4,4.3));
  float vein=abs(noise(st*vec2(.38,.11)+fleck*.11)-.43);
  float rough=.79+.27*seed+.21*fleck-.14*exp(-vein*21.);
  float trim=exp(-max(edge,0.)*1.4);
  float seam=joints(st.y,13.,.14);
  vec3 stone=mix(stoneTone,wallTone,.13)*rough*(.88+.91*sun+.48*up);
  return stone*(1.-.52*seam)+cool*.05*trim+stoneTone*.32*joints(st.y+.26,13.,.10);
}
`;

export const reveals = `
    if(waterfront>.5 && kind==1){
      vec2 v=q/cells.zw;
      vec2 s=q/size;
      float cap=smoothstep(-.48,-.21,v.y);
      float lip=smoothstep(.34,.46,v.y);
      float seam=joints(p.x,3.*cells.z,.36);
      float returnFace=smoothstep(.30,.43,abs(v.x));
      float bevel=exp(-abs(sd-.22)*2.8);
      float sill=lip*(1.-.55*returnFace);
      // Cool stone around a deep painted frame. The real window border
      // remains dark even when its neighbours are lit.
      float tier=floor(id.y/3.);
      float bayShade=hash(vec2(floor(id.x/4.),tier)+pane.w);
      float stone=.25+.29*cap+.25*returnFace+.47*lip;
      c=mix(wallTone,stoneTone,.29+.34*seam)*stone*(.81+.34*noise(pos.xy*.75));
      c+=cool*.021*sill+stoneTone*.21*returnFace;
      c*=.76+.52*bayShade;
      c*=.52+.48*smoothstep(-.48,-.11,v.y);
      c*=1.-.63*bevel;
      vec3 indirect=bounce(cell,vec2(pane.z,shape.w),pane.w,vec2(0.));
      c+=indirect*(.045+.094*sill+.048*returnFace)*(1.-.65*bevel);
      // The glass is darker under the lintel. Reflections run across suites
      // and pick up the sky at the edges, split by a fine vertical mullion.
      float glint=sq(noise(vec2(ray.x*19.,2.)))+.05;
      float mullion=joints(q.x+size.x*.14,size.x,.105);
      glass=(glass*(.18+.32*glint)+wallTone*(.25+.4*panel))*(.45+.55*cap);
      glass+=cool*(.007+.026*openSky)*(.4+panel)*smoothstep(-.2,.48,s.x);
      glass*=1.-.74*mullion;
      glass*=.58+.76*bayShade;
    }`;

export const residentialSide = `
    vec2 bay=vec2(p.x/9.,(p.y-3.)/8.5);
    vec2 f=fract(bay);
    vec2 open=smoothstep(vec2(.04,.08),vec2(.13,.22),min(f,1.-f));
    float suite=hash(floor(bay*vec2(.35,1.))+shape.x);
    float room=hash(floor(bay)+shape.w);
    float tint=noise(vec2(pos.z*.061,pos.y*.012));
    vec3 glazing=wallTone*.34+cool*(.007+.033*tint);
    glazing+=warmRoom*smoothstep(.81,.96,.7*suite+.3*room)*(.22+.2*f.y);
    c=mix(stoneTone*(.36+.3*moonLit+.17*f.y),glazing,open.x*open.y);
    c*=.74+.26*smoothstep(.0,.16,f.y);
    c+=cool*.02*joints(p.y-3.,17.,.36);
`;

export const ferryMaterials = `
  if(kind==53){
    c=wallTone*(.62+1.5*shape.w+.52*moonLit)+accent*.078*exp(-p.y*2.);
  } else if(kind==54){
    vec2 q=vec2(fract(p.x/7.),p.y/shape.y);
    float k=hash(vec2(floor(p.x/7.),4.));
    float windowMask=smoothstep(.04,.17,min(q.x,1.-q.x))*step(.15,q.y)*step(q.y,.68);
    c=mix(stoneTone*1.2,warmRoom*(.15+.6*k)*(.5+.6*step(.3,q.x)),windowMask);
    c*=1.-.82*step(.46,q.y)*step(abs(q.x-.6),.18)*step(.55,k);
  } else if(kind==56){
    float ring=length(local.xy/shape.xy);
    if(ring>.5 || ring<.27) discard;
    c=mix(vec3(.48,.048,.016),vec3(.48),step(abs(local.x*local.y),.71));
  } else if(kind==55) c=vec3(3.8,.17,.03);
  else`;

// Weather.gb holds derivatives of a seamless height field. Move the swells
// and the finer cross waves separately. Screen derivatives are taken before
// branching on water coverage and transformed with the same wave coordinates.
export const riverSurface = `
vec2 ripples(vec2 at,vec2 dx,vec2 dy,vec2 tile,vec2 drift){
  return textureGrad(weather,(at+drift*seconds)/tile,dx/tile,dy/tile).gb-.5;
}

vec3 river(vec3 hit,vec3 view,vec2 dx,vec2 dy){
  vec2 at=hit.xz;
  float reach=max(0.,hit.z);
  mat2 crosswind=mat2(.982,-.189,.189,.982);
  vec2 swell=ripples(at,dx,dy,vec2(650,341),vec2(-1.9,3.1));
  vec2 chop=ripples(crosswind*at,crosswind*dx,crosswind*dy,vec2(231,152),vec2(.8,1.86));
  vec2 fine=ripples(at,dx,dy,vec2(88,81),vec2(-.72,-1.06));
  vec2 slope=(swell*.16+chop*.26+fine*.19)*(1.+wet*.52);

  // The ferry moves towards -x. Diverging wave fronts trail the stern.
  vec2 boat=at-riverfront.xy;
  float aft=max(0.,boat.x-34.);
  float side=abs(boat.y)-8.-.22*aft;
  float wash=smoothstep(0.,26.,aft)*exp(-aft*.0065);
  float crest=wash*exp(-abs(side)/(5.+.039*aft));
  slope.y+=crest*sign(boat.y)*(.12*sin(side*.52)+chop.x*.27);
  vec3 reflected=reflect(view,normalize(vec3(-slope.x,1.,-slope.y)));
  vec2 direction=reflected.xy/max(.1,-reflected.z);
  vec2 bank=hit.xy+direction*(hit.z-street.z);
  vec2 screen=onScreen(vec3(bank,street.z));
  vec2 inside=1.-smoothstep(vec2(.46),vec2(.5),abs(screen-.5));
  // Keep the warm windows in the reflection, blurred by the pixel footprint.
#ifdef NO_BLOOM
  vec4 mirror=textureLod(scene,screen,0.);
#else
  vec4 mirror=textureLod(mediumGlow,screen,0.);
#endif
  vec3 image=mix(skyUpper*.65,decode(mirror.rgb),inside.x*inside.y*smoothstep(.47,.76,mirror.a));
  float grazing=clamp(1.+view.y,0.,1.);
  float fresnel=.12+.82*sq(sq(grazing))*grazing;
  float light=clamp(.62+1.24*chop.y+.86*fine.x+.64*swell.y,.12,1.45);
  vec3 c=waterDeep*(.96+.29*light)+(image*.58+waterSheen*.19)*fresnel*light;

  // A rough specular lobe around each light. Unresolved capillary waves
  // broaden the streak without blurring its brightest facets into a stripe.
  vec2 toQuay=hit.xy+direction*(hit.z-street.y);
  float v=(toQuay.y-25.)/(23.+reach*.055);
  float spec=0.;
  // Adjacent lamps overlap at grazing angles. Fade the tails before a
  // sample moves into the next pair, even where lamp spacing is uneven.
  float start=floor(toQuay.x/street.x-.5);
  for(int j=0;j<2;j++){
    float centre=(start+float(j)+.5)*street.x;
    vec2 lamp=quayLight(centre);
    float u=(toQuay.x-lamp.x)/(4.+reach*.014);
    float fade=1.-smoothstep(.71,1.,abs(toQuay.x-centre)/street.x);
    spec+=lamp.y*exp(-1.32*abs(u))*fade;
  }
  c+=mix(accent,vec3(1.),.086)*spec*(.041+1.06*sq(light))*exp(-.48*sq(v)-reach*.0026);
  // The pier casts a broken shadow under the projecting deck.
  float deck=abs(at.x-riverfront.z-493.);
  c*=1.-.6*(1.-smoothstep(76.,84.,deck))*exp(-abs(at.y-34.)*.055);

  // Intersect the reflected ray with the front of the cabin. The hull
  // obscures the quay, broken at the waterline by the same short waves.
  vec2 cabin=vec2(boat.x,-7.)+direction*(boat.y-10.);
  float hull=(1.-smoothstep(42.,49.,abs(cabin.x)))*(1.-smoothstep(13.,21.,cabin.y));
  float panes=step(abs(cabin.x-3.),38.)*smoothstep(.0,3.,cabin.y)*(1.-smoothstep(8.,12.,cabin.y));
  float windowLight=hash(vec2(floor((cabin.x+36.)/7.),4.));
  vec3 ferryLight=wallTone*.43+warmRoom*panes*(.18+.47*windowLight)*light;
  c=mix(c,ferryLight,hull*smoothstep(8.,16.,boat.y)*exp(-max(0.,boat.y-25.)*.009));
  float foam=smoothstep(.13,.95,light)*crest;
  float bow=exp(-sq((boat.x+40.)/12.)-sq((abs(boat.y)-10.)/6.));
  return c+cool*(.78*foam+.18*wash*exp(-abs(boat.y)*.043)+.39*bow*light);
}
`;

// Nearby leaves sit well outside the focal plane of the towers. Project
// their branch on the near bank after the river so its soft edge can
// partially cover both reflected and direct light without another pass.
export const nearLeaves = `
  if(waterfront>.5 && eye.z>street.w+40. && ray.z<-.01){
    vec2 q=eye.xy+ray.xy*((street.w-eye.z)/ray.z)-vec2(riverfront.z-261.,0.);
    if(abs(q.x)<119. && q.y<124.){
      float twig=noise(q*vec2(.093,.136));
      float leaves=noise(q*vec2(.22,.31));
      float trunk=max(abs(q.x-(q.y-45.)*.26)-5.,q.y-88.);
      trunk=min(trunk,max(abs(q.y+.28*q.x-46.)-2.,abs(q.x-30.)-31.));
      float sprig=min(length((q-vec2(25.,82.))*vec2(.84,1.)),
                      length((q-vec2(61.,29.))*vec2(1.,1.24)));
      sprig=min(sprig,length(q-vec2(4.,35.))*.9);
      sprig=min(sprig,length(q-vec2(47.,94.))*1.4);
      sprig=min(sprig,length(q-vec2(54.,62.))*1.6);
      float branch=min(trunk,sprig-25.+(twig-.5)*28.);
      float cover=1.-smoothstep(-6.,6.,branch+(leaves-.5)*11.);
      cover*=smoothstep(90.,275.,eye.z-street.w)*(1.-smoothstep(103.,124.,q.y));
      vec3 shade=wallTone*.29+vec3(.033,.047,.014)*sq(twig)*leaves;
      c=mix(c,shade,cover*.98);
    }
  }
`;
