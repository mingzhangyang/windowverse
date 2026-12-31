import { edit } from "./edit";
import { harborAir } from "../harborShaders";
import { sky as nightSky, finish as composite } from "../shaders";

// Keep the stage's moon, stars, weather and compositing. Replace just the
// cloud deck and the mirror, with boundaries checked on import in both builds.
function section(src: string, start: string, end: string, body: string) {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b < 0) throw Error("harbour shader changed: " + start);
  return src.slice(0, a) + body + src.slice(b);
}

/** The city's beam in a warmer light. It opens wider and frays into streaks,
 *  and the lantern's halo is held back so that its ironwork stays red. */
export const beamAir = edit(edit(edit(harborAir, "radius=3.+u*.047", "radius=3.+u*.056"),
  "beam*=(1.", "beam*=(.93+.07*sin(atan(miss.y,3.+.056*u)*13.+u*.006))*(1."),
  "mix(accent,vec3(1.),.32)*(beam*(.34+.26*sweep.z)+halo*(.44+1.6*facing))", "vec3(1.,.56,.2)*(beam*(.36+.26*sweep.z)+halo*(.2+1.6*facing))");

export const sky = section(edit(nightSky, harborAir, beamAir), `float lift=max(e,0.)`, `c=mix(c,fogTone(),sweep.z`, `
  // Long strands of cirrus. Curl the bank towards the moon.
  // In a tall frame they melt away before its top edge, where a phone's page
  // carries the sky on in one soft colour: a strand cut off there shows a seam.
  float tall=step(1.1*dFdy(uv.y),dFdx(uv.x));
  vec2 v2=dir.xy/max(.1,-dir.z);
  vec2 st=vec2(v2.x,v2.y-.22*sq(v2.x+.14))*vec2(.55,3.)+vec2(seconds*.001,.15);
  st.y+=.13*density(st*.82);
  float thin=density(st)*.74+density(st*3.7)*.26;
  c+=vec3(.028,.062,.095)*smoothstep(.49,.8,thin)*smoothstep(.04,.16,e)*smoothstep(1.,2.,r)*(1.-tall*smoothstep(.84,.985,uv.y));
  if(v2.y<.26){
    // Rounded, wooded hills in four depths. Sea mist pools at the foot of each,
    // so the next one stands dark in front of it. Villages gather along the
    // shore: clusters of lamps at uneven heights, with dark coast in between.
    // The nearest one that stands here hides the rest: start from it.
    float crest[4]; int first=3;
    for(int i=3;i>=0;i--){
      float j=float(i), z=5200.-j*1430.;
      vec2 at=(eye.xy+v2*(eye.z+z))/(1160.+z);
      float x=at.x+j*2.7;
      first=i; crest[i]=-1.;
      // Well above it, whatever its trees do.
      if(at.y>.183-j*.02) continue;
      crest[i]=.077-j*.004+(.082-.016*j)*noise(vec2(x*4.3,j))+.018*noise(vec2(x*13.,j+5.));
      if(crest[i]-at.y>.0006) break;
    }
    for(int i=first;i<4;i++){
      float j=float(i), z=5200.-j*1430.;
      vec2 at=(eye.xy+v2*(eye.z+z))/(1160.+z);
      float x=at.x+j*2.7, y=at.y, hill=crest[i];
      if(hill-y<-.0052) continue; // more than the trees can add
      hill+=.0024*noise(vec2(x*90.,j))+.0018*noise(vec2(x*330.,j));
      float under=hill-y;
      if(under<-.001) continue;
      float drift=density(vec2(x*.9+seconds*.0012,y*3.2+j*.31));
      float mist=smoothstep(.004,.082,under+.09*(drift-.5));
      float canopy=.62+.5*noise(vec2(x*150.,y*210.))+.3*noise(vec2(x*41.,y*66.));
      vec3 tone=mix(vec3(.0105,.03,.043),vec3(.0016,.0062,.0098),j/3.)*canopy;
      tone+=cool*.011*exp(-under*230.);
      tone=mix(tone,mix(vec3(.07,.122,.15),vec3(.044,.088,.113),j/3.)*(.38+1.3*drift*drift+.3*drift),mist*.94);
      if(i<3){
        float shore=.069-.008*j+.05*noise(vec2(x*3.7,j+9.));
        float town=smoothstep(.36,.66,noise(vec2(x*7.3,j*5.+13.)))*smoothstep(.0,.014,hill-shore);
        tone+=accent*town*(.05*exp(-abs(y-shore)*170.)+.014*exp(-abs(y-shore)*42.));
        for(int r=0;r<3;r++){
          float lane=float(r), lx=x*(330.+lane*37.), k=floor(lx);
          float h=hash(vec2(k,j*7.+lane));
          vec2 d=vec2(fract(lx)-.3-.4*fract(h*37.),(y-shore-lane*(.0016+.0034*noise(vec2(x*19.,j))))*330.+h*1.6-.8);
          tone+=vec3(1.,.55,.17)*step(1.-.72*town*(1.-.28*lane),h)*(.5+2.3*fract(h*91.))*exp(-dot(d,d)*30.);
        }
      }
      c=mix(c,tone,smoothstep(-.0006,.0006,under));
    }
  }
  `);

