
import type {City, Building} from "../city/city"; import type {BrightnessMatrix} from "../glyph/glyph";
import {alignedRowStarts} from "./rows";
export type Fallback="none"|"paginate"|"per-char"|"scroll";
export interface MapResult{placements:{buildingId:string;row:number;col:number;brightness:number}[];fallback:Fallback;reason:string;usedCols:number;usedRows:number}
export class FacadeMapper{
 map(city:City, glyphs:BrightnessMatrix[], opts={letterSpacing:2}):MapResult{
  const allDisplay=city.buildings.filter(b=>b.isDisplay); if(!allDisplay.length) return{placements:[],fallback:"per-char",reason:"no display buildings",usedCols:0,usedRows:0};
  const gh0=glyphs[0]?.length??0; const display=allDisplay.filter(b=>b.windowRows>=gh0).length?allDisplay.filter(b=>b.windowRows>=gh0):allDisplay;
  const gh=glyphs[0]?.length??0; const gw=glyphs[0]?.[0]?.length??0; const totalCols=gw*glyphs.length+opts.letterSpacing*Math.max(0,glyphs.length-1);
  const availCols=display.reduce((s,b)=>s+b.windowCols,0); const availRows=Math.min(...display.map(b=>b.windowRows));
  if(totalCols>availCols||gh>availRows){ const fb:Fallback=glyphs.length>1?"per-char":(gh>availRows?"scroll":"paginate"); return{placements:[],fallback:fb,reason:`need ${totalCols}x${gh}, have ${availCols}x${availRows}`,usedCols:totalCols,usedRows:gh}; }
  // §5.2: a single glyph that fits on ONE display building goes there —
  // centered in the building nearest the facade center — so no building
  // gap ever cuts through its strokes.
  if(glyphs.length===1){ const m=glyphs[0]!; const fit=display.filter(b=>b.windowCols>=gw&&b.windowRows>=gh);
   if(fit.length){ const midIdx=Math.floor(display.length/2); let best=fit[0]!; let bestDist=Infinity; for(const b of fit){ const d=Math.abs(display.indexOf(b)-midIdx); if(d<bestDist){bestDist=d;best=b;} }
    const colOff=Math.floor((best.windowCols-gw)/2); const rowOff=Math.floor((best.windowRows-gh)/2); const placements:MapResult["placements"]=[];
    for(let y=0;y<m.length;y++)for(let x=0;x<m[y]!.length;x++){ const v=m[y]![x]!; if(v<=0.05)continue; placements.push({buildingId:best.id,row:rowOff+y,col:colOff+x,brightness:v}); }
    return{placements,fallback:"none",reason:`ok (single building ${best.id})`,usedCols:gw,usedRows:gh}; }
   return{placements:[],fallback:"paginate",reason:"glyph does not fit one display building",usedCols:gw,usedRows:gh}; }
  // Whole glyphs per building first: a glyph that straddles two buildings
  // is cut by the street between them.
  const whole=packWhole(display,glyphs,gw,gh,opts.letterSpacing);
  if(whole) return{placements:whole,fallback:"none",reason:"ok",usedCols:totalCols,usedRows:gh};
  // Center across display facade, preserving inter-building gaps: map logical columns sequentially skipping gap columns implicitly by advancing per building width
  const placements:MapResult["placements"]=[];
  let startBuilding=0; // compute offset centering: skip (availCols-totalCols)/2 logical cols across buildings
  let skip=Math.floor((availCols-totalCols)/2);
  const colOffsets:number[]=[]; let acc=0; for(const b of display){colOffsets.push(acc); acc+=b.windowCols;}
  function locate(logical:number){ let rem=logical; for(let i=0;i<display.length;i++){ if(rem<display[i]!.windowCols) return{building:display[i]!,col:rem}; rem-=display[i]!.windowCols;} return null;}
  // Same world height on every building, not the same row index (rows.ts).
  const rowStart=alignedRowStarts(display,gh);
  glyphs.forEach((m,gi)=>{ const base=skip+gi*(gw+opts.letterSpacing); for(let y=0;y<m.length;y++)for(let x=0;x<m[y]!.length;x++){ const v=m[y]![x]!; if(v<=0.05)continue; const loc=locate(base+x); if(!loc)continue; const row=rowStart.get(loc.building.id)!+y; if(row<0||row>=loc.building.windowRows)continue; placements.push({buildingId:loc.building.id,row,col:loc.col,brightness:v}); }});
  return{placements,fallback:"none",reason:"ok",usedCols:totalCols,usedRows:gh};
 }
}

/**
 * Lay out a multi-glyph segment so that no glyph crosses a street: each
 * display building takes as many whole glyphs as fit on its facade
 * (letter spacing between them), filling a run of neighbouring buildings
 * in order. The run whose text is closest to the facade center wins; each
 * building's glyphs are centered on it, and every glyph sits at the same
 * world height (rows.ts) across the run. Null when the buildings cannot
 * hold the segment that way; the caller then flows it across buildings.
 */
function packWhole(display:Building[],glyphs:BrightnessMatrix[],gw:number,gh:number,spacing:number):MapResult["placements"]|null{
  const n=glyphs.length; const caps=display.map(b=>b.windowRows>=gh?Math.max(0,Math.floor((b.windowCols+spacing)/(gw+spacing))):0);
  const offsets:number[]=[]; let acc=0; for(const b of display){offsets.push(acc); acc+=b.windowCols;}
  let best:{counts:number[];start:number}|null=null; let bestDist=Infinity;
  for(let start=0;start<display.length;start++){
    if(!caps[start])continue;
    const counts:number[]=[]; let left=n;
    for(let i=start;i<display.length&&left>0;i++){ const k=Math.min(caps[i]!,left); counts.push(k); left-=k; }
    if(left>0)break; // later starts only see fewer buildings
    const blockLeft=(i:number)=>offsets[i]!+Math.floor((display[i]!.windowCols-(counts[i-start]!*(gw+spacing)-spacing))/2);
    const lastIdx=start+counts.length-1; const from=blockLeft(start); const to=blockLeft(lastIdx)+counts[lastIdx-start]!*(gw+spacing)-spacing;
    const dist=Math.abs((from+to)/2-acc/2);
    if(dist<bestDist){bestDist=dist;best={counts,start};}
  }
  if(!best)return null;
  const run=display.slice(best.start,best.start+best.counts.length).filter((_,i)=>best!.counts[i]!>0);
  const rowStart=alignedRowStarts(run,gh);
  const placements:MapResult["placements"]=[]; let gi=0;
  best.counts.forEach((k,j)=>{ const b=display[best!.start+j]!; if(!k)return;
    const colOff=Math.floor((b.windowCols-(k*(gw+spacing)-spacing))/2); const r0=rowStart.get(b.id)!;
    for(let q=0;q<k;q++,gi++){ const m=glyphs[gi]!; const c0=colOff+q*(gw+spacing);
      for(let y=0;y<m.length;y++)for(let x=0;x<m[y]!.length;x++){ const v=m[y]![x]!; if(v<=0.05)continue; const row=r0+y; if(row<0||row>=b.windowRows)continue; placements.push({buildingId:b.id,row,col:c0+x,brightness:v}); } }
  });
  return placements;
}
