// Kinds 30–31: 霓虹天轨 crowns. 30 dark panel, 31 cyan roofline light.
export const neonMaterials = `
  if(kind>=30){
    float rim=1.-abs(dot(n,normalize(eye-pos)));
    if(kind==30){
      c=wallTone*(.34+.9*moonLit)+cool*(.012+.1*sq(rim)*(.4+.6*moonLit));
      c*=.62+.38*smoothstep(0.,40.,pos.y);
    } else {
      c=vec3(.03,.85,1.35);
    }
  } else`;