// Integrate the lit elevation vertically at the reflected longitude. Each
// wave samples the same instantaneous lights but never a legible upside-down page.
export const finish = section(edit(composite, "uniform float seconds", "uniform vec2 skiff;\nuniform float seconds"), `const vec2 tile=vec2(620,190);`, `return mix(water,fogTone()`, `
  const vec2 tile=vec2(128,57);
  float level=mip(dx/tile,dy/tile); // of the swell; the finer waves stand log2(2.9) above it
  vec2 slope=textureLod(weather,hit.xz/tile+seconds*vec2(.008,-.023),level).gb-.5;
  vec2 fine=textureLod(weather,hit.xz/tile*2.9+seconds*vec2(-.02,.046),level+1.54).gb-.5;
  vec2 ripple=(slope+.58*fine)*(1.+wet);
  float glint=smoothstep(-.1,.34,ripple.y+.3*ripple.x);
  vec3 reflected=reflect(view,normalize(vec3(-.085*ripple.x,1.,-.16*ripple.y)));
  float x=hit.x+(hit.z-street.z)*reflected.x/max(.1,-reflected.z);
  // Quiet water: deep blue, a little sky on the backs of the waves.
  vec3 water=waterDeep+vec3(.1,.52,.86)*(.018+.031*glint*glint)*(.75+.25*smoothstep(700.,0.,hit.z));
  vec3 foot=basis*(vec3(x,0.,street.z)-eye);
  float u=rise(foot,0.).x;
  vec3 sum=vec3(0.);
  for(int i=0;i<7;i++){
    float v=rise(foot,26.+float(i)*37.).y;
    if(v>.0 && v<1.) sum+=decode(textureLod(mediumGlow,vec2(clamp(u,.01,.99),v),0.).rgb);
  }
  // Lit writing makes columns; ordinary rooms leave just a trace of warmth,
  // so there is dark water between them. The sea turns lamplight to amber.
  float lit=dot(sum,vec3(.3,.6,.1));
  sum=mix(sum,vec3(1.55,.7,.19)*lit,.82)*(.1+.9*smoothstep(.5,2.4,lit));
  float lamp=hit.x+(hit.z-street.y)*reflected.x/max(.1,-reflected.z);
  float post=1./(1.+sq(lampOffset(lamp)/(1.5+.007*reach)));
  float bx=hit.x+(hit.z-beacon.z)*reflected.x/max(.1,-reflected.z)-beacon.x;
  float flash=pow(max(0.,dot(sweep.xy,normalize(eye.xz-beacon.xz))),12.);
  float path=(1.3+flash*2.)/(1.+sq(bx/(4.+reach*.015)));
  float strength=(.035+.26*glint+1.25*glint*glint*glint)*(.8+.6*fine.x);
  water+=strength*(sum*.4+accent*(path+.9*post*exp(-reach*.005)*(1.-smoothstep(-80.,-36.,hit.x-beacon.x)))*vec3(1.,.9,.6));
  // Broken line of foam at the toe of the boulders.
  float foam=exp(-sq((hit.z-108.+slope.x*17.)*.084))*smoothstep(-101.,-48.,hit.x-beacon.x);
  float spray=noise(vec2(hit.x*.12,seconds*.35))*noise(vec2(hit.x*.7,hit.z*.5+seconds*.8));
  water+=vec3(.36,.47,.54)*foam*(.05+.5*glint+1.6*spray*spray);
  vec2 boat=hit.xz-skiff;
  if(boat.y>0.){
    water*=1.-.84*exp(-sq(boat.y*.018)-sq(boat.x*.019));
    water+=accent*.63*glint*exp(-sq((boat.x-14.+13.*slope.x)*.091)-sq(boat.y*.021));
  }
  `);
