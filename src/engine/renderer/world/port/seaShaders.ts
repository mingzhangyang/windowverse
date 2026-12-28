import { edit } from "./edit";
import { sky as nightSky, finish as composite } from "../shaders";

// Keep the stage's moon, stars, weather and compositing. Replace just the
// cloud deck and the mirror, with boundaries checked on import in both builds.
function section(src: string, start: string, end: string, body: string) {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b < 0) throw Error("harbour shader changed: " + start);
  return src.slice(0, a) + body + src.slice(b);
}

export const sky = section(nightSky, `float lift=max(e,0.)`, `c=mix(c,fogTone(),sweep.z`, `
  // Long strands of cirrus. Curl the bank towards the moon.
  vec2 v2=dir.xy/max(.1,-dir.z);
  vec2 st=vec2(v2.x,v2.y-.22*sq(v2.x+.14))*vec2(.55,3.)+vec2(seconds*.001,.15);
  st.y+=.13*density(st*.82);
  float thin=density(st)*.74+density(st*3.7)*.26;
  c+=cool*.11*smoothstep(.49,.78,thin)*smoothstep(.04,.16,e)*smoothstep(1.,2.,r);
  if(v2.y<.26){
    // Three headlands at different depths. The road down each slope
    // falls into a bank of sea mist before the next ridge.
    for(int i=0;i<3;i++){
      float j=float(i), z=4200.-j*1470.;
      vec2 point=(eye.xy+v2*(eye.z+z))/(1160.+z);
      float x=point.x+j*2.7, y=point.y;
      float coast=.071-j*.026+.082*noise(vec2(x*7.,j));
      float hill=coast+.019*noise(vec2(x*23.,7.))+.009*noise(vec2(x*52.,j))+.004*noise(vec2(x*224.,j))+.002*noise(vec2(x*695.,j));
      float dep=hill-y;
      vec2 here=vec2(x,y);
      float fog=density(here*vec2(2.,10.)+seconds*.0015);
      float rock=density(here*vec2(8.,3.));
      float haze=smoothstep(.001,.074,coast-y+.095*(fog-.5));
      vec3 ridge=mix(vec3(.013,.046,.078),vec3(.001,.006,.013),j*.45)*(.31+rock);
      ridge+=cool*(.009+.19*haze)*fog;
      float road=coast-.012+.005*noise(vec2(x*25.,j));
      float lx=x*303., k=floor(lx);
      float lamps=hash(vec2(k,j));
      float lit=smoothstep(.18,.57,noise(vec2(x*14.,8.)))*smoothstep(.28,.72,lamps);
      vec2 d=vec2(fract(lx)-.5,(y-road)*303.+lamps*1.3-.6);
      ridge+=accent*lit*(1.6*exp(-dot(d,d)*27.)+.12*exp(-dot(d,d)*2.));
      ridge+=accent*.037*exp(-abs(y-road)*208.)*smoothstep(.14,.61,noise(vec2(x*14.,8.)));
      c=mix(c,ridge,smoothstep(-.0006,.0006,dep));
    }
  }
  `);

// Integrate the lit elevation vertically at the reflected longitude. Each
// wave samples the same instantaneous lights but never a legible upside-down page.
export const finish = section(edit(composite, "uniform float seconds", "uniform vec2 skiff;\nuniform float seconds"), `const vec2 tile=vec2(620,190);`, `return mix(water,fogTone()`, `
  const vec2 tile=vec2(170,88);
  vec2 slope=textureGrad(weather,hit.xz/tile+seconds*vec2(.008,-.023),dx/tile,dy/tile).gb-.5;
  vec2 fine=textureGrad(weather,hit.xz/tile*2.9+seconds*vec2(-.02,.046),dx/tile*2.9,dy/tile*2.9).gb-.5;
  vec2 ripple=(slope+.58*fine)*(1.+wet);
  float glint=smoothstep(-.06,.35,ripple.y+.37*ripple.x);
  vec3 reflected=reflect(view,normalize(vec3(-.061*ripple.x,1.,-.16*ripple.y)));
  float x=hit.x+(hit.z-street.z)*reflected.x/max(.1,-reflected.z);
  vec3 water=waterDeep+vec3(.13,.65,.94)*(.01+.048*glint*glint);
  float u=onScreen(vec3(x,0.,street.z)).x;
  vec3 sum=vec3(0.);
  for(int i=0;i<7;i++){
    float v=onScreen(vec3(x,26.+float(i)*37.,street.z)).y;
    if(v>.0 && v<1.) sum+=decode(textureLod(mediumGlow,vec2(clamp(u,.01,.99),v),0.).rgb);
  }
  float lamp=hit.x+(hit.z-street.y)*reflected.x/max(.1,-reflected.z);
  float post=1./(1.+sq(lampOffset(lamp)/(1.5+.007*reach)));
  float bx=hit.x+(hit.z-beacon.z)*reflected.x/max(.1,-reflected.z)-beacon.x;
  float flash=pow(max(0.,dot(sweep.xy,normalize(eye.xz-beacon.xz))),12.);
  float path=(1.3+flash*2.)/(1.+sq(bx/(4.+reach*.015)));
  float strength=(.014+.19*glint+1.91*sq(sq(glint)))*(.78+.72*fine.x);
  water+=strength*(sum*.42+accent*(path+.51*post*(1.-smoothstep(-80.,-36.,hit.x-beacon.x)))*vec3(1.,.85,.41));
  // Broken line of foam at the toe of the boulders.
  float foam=exp(-sq((hit.z-108.+slope.x*17.)*.084))*smoothstep(-101.,-48.,hit.x-beacon.x);
  water+=cool*foam*(.062+.59*glint);
  vec2 boat=hit.xz-skiff;
  if(boat.y>0.){
    water*=1.-.84*exp(-sq(boat.y*.018)-sq(boat.x*.019));
    water+=accent*.63*glint*exp(-sq((boat.x-14.+13.*slope.x)*.091)-sq(boat.y*.021));
  }
  `);
