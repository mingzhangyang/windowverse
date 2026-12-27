// The five cities' own facade material with two changes: rooms next to the
// writing dim, so that no ambient light adds a window to a stroke, and the
// light ribs fit between the wider windows. The text below is cut into a copy
// of ../shaders.ts, whose own programs stay as they are.
import { solidFS } from "../shaders";

/** Replace the one place where `from` occurs. */
function edit(source: string, from: string, to: string): string {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`the facade shader changed: ${from}`);
  return parts.join(to);
}

const START = `void main(){
  if(kind==11)`;
const LEVEL = `float intensity=level*(.36+1.06*suite)*(.64+.66*panel);`;
const RIB = `float rib=smoothstep(.456-ribAA,.456+ribAA,bay);`;

export const strokesFS = edit(edit(edit(solidFS, START, `
// Brightness of the writing at one window of this facade.
float written(vec2 id){
  if(any(lessThan(id,vec2(0.))) || id.x>=pane.z || id.y>=shape.w) return 0.;
  int i=int(pane.w+id.y*pane.z+id.x);
  return max(0.,(round(texelFetch(lamps,ivec2(i&255,i>>8),0).a*255.)-128.)/127.);
}
${START}`), LEVEL, `${LEVEL}
      if(kind==1) {
        // Two windows deep: the strokes' neighbours and what they enclose.
        float beside=0.;
        for(int k=0;k<25;k++){
          vec2 d=vec2(k%5-2,k/5-2);
          beside=max(beside,written(id+d)*(max(abs(d.x),abs(d.y))>1.5?.62:.92));
        }
        // Wider glass, the same light: seen from afar the tower must not brighten.
        intensity*=(1.-beside)*mix(.7,1.,smoothstep(.03,.062,size.x*lens.x/max(1.,eye.z-pos.z)));
      }`), RIB, `float ribEdge=kind==1?.476:.456; // within the narrower wall between two windows
    float rib=smoothstep(ribEdge-ribAA,ribEdge+ribAA,bay);`);
