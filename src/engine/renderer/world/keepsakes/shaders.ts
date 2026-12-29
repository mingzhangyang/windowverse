// What hangs in the few rooms ./pick chose: seen from the opening shot, gone
// before the writing begins. Every city lights and frames it its own way.
import { FINDS, KEEPSAKES } from "./pick";
import { CUTS, SHEET } from "./sheet";

const cut = (name: keyof typeof CUTS) => `vec4(${CUTS[name].map((v) => v.toFixed(1)).join(",")})`;
const is = (name: (typeof KEEPSAKES)[number]) => `what<${KEEPSAKES.indexOf(name)}.5`;

/** Needs `fade`. */
export const keepsakes = `
uniform sampler2D sheet;
uniform vec2 finds[${FINDS}]; // address of a window, what is in it
float found(int address){
  for(int k=0;k<${FINDS};k++) if(abs(finds[k].x-float(address))<.5) return finds[k].y;
  return -1.;
}
// Signed distance to an inscription, positive inside. p from its middle, y
// down; high: the height it is drawn at.
float written(vec2 p,vec4 cut,float high){
  float texel=high/cut.w;
  vec2 at=clamp(p/texel+.5*cut.zw,vec2(.5),cut.zw-.5)+cut.xy;
  return (textureLod(sheet,at/vec2(${SHEET.width}.,${SHEET.height}.),0.).r-.5)*${(2 * SHEET.spread).toFixed(1)}*texel;
}
float plate(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float heart(vec2 p){
  p=vec2(abs(p.x),.62-p.y);
  if(p.x+p.y>1.) return length(p-vec2(.25,.75))-.35355;
  vec2 d=p-.5*max(p.x+p.y,0.);
  return sqrt(min(dot(p-vec2(0.,1.),p-vec2(0.,1.)),dot(d,d)))*sign(p.x-p.y);
}
// The room it hangs in. u: from the middle of the back wall in window widths,
// y down; tall: half the window's height; tone: the lamp; soft: a pixel.
vec3 keepsake(vec2 u,float tall,float what,vec3 tone,float soft){
  // A lamp over the picture, a low cupboard under it.
  vec2 d=(u-vec2(0.,-.55*tall))*vec2(.95,1.);
  float lamp=1./(1.+dot(d,d)*5.), board=tall-.15;
  vec3 dark=tone*tone*.05, c=mix(tone*tone*.3,tone*1.05,lamp);
  vec2 p=u-vec2(0.,-.06);
  if(${is("heart")}){
    // Red glass with a light in it.
    float sd=heart(p/.5)*.5-.05, glow=exp(-max(sd,0.)*9.);
    c=c*.3+vec3(1.,.05,.055)*(.55*glow*glow+.12*glow);
    c=mix(c,vec3(1.6,.045,.05)+vec3(1.3,.3,.22)*exp(-dot(p+vec2(.1,.13),p+vec2(.1,.13))*42.),fade(-soft,soft,sd));
    c+=vec3(1.5,.45,.4)*fade(.006,.006+soft,abs(sd+.022))*.6;
  }else if(${is("birthday")}){
    // Bunting, the date and the wish painted on the wall, a cake.
    float x=(u.x+.5)*7., sag=-tall+.13-.22*u.x*u.x, drop=u.y-sag, flag=floor(x), h=fract(flag*.381+.1);
    vec3 cloth=h<.25?vec3(1.3,.2,.14):h<.5?vec3(1.3,.8,.2):h<.75?vec3(.2,.62,.75):vec3(1.2,.42,.5);
    c=mix(c,cloth*(.35+.8*lamp),fade(-soft,soft,max(abs(fract(x)-.5)/7.-.062*(1.-drop/.13),-drop)));
    c=mix(c,dark,fade(.003,.003+soft,abs(drop)));
    c=mix(c,vec3(.62,.022,.02)*(.3+.7*lamp),fade(-soft,soft,-.004-written(u-vec2(0.,-.075),${cut("birthday")},.52)));
    // A smaller cake where the window is low, clear of the writing.
    vec2 k=(u-vec2(0.,board))/mix(.7,1.,smoothstep(.5,.7,tall));
    float icing=.012*sin(k.x*62.);
    c=mix(c,vec3(1.25,.95,.72)*(.5+.5*lamp),fade(-soft,soft,plate(k+vec2(0.,.05),vec2(.15,.05),.012)));
    c=mix(c,vec3(1.2,.3,.34)*(.55+.5*lamp),fade(-soft,soft,max(plate(k+vec2(0.,.085),vec2(.152,.03),.012),k.y+.075+icing)));
    for(int i=0;i<3;i++){
      vec2 f=k-vec2(.075*float(i-1),-.147);
      c=mix(c,vec3(1.3,1.1,.8),fade(-soft,soft,plate(f,vec2(.006,.03),0.)));
      f.y+=.052;
      c+=vec3(1.8,1.,.3)*(fade(-.002,.002+soft,length(f*vec2(1.7,1.))-.017)+.3*exp(-dot(f,f)*220.));
    }
  }else if(${is("katie")}){
    // A neon tube, bent by hand.
    float sd=-written(p,${cut("katie")},.47);
    vec3 gas=vec3(1.,.1,.42);
    c=c*.12+gas*(.42*exp(-max(sd,0.)*30.)+.05*exp(-dot(p*vec2(1.,1.9),p*vec2(1.,1.9))*7.));
    c=mix(c,gas*1.9+vec3(.7,.75,.7)*fade(-.026,-.006,sd),fade(-soft,soft,sd));
  }else if(${is("year")}){
    // A poster: a striped sun going down behind the year.
    float sd=plate(p,vec2(.41,.36),.006);
    vec2 s=p-vec2(0.,-.06);
    vec3 print=mix(vec3(.05,.035,.16),vec3(.75,.12,.3),smoothstep(-.36,.36,p.y));
    float disc=max(length(s)-.215,.02+.35*max(s.y,0.)-abs(fract(s.y*17.)-.5)*.8*step(0.,s.y)-.02*step(s.y,0.));
    print=mix(print,mix(vec3(1.5,1.,.28),vec3(1.5,.25,.3),smoothstep(-.2,.2,s.y)),fade(-soft,soft,disc));
    float year=-written(p-vec2(0.,.165),${cut("year")},.385);
    print=mix(print,vec3(.05,.03,.14),fade(.014-soft,.014+soft,year));
    print=mix(print,vec3(1.6,1.4,1.05),fade(-soft,soft,year));
    c*=1.-.45*fade(0.,.05,plate(p-vec2(.012,.02),vec2(.41,.36),.006));
    c=mix(c,vec3(1.05,.85,.62),fade(-soft,soft,sd-.014));
    c=mix(c,print*(.45+.65*lamp),fade(-soft,soft,sd));
  }else{
    // Brush and ink. The name lies in a frame, a single character hangs as a scroll.
    bool wide=${is("shan")}; bool first=${is("yi")};
    vec2 half2=wide?vec2(.43,.235):vec2(.33,min(.5,tall-.12));
    if(!wide) p.y=u.y+.03;
    float sd=plate(p,half2,.003), grain=.95+.05*sin(p.y*310.)*sin(p.x*270.);
    vec3 paper=vec3(1.45,1.22,.88)*(.42+.62*lamp)*grain;
    c*=1.-.5*fade(0.,.05,plate(p-vec2(.014,.022),half2,.01));
    if(wide){
      c=mix(c,vec3(.13,.045,.02)*(.5+lamp),fade(-soft,soft,sd-.026));
      c=mix(c,paper,fade(-soft,soft,sd));
    }else{
      // Silk mount and its two rods.
      vec2 rod=vec2(p.x,abs(p.y)-half2.y);
      c=mix(c,vec3(.3,.24,.13)*(.5+.7*lamp),fade(-soft,soft,sd));
      c=mix(c,paper,fade(-soft,soft,plate(p,half2-vec2(.03,.07),0.)));
      c=mix(c,vec3(.12,.04,.02)*(.6+lamp),fade(-soft,soft,plate(rod,vec2(half2.x+.03,.014),.01)));
      c=mix(c,dark,fade(.003,.003+soft,abs(p.y+half2.y+.07-.28*abs(p.x)))*step(p.y,-half2.y)*step(abs(p.x),.25));
    }
    float ink=wide?written(p,${cut("shan")},.41):first?written(p+vec2(0.,.03),${cut("yi")},.6):written(p+vec2(0.,.03),${cut("fan")},.57);
    c=mix(c,vec3(.016,.012,.012),fade(-soft,soft,-ink));
    vec2 seal=p-(wide?vec2(.375,.165):vec2(.24,half2.y-.12));
    c=mix(c,vec3(.95,.06,.03)*(.45+.6*lamp),fade(-soft,soft,plate(seal,vec2(.026),.004))*(.75+.25*step(.3,fract(seal.x*42.))));
  }
  // The cupboard's edge catches the lamp; books and a cup lean on it.
  float under=u.y-board;
  c=mix(c,dark+tone*.5*exp(-70.*max(under,0.))*lamp,smoothstep(-soft,soft,under));
  if(!(${is("birthday")})||${is("heart")}){
    vec2 b=u-vec2(-.33,board);
    float k=floor(b.x*38.), high=.075+.045*fract(sin(k*91.7+what)*437.);
    c=mix(c,mix(tone*tone*.16,tone*.6,fract(sin(k*37.1+what)*917.))*step(.14,fract(b.x*38.)),fade(-soft,soft,max(abs(b.x)-.08,max(b.y,-b.y-high))));
  }
  return c;
}
`;
