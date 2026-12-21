// Kinds 30+: 霓虹天轨. 30 dark panel, 31 light (shape.w picks the tint),
// 32 car body. The tints are the 2D rail's own (neonRail.ts), linear.
export const neonMaterials = `
  if(kind>=30){
    float rim=1.-abs(dot(n,normalize(eye-pos)));
    if(kind==30){
      c=wallTone*(.34+.9*moonLit)+cool*(.012+.1*sq(rim)*(.4+.6*moonLit));
      c*=.62+.38*smoothstep(0.,40.,pos.y);
    } else if(kind==31){
      int tint=int(shape.w+.5);
      c=tint==0?vec3(.03,.85,1.35):tint==1?vec3(.62,.04,.88):tint==2?vec3(1.6,.045,.42)
        :tint==3?vec3(.64,.87,1.3):vec3(.025,.22,.37);
    } else {
      float band=smoothstep(.0,.6,fract(local.y/shape.y+.5));
      c=wallTone*.5+cool*(.05+.32*sq(rim))+vec3(.5,.7,1.)*.05*(.3+.7*moonLit)*band;
    }
  } else`;
