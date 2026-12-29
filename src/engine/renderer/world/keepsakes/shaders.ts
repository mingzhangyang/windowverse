// What there is to find in the few rooms ./pick chose: seen from the opening
// shot, gone before the writing begins. Every city lights and frames it its
// own way.
import { FINDS, KEEPSAKES, QUIET } from "./pick";
import { CUTS, SHEET } from "./sheet";
import { WORDS } from "./words";

const cut = (name: keyof typeof CUTS) => `vec4(${CUTS[name].map((v) => v.toFixed(1)).join(",")})`;
const at = (name: (typeof KEEPSAKES)[number]) => KEEPSAKES.indexOf(name);
const is = (name: (typeof KEEPSAKES)[number]) => `abs(what-${at(name)}.)<.5`;
const quiet = QUIET.map(at), [first, last] = [Math.min(...quiet), Math.max(...quiet)];

/** Needs `fade`. */
export const keepsakes = `
uniform sampler2D sheet;
uniform vec2 finds[${FINDS}]; // address of a window, what is in it
uniform vec2 plaque; // half the size of the writer's words, in window widths
uniform float play; // seconds of the show
// Who or what else is in a room that stays as it was, and on which hand.
float guest=-1., hand=1.;
// What fills the room behind a window, -1 for a home like any other.
float found(int address){
  for(int k=0;k<${FINDS};k++) if(abs(finds[k].x-float(address))<.5){
    float what=finds[k].y;
    if(what<${first - 1}.5||what>${last}.5) return what;
    guest=what; hand=(address&1)==1?1.:-1.;
  }
  return -1.;
}
// How far curtains may be drawn at x across the pane: not over the picture.
float aside(float x){return ${is("yi").replace("what","guest")}?smoothstep(.27,.33,abs(x)):1.;}
// Signed distance to an inscription, positive inside. p from its middle, y
// down; high: the height it is drawn at.
float written(vec2 p,vec4 cut,float high){
  float texel=high/cut.w;
  vec2 at=clamp(p/texel+.5*cut.zw,vec2(.5),cut.zw-.5)+cut.xy;
  return (textureLod(sheet,at/vec2(${SHEET.width}.,${SHEET.height + WORDS.height}.),0.).a-.5)*${(2 * SHEET.spread).toFixed(1)}*texel;
}
// The writer's own words: their colour, and the distance in alpha.
vec4 penned(vec2 p){
  const float texel=${(WORDS.span / WORDS.width).toFixed(6)};
  const vec2 size=vec2(${WORDS.width}.,${WORDS.height}.);
  vec4 t=textureLod(sheet,(clamp(p/texel+.5*size,vec2(.5),size-.5)+vec2(0.,${SHEET.height}.))/vec2(size.x,${SHEET.height + WORDS.height}.),0.);
  return vec4(t.rgb*t.rgb,(t.a-.5)*${(2 * SHEET.spread).toFixed(1)}*texel);
}
float plate(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float stick(vec2 p,vec2 a,vec2 b,float r){vec2 d=b-a,q=p-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
float heart(vec2 p){
  p=vec2(abs(p.x),.62-p.y);
  if(p.x+p.y>1.) return length(p-vec2(.25,.75))-.35355;
  vec2 d=p-.5*max(p.x+p.y,0.);
  return sqrt(min(dot(p-vec2(0.,1.),p-vec2(0.,1.)),dot(d,d)))*sign(p.x-p.y);
}
// A child's crown, 1 wide, standing on y=0.
float crown(vec2 p){
  float tri=abs(fract(p.x*2.+.5)-.5)*2.;
  float sd=max(max(abs(p.x)-.42+.13*p.y,p.y),(-p.y-.58+.36*tri)*.57);
  for(int k=-1;k<2;k++) sd=min(sd,length(p-vec2(.5*float(k),-.66))-.075);
  return sd;
}
// The room it hangs in. u: from the middle of the back wall in window widths,
// y down; tall: half the window's height; tone: the lamp; soft: a pixel.
vec3 keepsake(vec2 u,float tall,float what,vec3 tone,float soft){
  // A lamp over the picture, a low cupboard under it.
  vec2 d=(u-vec2(0.,-.55*tall))*vec2(.95,1.);
  float lamp=1./(1.+dot(d,d)*5.), board=tall-.15;
  vec3 dark=tone*tone*.05, c=mix(tone*tone*.3,tone*1.05,lamp);
  vec2 p=u-vec2(0.,-.06);
  float fit=min(1.,(tall-.02)/.5); // a low window takes smaller writing
  vec4 own=what>${last}.5?penned(p/fit)*vec4(1.,1.,1.,fit):vec4(0.);
  vec2 half2=plaque*fit;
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
  }else if(${is("paint")}){
    c=mix(c,own.rgb*(.3+.7*lamp),fade(-soft,soft,-own.a));
  }else if(${is("lightbox")}){
    // Opal glass in a thin metal edge, lit from inside.
    float sd=plate(p,half2+.045,.02);
    c=c*.55+vec3(1.,.72,.42)*.4*exp(-max(sd,0.)*8.);
    c=mix(c,dark,fade(-soft,soft,sd-.014));
    c=mix(c,vec3(1.6,1.34,1.)*(1.-.16*dot(p,p)*4.),fade(-soft,soft,sd));
    c=mix(c,own.rgb*1.1,fade(-soft,soft,-own.a));
  }else if(${is("slate")}){
    // Chalk on a blackboard, with its tray.
    vec2 b=half2+vec2(.05,.045);
    float sd=plate(p,b,.004), dust=sin(p.x*37.+3.*sin(p.y*23.))*sin(p.y*51.-2.*p.x);
    c*=1.-.45*fade(0.,.05,plate(p-vec2(.012,.02),b,.01));
    c=mix(c,vec3(.5,.24,.09)*(.3+.8*lamp),fade(-soft,soft,min(sd-.022,plate(p-vec2(0.,b.y+.03),vec2(b.x*.6,.012),.004))));
    c=mix(c,(vec3(.03,.05,.045)+.016*dust)*(.5+lamp),fade(-soft,soft,sd));
    c=mix(c,own.rgb*(.55+.75*lamp)*(.86+.14*dust),fade(-soft-.002,soft,-own.a));
  }else if(${is("katie")}||${is("neon")}){
    // A neon tube, bent by hand.
    bool hers=${is("katie")};
    float sd=hers?-written(p,${cut("katie")},.47):-own.a;
    vec3 gas=hers?vec3(1.,.1,.42):own.rgb;
    c=c*.12+gas*(hers?.42*exp(-max(sd,0.)*30.)+.05*exp(-dot(p*vec2(1.,1.9),p*vec2(1.,1.9))*7.):.3*exp(-max(sd,0.)*48.)+.02);
    c=mix(c,gas*1.9+vec3(.7,.75,.7)*(hers?fade(-.026,-.006,sd):.6),fade(-soft,soft,sd));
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
  }else if(${is("princess")}){
    // A rose pennant on a rod: a gold crown and the first words of a letter.
    vec2 q=p/fit; float s=soft/fit;
    float cloth=max(abs(q.x)-.34,max(-q.y-.36,(q.y-.41+.3*abs(q.x))*.96)), fold=.93+.07*sin(q.x*31.+1.5*sin(q.y*4.));
    c*=1.-.45*fade(0.,.05,cloth+.012*step(0.,q.y));
    c=mix(c,vec3(1.,.2,.26)*(.34+.7*lamp)*fold,fade(-s,s,cloth));
    vec3 gold=vec3(1.7,1.05,.32)*(.45+.65*lamp);
    c=mix(c,gold,fade(.003,.003+s,abs(cloth+.022))*.8);
    c=mix(c,gold,fade(-s,s,stick(q,vec2(-.37,-.365),vec2(.37,-.365),.012)));
    c=mix(c,gold*1.1,fade(-s,s,crown((q-vec2(0.,-.175))/.2)*.2));
    c=mix(c,vec3(1.6,1.38,1.08)*(.5+.6*lamp),fade(-s,s,-.002-written(q-vec2(0.,.075),${cut("princess")},.42)));
  }else{
    // Brush and ink on paper, framed.
    bool name=${is("shan")};
    if(name) half2=vec2(.43,.235); else half2+=.05;
    float sd=plate(p,half2,.003), grain=.95+.05*sin(p.y*310.)*sin(p.x*270.);
    c*=1.-.5*fade(0.,.05,plate(p-vec2(.014,.022),half2,.01));
    c=mix(c,vec3(.13,.045,.02)*(.5+lamp),fade(-soft,soft,sd-.026));
    c=mix(c,vec3(1.45,1.22,.88)*(.42+.62*lamp)*grain,fade(-soft,soft,sd));
    c=mix(c,name?vec3(.016,.012,.012):own.rgb,fade(-soft,soft,name?-written(p,${cut("shan")},.41):-own.a));
    vec2 seal=p-half2+vec2(name?.055:.032,name?.07:.034);
    c=mix(c,vec3(.95,.06,.03)*(.45+.6*lamp),fade(-soft,soft,plate(seal,vec2(name?.026:.015),.004))*(.75+.25*step(.3,fract(seal.x*42.))));
  }
  // The cupboard's edge catches the lamp; books and a cup lean on it.
  float under=u.y-board;
  c=mix(c,dark+tone*.5*exp(-70.*max(under,0.))*lamp,smoothstep(-soft,soft,under));
  if(!(${is("birthday")})){
    vec2 b=u-vec2(-.33,board);
    float k=floor(b.x*38.), high=.075+.045*fract(sin(k*91.7+what)*437.);
    c=mix(c,mix(tone*tone*.16,tone*.6,fract(sin(k*37.1+what)*917.))*step(.14,fract(b.x*38.)),fade(-soft,soft,max(abs(b.x)-.08,max(b.y,-b.y-high))));
  }
  return c;
}
float egg(vec2 p,vec2 r){return (length(p/r)-1.)*min(r.x,r.y);}
// A home like any other, and what is to be found there on a second look. e:
// the pane, -.5 to .5, y down; ray: how the room slides behind it; sill: how
// far down there is something to sit on.
vec3 settle(vec3 room,vec2 e,vec2 ray,float tall,float sill,vec3 tone,float soft){
  if(guest<0.) return room;
  float what=guest;
  vec3 c=room;
  vec2 v=vec2(e.x,e.y*2.*tall);
  if(${is("yi")}){
    // A small picture on the back wall, in the room's own light.
    vec2 p=v+ray*.04-vec2(.12*hand,-.2*tall);
    float sd=plate(p,vec2(.083,.094),.003);
    vec3 light=.35*tone+.65*min(room,tone);
    c=mix(c,room*.35,fade(-soft,soft,sd-.011));
    c=mix(c,light*vec3(.85,.76,.6),fade(-soft,soft,sd));
    c=mix(c,light*.08,fade(-soft,soft,-written(p,${cut("yi")},.152)));
  }else if(${is("fan")}){
    // A mug somebody left on the sill.
    vec2 p=v-vec2(.2*hand,sill-.075);
    float cup=plate(p,vec2(.07+.004*p.y/.07,.075),.014), ear=abs(length((p-vec2(.082*hand,-.004))*vec2(1.,.85))-.032)-.009;
    vec3 light=(.42*tone+.3*min(room,tone))*(.78+.44*smoothstep(-.07,.07,p.x*hand));
    c=mix(c,light*vec3(.74,.78,.76),fade(-soft,soft,min(cup,ear)));
    c=mix(c,light*.05,fade(-soft,soft,-written(p-vec2(0.,.005),${cut("fan")},.128)));
  }else if(${is("cat")}){
    // A cat on the sill looks up as the camera goes by.
    vec2 p=(v-vec2(.23*hand,sill))/1.15; p.x*=hand;
    float yaw=mix(1.25,-.18,smoothstep(4.35,4.95,play)), tail=sin(play*2.1)*.6+sin(play*3.7)*.4;
    float body=min(egg(p+vec2(0.,.072),vec2(.08,.074)),plate(p+vec2(-.004,.14),vec2(.046,.085),.045));
    body=min(body,min(stick(p,vec2(-.06,-.015),vec2(-.135,-.014),.0135),stick(p,vec2(-.135,-.014),vec2(-.175-.008*tail,-.036-.022*tail),.0125)));
    vec2 h=p-vec2(.01,-.243);
    float turn=sin(yaw), face=cos(yaw), head=egg(h,vec2(.06,.052));
    for(int k=0;k<2;k++){
      // Ears: wide at the skull, nearer each other in profile.
      float way=k==0?-1.:1., x=h.x-.036*way*(.3+.7*face)+.012*turn;
      head=min(head,max(abs(x-.006*way*face)*.93+(-h.y-.092)*.36,h.y+.025));
    }
    head=min(head,egg(h-vec2(.042*turn,.015),vec2(.03,.023)));
    float fur=min(body,head);
    // Black against the room; its lamp only finds the back and the ears.
    vec3 coat=tone*tone*.04+tone*.3*fade(0.,.011,-fur)*smoothstep(.03,-.09,p.x+.35*(p.y+.12))*step(head,body+.03);
    coat=mix(coat,tone*tone*.04+tone*.16*fade(0.,.009,-head),fade(-soft,soft,head));
    c=mix(c,coat,fade(-soft,soft,fur));
    float lid=1.-.94*max(smoothstep(.09,.02,abs(play-5.3)),smoothstep(.09,.02,abs(mod(play,3.9)-1.9))*step(6.,play));
    for(int k=0;k<2;k++){
      float at=yaw+(k==0?-.42:.42);
      vec2 eye=(h-vec2(.054*sin(at),-.004))/vec2(max(.15,cos(at)),1.);
      float open=egg(eye,vec2(.0115,.0105*lid+.0012)), slit=length(eye*vec2(2.6,.8))-.007;
      c=mix(c,vec3(1.1,1.25,.35)*(.35+.65*tone.g),fade(-soft,soft,open)*smoothstep(.1,.4,cos(at)));
      c*=1.-.9*fade(-soft,soft,slit)*fade(-soft,soft,open)*smoothstep(.1,.4,cos(at));
    }
  }else{
    // Somebody at the window, waving.
    vec2 p=(v-vec2(.17*hand,tall))/1.36; p.x*=-hand;
    float up=smoothstep(4.1,4.6,play)*(1.-smoothstep(7.2,7.8,play)), swing=.42*sin(play*9.5)*up;
    float bend=mix(-2.5,.12,up)+swing;
    vec2 joint=mix(vec2(.165,-.1),vec2(.172,-.17),up), wrist=joint+vec2(sin(bend),-cos(bend))*.15, palm=wrist+vec2(sin(bend+.5*swing),-cos(bend+.5*swing))*.03;
    float trunk=min(max(egg(p+vec2(0.,.03),vec2(.115,.235)),-p.y-.24),stick(p,vec2(-.06,-.2),vec2(.06,-.2),.042));
    float sleeve=min(stick(p,vec2(.068,-.198),joint,.034),stick(p,joint,wrist,.026));
    vec2 h=p+vec2(0.,.335);
    float skull=egg(h,vec2(.048,.058)), neck=stick(h,vec2(0.,.05),vec2(0.,.11),.022);
    float palms=min(egg(p-palm,vec2(.022,.028)),stick(p,wrist,palm,.014));
    float hair=min(egg(h+vec2(.004,.014),vec2(.058,.062)),plate(h-vec2(-.012,.03),vec2(.05,.058),.03));
    float front=egg(h-vec2(.008,.018),vec2(.041,.052)), all=min(min(min(trunk,sleeve),hair),min(neck,palms));
    // Lit by the room behind, so mostly shade and an edge of light.
    vec3 skin=tone*vec3(.5,.36,.28), knit=tone*vec3(.3,.1,.085)+tone*tone*.02;
    c=mix(c,tone*tone*.05,fade(-soft,soft,hair));
    c=mix(c,skin*.7,fade(-soft,soft,neck));
    c=mix(c,skin*(.85+.3*smoothstep(-.04,.04,h.x)),fade(-soft,soft,front));
    c=mix(c,knit*(.9+.2*smoothstep(.1,-.1,p.x)),fade(-soft,soft,trunk));
    c=mix(c,knit*1.25,fade(-soft,soft,sleeve));
    c=mix(c,skin*1.15,fade(-soft,soft,palms));
    c+=tone*.3*fade(0.,.011,-all)*fade(-soft,soft,all);
  }
  return c;
}
`;
