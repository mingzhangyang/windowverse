// The same indexed cube supplies two kinds of closed solids. The grid
// attribute on a sector holds the radial unit vector and taper. On a roof
// bay it holds the gable's taper, lateral ridge offset and slab pitch.
// Waterfront receivers (48) use the unmodified cube and store pane addresses instead.
export const harborVertex = `
  if(kind>=20 && kind!=48){
    if(grid.w>0.){
      vec2 radial=grid.xy, tangent=vec2(radial.y,-radial.x);
      float radius=dimensions.x*.5;
      vec2 corner=windowInfo.w*radial+2.*vertex.x*windowInfo.z*tangent;
      local.xz=corner*radius*mix(1.,grid.z,vertex.y+.5)*mix(windowInfo.y,1.,vertex.z+.5);
      if(normal.z!=0.) {
        float slope=radius*windowInfo.w*(1.-grid.z)/dimensions.y;
        n=normalize(vec3(radial.x,slope,radial.y))*normal.z;
      } else if(normal.x!=0.) n=vec3(tangent.x,0.,tangent.y)*normal.x;
    } else {
      local.x+=(grid.y-grid.x*local.x)*(vertex.y+.5);
      local.y+=grid.z*local.x;
      n.y+=(abs(n.x)*grid.x*dimensions.x*.5-n.x*grid.y)/dimensions.y;
      n.x-=n.y*grid.z;
      n=normalize(n);
    }
  }
`;

// Integrate a soft beam by its closest approach to the viewing ray.
// Limit the viewing segment to the visible surface, so the beam can
// pass behind a roof or the lantern's metalwork. No extra depth texture.
export const harborAir = `
uniform vec3 beacon;
uniform vec3 sweep; // horizontal beam axis (x,z), fog intensity
vec3 harborAirlight(vec3 eye, vec3 dir, float depth){
  vec3 v=eye-beacon, axis=vec3(sweep.x,0.,sweep.y);
  float a=dot(dir,axis), b=dot(v,dir);
  float u=clamp((dot(v,axis)-a*b)/max(.0001,1.-a*a),0.,530.);
  float t=clamp(u*a-b,0.,depth);
  vec3 miss=v+dir*t-axis*u;
  float radius=3.+u*.047;
  float beam=exp(-dot(miss,miss)/sq(radius));
  beam*=(1.-smoothstep(10.,530.,u))*smoothstep(8.,32.,u);
  float facing=pow(max(0.,-a),18.);
  float halo=exp(-length(v+dir*clamp(-b,0.,depth))*.046);
  return mix(accent,vec3(1.),.32)*(beam*(.34+.26*sweep.z)+halo*(.44+1.6*facing));
}
`;

export const harborMaterials = `
  if(kind>=20){
    float sun=max(0.,dot(n,vec3(-.64,.66,.37)));
    float rough=.82+.24*noise(pos.xz*.41+pos.y*.12);
    if(kind==20){
      float level=(local.y/shape.y+.5)*6.;
      vec3 paint=mix(vec3(.54,.55,.48),vec3(.55,.046,.022),step(1.,mod(level,2.)));
      float shade=smoothstep(0.,.12,min(level,6.-level));
      c=paint*rough*(.12+.42*sun)*(.44+.56*shade);
      // Narrow, recessed windows along the spiral stair.
      vec2 aperture=vec2(abs(local.x),abs(fract(level)-.5)*shape.y/6.);
      if(mod(level,2.)<1. && aperture.x<3. && aperture.y<6.)
        c=aperture.x<1.9 && aperture.y<4.7 ? warmRoom*.86 : wallTone;
    } else if(kind==21){
      c=stoneTone*(.42+.53*sun+shape.w)*rough;
      c+=cool*.035*sun;
    } else if(kind==22){
      float seam=step(.88,fract(pos.z*.16));
      c=wallTone+cool*(.04+.12*sun)*(.71+.29*seam)*rough;
    } else if(kind==23){
      float bar=step(.1,fract((local.z+shape.z*.5)/5.));
      c=cool*(.066+.14*sun)*(.28+.72*bar)+warmRoom*.028*shape.w;
    } else if(kind==24){
      float power=pow(max(0.,dot(sweep.xy,normalize(eye.xz-beacon.xz))),16.);
      float fresnel=.86+.14*cos(local.y*3.14);
      c=mix(accent,vec3(1.),.32)*(.5+2.5*power)*fresnel*(.34+.76*exp(-sq(local.y*.1)));
    } else if(kind==25){
      c=vec3(.36,.048,.025)*rough*(.31+sun);
    } else if(kind==27){
      vec2 courses=vec2(wall.x/11.+floor(pos.y/5.)*.5,pos.y/5.);
      float bed=smoothstep(.02,.14,min(fract(courses.x),fract(courses.y)));
      c=stoneTone*(1.+sun)*rough*(.32+bed*(.58+.49*hash(floor(courses))));
      c+=accent*.16*exp(-length(vec2(wall.x,pos.y-20.))*.12);
    } else if(kind==28){
      float mist=exp(-max(0.,pos.y)*.006)*(.27+.21*noise(pos.xy*vec2(.004,.02)));
      c=skyHorizon*(.19+.38*shape.w+mist+.1*noise(pos.xy*.023));
    } else c=shape.w<0. ? vec3(2.,.06,.015) : vec3(.02,1.2,.61);
  } else`;

// A vertical path of light on wind-ruffled water, located by the actual
// lens and reflected ray. It brightens when the beam sweeps over the eye.
export const harborWater = `
  if(beacon.y>0.){
    // The lamp's path on the water, brighter as the beam passes the viewer.
    float focus=pow(max(0.,dot(sweep.xy,normalize(eye.xz-beacon.xz))),12.);
    float across=hit.x+(hit.z-beacon.z)*reflected.x/max(.12,-reflected.z)-beacon.x;
    water+=accent*(.03+.22*focus)/(1.+sq(across/(5.+reach*.03)))*facing;
  }
`;
