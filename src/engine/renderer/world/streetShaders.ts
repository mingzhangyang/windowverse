// U26g · Everything below the towers: traffic, the street grid seen from the
// air, the near promenade's paving and its trees.

/** Kind 50: a car. The instance sits at the middle of its lane; pane holds
 *  speed, lane length, starting offset and paint. */
export const carVertex = `if(kind==50) pos.x+=mod(windowInfo.z+windowInfo.x*traffic,windowInfo.y)-.5*windowInfo.y;`;

/** Kinds 50+: 50 car, 51 lantern glass, 52 street furniture. */
export const airMaterials = `if(kind>=50){
    float rim=sq(1.-abs(dot(n,toEye)));
    if(kind==50){
      // Lamps at the two ends, a dark body and a lit cabin between them.
      float along=local.x/shape.x*sign(pane.x)+.5, up=local.y/shape.y+.5;
      c=wallTone*(.5+pane.w)+cool*.03*step(.5,up);
      c+=accent*.1*ground;
      c+=vec3(1.,.86,.66)*3.6*smoothstep(.8,.94,along)*(1.-smoothstep(.45,.75,up));
      c+=vec3(1.7,.05,.02)*(1.-smoothstep(.05,.16,along))*(1.-smoothstep(.5,.85,up));
    } else if(kind==51){
      float core=1.-smoothstep(.08,.72,length(wall/span*vec2(1.2,.85)));
      c=accent*(1.+1.5*core)+vec3(2.1)*sq(core);
      c*=.5+.5*smoothstep(.0,.12,.5-abs(wall.x/span.x));
    } else {
      // Cast iron and timber under the lanterns.
      float lamp=1./(1.+sq((mod(pos.x-shape.w,58.)-29.)*.085));
      c=wallTone*(.34+.5*moonLit)+cool*.05*rim;
      c+=accent*lamp*(.045+.2*top+.07*max(0.,n.z))*smoothstep(0.,6.,pos.y+2.);
    }
  } else `;

/** The street grid between far blocks: rows of lamps and slow traffic,
 *  resolved close by and an even glow once a pixel covers a block. */
export const streets = `if(pos.z<-40. && noir<.5 && kind==6){
      vec2 block=vec2(126.,120.), cell=pos.xz/block;
      vec2 q=abs(fract(cell)-.5)*block;
      vec2 blur=fwidth(pos.xz);
      vec2 road=smoothstep(vec2(9.)+blur,vec2(4.),q)*vec2(8.)/(8.+blur);
      vec2 dots=.35+.65*smoothstep(.36,.1,abs(fract(pos.zx/21.)-.5));
      float life=.55+.6*noise(cell*.9);
      c+=accent*dot(road,dots)*life*(quiet>.5?.12:beacon.y>0.?.16:.42)*smoothstep(-40.,-120.,pos.z);
      c+=accent*.022*life;
    }`;

/** Paving on the camera's bank: setts, damp patches and a pool of light
 *  under each lantern. street.x spaces the far lamps; these stand 58 apart. */
export const promenade = `if(winter<.5 && beacon.y==0.){
      float depth=pos.z-street.w;
      vec2 sett=vec2(pos.x/9.+floor(depth/5.)*.5,depth/5.);
      vec2 lip=min(fract(sett),1.-fract(sett));
      vec2 soft=fwidth(sett);
      float joint=smoothstep(.02,.02+soft.x*1.5,lip.x)*smoothstep(.03,.03+soft.y*1.5,lip.y);
      float damp=noise(pos.xz*vec2(.021,.05)+7.);
      float stone=(.74+.3*hash(floor(sett)))*(.7+.45*noise(pos.xz*.21));
      float along=mod(local.x,58.)-29.;
      float light=1./(1.+sq(along*.062)+sq((depth-9.)*.034));
      // A streak towards the eye where the stone is wet.
      float lampLine=eye.x+(pos.x-eye.x)*(eye.z-street.w-6.)/max(1.,eye.z-pos.z);
      float toward=mod(lampLine-pos.x+local.x,58.)-29.;
      float streak=exp(-sq(toward*(.2-.05*damp)))*exp(-depth*.011)*(.3+.7*smoothstep(.3,.75,damp));
      c=(wallTone*.9+stoneTone*.5+cool*.012)*stone*(.5+.5*joint);
      c+=accent*(.36*light*stone*(.45+.55*joint)+.24*streak*(.6+.4*joint));
      c+=air(vec3(0.,.3,.95))*.1*smoothstep(.4,.8,damp);
    }`;

/** Kind 8: one clump of foliage. Lobed outline, leaf-sized breakup, lamp
 *  light from below and moonlight along the top. shape.w seeds the clump. */
export const foliage = `
vec3 leaves(vec2 q,vec3 pos,float seed,float moonLit){
  if(n.z<.5) discard;
  float angle=atan(q.y,q.x);
  float lobes=.5+.5*sin(angle*3.+seed*17.)*sin(angle*5.-seed*9.);
  vec2 s=pos.xy+seed*31.;
  float sprig=noise(s*.55), leaf=noise(s*1.7), tip=noise(s*3.9);
  float edge=length(q)*2.+.2*lobes+.42*(sprig-.5)+.34*(leaf-.5)+.2*(tip-.5);
  if(edge>.93) discard;
  // Gaps of sky towards the rim.
  if(edge>.6 && leaf*.6+tip*.4<.33) discard;
  vec3 bulge=normalize(vec3(q*2.,sqrt(max(.05,1.-min(.95,dot(q,q)*4.)))));
  float grain=.35+.8*leaf*leaf+.45*tip*sprig;
  float below=max(0.,-bulge.y*.75+.3), over=max(0.,dot(bulge,vec3(.45,.8,.2)));
  vec3 tone=wallTone*.55+vec3(.002,.004,.002);
  tone+=cool*.03*over*over*(1.-.5*quiet);
  tone+=accent*(.1*below+.05*max(0.,bulge.z))*smoothstep(.1,.9,edge);
  return tone*grain;
}`;

/** Winter's near bank: wind-packed snow. */
export const snowfield = `if(winter>.5){
      // Wind-packed snow: long drifts, fine crust, light spilling off the line.
      float depth=pos.z-street.w;
      float drift=noise(pos.xz*vec2(.009,.022))*.6+noise(pos.xz*vec2(.031,.07)+5.)*.4;
      float ridge=smoothstep(.1,.95,drift);
      c=mix(cool,vec3(1.),.3)*(.05+.045*ridge)*(.93+.14*noise(pos.xz*1.3))*exp(-max(0.,depth)*.0016);
      c+=accent*.075*exp(-max(0.,depth)*.02)*(.4+ridge);
    }`;
