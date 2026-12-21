// Kinds 40+: 静夜留白. 40 monolith, 41 plinth: matte, windowless masses.
// A single darker-to-lighter plane on the monolith's right fifth and a
// thin catch-light along the top edge, as in the 2D painter.
export const noirMaterials = `
  if(kind>=40 && kind<50){
    float lit=.55+.9*moonLit;
    c=vec3(.0105,.0105,.0115)*lit*(.8+.2*smoothstep(0.,60.,pos.y));
    if(kind==40 && n.z>.5) c*=1.+.5*step(.81,local.x/shape.x+.5);
    float lip=smoothstep(shape.y*.5-1.6,shape.y*.5,local.y);
    c+=vec3(.03)*lip*step(.0,n.y+n.z)*(kind==41?1.:.6);
  } else`;
