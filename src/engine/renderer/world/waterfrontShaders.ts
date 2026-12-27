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

// Additional materials share the instanced building pass.
export const residentialMaterials = `
  if(kind==43){
    float grain=.82+.36*noise(pos.xy*.67);
    float tile=.86+.14*smoothstep(.0,.1,fract(pos.y*.09));
    float bevel=exp(-edge*1.4);
    float wash=exp(-p.y*.052)+.58*exp(-pos.y*.034);
    c=(stoneTone*(.77+.79*moonLit+.48*bevel)+accent*shape.w*(.011+.14*wash))*tile*grain;
    c*=.57+.43*shape.w;
  } else if(kind==44){
    vec2 bay=p/vec2(9.,12.);
    vec2 q=fract(bay);
    float k=hash(floor(bay)+shape.w*15.);
    float suite=hash(floor(bay*vec2(.34,1.))+shape.w*39.);
    float frame=smoothstep(.02,.12,min(q.x,1.-q.x))*smoothstep(.12,.25,q.y)*(1.-smoothstep(.78,.86,q.y));
    float drape=.33+.67*smoothstep(.04,.31,abs(q.x-k));
    float lamp=smoothstep(.66,.91,.64*suite+.36*k);
    float light=.43+.4*exp(-sq((q.y-.35)*6.));
    c=stoneTone*(.42+.27*moonLit+.26*q.y);
    vec3 inside=wallTone*(.42+.36*k)+warmRoom*lamp*drape*light*.56;
    c=mix(c,inside,frame);
    c+=stoneTone*.33*step(.91,q.y);
    c*=1.-.42*(1.-smoothstep(.015,.087,abs(q.x-.5)));
    c+=accent*lamp*.037*q.y;
    c*=.54+.46*smoothstep(.02,.23,q.y);
  } else if(kind==45){
    float seam=.76+.24*step(.17,fract(pos.x*.43));
    c=wallTone*(.53+.66*moonLit+.4*shape.w)*seam;
    c+=cool*.025*exp(-p.y*2.);
  } else if(kind==46){
    float flute=.33+.67*smoothstep(.0,.12,fract(pos.x*.25));
    c=stoneTone+accent*(.037+.75*exp(-(shape.y-p.y)*.105))*flute;
  } else if(kind==47){
    c=wallTone+.014*cool+.032*stoneTone+cool*.046*step(.9,fract(pos.x*.19));
  } else`;

// Four adjacent rooms in the same tower. Decode the atlas' two distinct
// alpha encodings before collecting light. Never filter across a row edge.
export const adjacentLight = `
float roomPower(vec2 id){
  if(any(lessThan(id,vec2(0.)))||any(greaterThanEqual(id,vec2(pane.z,shape.w)))) return 0.;
  int i=int(pane.w+id.x+pane.z*id.y);
  float a=round(texelFetch(lamps,ivec2(i&255,i>>8),0).a*255.);
  return a>=128.?(a-128.)/127.:.16*sq(a/ROOM_SCALE);
}`;

export const reveals = `
    if(waterfront>.5 && kind==1){
      vec2 v=q/cells.zw;
      float floorShadow=smoothstep(-.48,-.23,v.y);
      float granite=.8+.32*noise(pos.xy*1.2);
      c=wallTone*(.62+.53*floorShadow)*granite+stoneTone*.35*smoothstep(.32,.47,v.y);
      c+=stoneTone*.18*smoothstep(.38,.5,abs(v.x));
      glass=glass*.22+wallTone*(.24+.43*panel);
      float spill=roomPower(id+vec2(1,0))*sq(.5+v.x)+roomPower(id-vec2(1,0))*sq(.5-v.x)
        +roomPower(id+vec2(0,1))*sq(.5+v.y)+roomPower(id-vec2(0,1))*sq(.5-v.y);
      c+=accent*spill*.036;
    }`;

export const ferryMaterials = `
  if(kind==53){
    c=wallTone*(.62+1.5*shape.w+.52*moonLit)+accent*.078*exp(-p.y*2.);
  } else if(kind==54){
    vec2 q=vec2(fract(p.x/7.),p.y/shape.y);
    float k=hash(vec2(floor(p.x/7.),4.));
    float windowMask=smoothstep(.04,.17,min(q.x,1.-q.x))*step(.15,q.y)*step(q.y,.68);
    c=mix(stoneTone*1.2,warmRoom*(.15+.6*k)*(.5+.6*step(.3,q.x)),windowMask);
    c*=1.-.82*step(.46,q.y)*step(abs(q.x-.6),.18)*step(.55,k);
  } else if(kind==55) c=vec3(3.8,.17,.03);
  else`;

export const river = `
  if(waterfront>.5){
    vec2 waveUV=hit.xz*vec2(.048,.51)+seconds*vec2(.08,-.16);
    float wave=noise(waveUV)*.57+noise(waveUV*2.3)*.28+noise(waveUV*5.)*.15;
    float line=lampOffset(foot+(wave-.5)*52.);
    float lampTrail=exp(-abs(line)/(.018*reach+4.5))*exp(-reach*.0029);
    float fine=noise(vec2(hit.x*.29,hit.z*.77)+seconds*.36);
    water=waterDeep*(.76+wave)+.17*image+skyUpper*.075;
    water+=mix(accent,vec3(1.),.16)*lampTrail*(.29+2.8*sq(wave))*(.19+.81*noise(vec2(foot/street.x+.5,7.)));
    water*=.22+wave*.74+fine*.76;
    float trail=hit.x-ferry.x;
    float wake=abs(hit.z-ferry.y)/(9.+.19*abs(trail));
    water+=cool*.62*smoothstep(.33,.68,wave)*exp(-sq(wake))*smoothstep(25.,75.,trail)*exp(-abs(trail)*.008);
    water+=accent*.13*exp(-sq(trail/39.)-sq((hit.z-ferry.y-31.)/39.))*wave;
  }`;
