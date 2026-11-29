
import type {City} from "../city/city"; import type {BrightnessMatrix} from "../glyph/glyph";
export type Fallback="none"|"paginate"|"per-char"|"scroll";
export interface MapResult{placements:{buildingId:string;row:number;col:number;brightness:number}[];fallback:Fallback;reason:string;usedCols:number;usedRows:number}
export class FacadeMapper{
 map(city:City, glyphs:BrightnessMatrix[], opts={letterSpacing:2}):MapResult{
  const allDisplay=city.buildings.filter(b=>b.isDisplay); if(!allDisplay.length) return{placements:[],fallback:"per-char",reason:"no display buildings",usedCols:0,usedRows:0};
  const gh0=glyphs[0]?.length??0; const display=allDisplay.filter(b=>b.windowRows>=gh0).length?allDisplay.filter(b=>b.windowRows>=gh0):allDisplay;
  const gh=glyphs[0]?.length??0; const gw=glyphs[0]?.[0]?.length??0; const totalCols=gw*glyphs.length+opts.letterSpacing*Math.max(0,glyphs.length-1);
  const availCols=display.reduce((s,b)=>s+b.windowCols,0); const availRows=Math.min(...display.map(b=>b.windowRows));
  if(totalCols>availCols||gh>availRows){ const fb:Fallback=glyphs.length>1?"per-char":(gh>availRows?"scroll":"paginate"); return{placements:[],fallback:fb,reason:`need ${totalCols}x${gh}, have ${availCols}x${availRows}`,usedCols:totalCols,usedRows:gh}; }
  // Center across display facade, preserving inter-building gaps: map logical columns sequentially skipping gap columns implicitly by advancing per building width
  const placements:MapResult["placements"]=[];
  let startBuilding=0; // compute offset centering: skip (availCols-totalCols)/2 logical cols across buildings
  let skip=Math.floor((availCols-totalCols)/2);
  const colOffsets:number[]=[]; let acc=0; for(const b of display){colOffsets.push(acc); acc+=b.windowCols;}
  function locate(logical:number){ let rem=logical; for(let i=0;i<display.length;i++){ if(rem<display[i]!.windowCols) return{building:display[i]!,col:rem}; rem-=display[i]!.windowCols;} return null;}
  const rowOffset=Math.floor((availRows-gh)/2);
  glyphs.forEach((m,gi)=>{ const base=skip+gi*(gw+opts.letterSpacing); for(let y=0;y<m.length;y++)for(let x=0;x<m[y]!.length;x++){ const v=m[y]![x]!; if(v<=0.05)continue; const loc=locate(base+x); if(!loc)continue; placements.push({buildingId:loc.building.id,row:rowOffset+y,col:loc.col,brightness:v}); }});
  return{placements,fallback:"none",reason:"ok",usedCols:totalCols,usedRows:gh};
 }
}
