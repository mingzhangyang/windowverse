
import {displayFacades, type FacadeCity, type DisplayFacade} from "../city/displayFacade"; import type {BrightnessMatrix} from "../glyph/glyph";
import {alignedRowStarts} from "./rows";
export type Fallback="none"|"paginate"|"per-char"|"scroll"|"firework";
export interface MapResult{placements:{buildingId:string;row:number;col:number;brightness:number}[];fallback:Fallback;reason:string;usedCols:number;usedRows:number}
export class FacadeMapper{
 map(city:FacadeCity, glyphs:BrightnessMatrix[], opts={letterSpacing:2}):MapResult{
  const allDisplay=displayFacades(city); if(!allDisplay.length) return{placements:[],fallback:"per-char",reason:"no display buildings",usedCols:0,usedRows:0};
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
function packWhole(display:DisplayFacade[],glyphs:BrightnessMatrix[],gw:number,gh:number,spacing:number):MapResult["placements"]|null{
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

/** Columns between two letters of a word on the same building (U7). */
export const WORD_LETTER_SPACING = 1;

/**
 * Map one Latin word (U7) onto the display facade: proportional letters
 * (trimmed matrices, one shared row height and baseline) packed greedily in
 * reading order, whole letters per building, WORD_LETTER_SPACING columns
 * between letters on one facade; the street between two buildings is the
 * word spacing. A letter is never cut by a street. Of every run of
 * neighbouring buildings that holds the word, the one whose text centre is
 * nearest the facade centre wins; each building's letters are centred on
 * it and sit at the same world height on every building (rows.ts).
 * fallback "firework" when no run of buildings can hold the word.
 */
export function mapWord(city:FacadeCity, letters:BrightnessMatrix[], spacing=WORD_LETTER_SPACING):MapResult{
  const allDisplay=displayFacades(city);
  const gh=Math.max(0,...letters.map(m=>m.length));
  const display=allDisplay.filter(b=>b.windowRows>=gh);
  const widths=letters.map(m=>m[0]?.length??0);
  const usedCols=widths.reduce((s,w)=>s+w,0)+spacing*Math.max(0,letters.length-1);
  const fail=(reason:string):MapResult=>({placements:[],fallback:"firework",reason,usedCols,usedRows:gh});
  if(!display.length||!letters.length)return fail("no display building tall enough");
  const offsets:number[]=[]; let acc=0; for(const b of display){offsets.push(acc); acc+=b.windowCols;}
  const blockWidth=(from:number,to:number)=>widths.slice(from,to).reduce((s,w)=>s+w,0)+spacing*Math.max(0,to-from-1);
  let best:{start:number;ends:number[]}|null=null; let bestDist=Infinity;
  for(let start=0;start<display.length;start++){
    // Greedy: each building takes as many whole letters as fit, in order.
    const ends:number[]=[]; let i=0; let ok=true;
    for(let k=start;k<display.length&&i<letters.length;k++){
      let j=i; while(j<letters.length&&blockWidth(i,j+1)<=display[k]!.windowCols)j++;
      if(j===i){ ok=false; break; } // a letter wider than this facade
      ends.push(j); i=j;
    }
    if(!ok)continue;
    if(i<letters.length)break; // later starts only see fewer buildings
    // Greedy found the fewest buildings; now spread the letters evenly over
    // them ("Jen nif er", not "Je nnif e r"): of every split into that many
    // runs that still fits, keep the most even letter counts, then widths.
    const k=ends.length; let bestEnds=ends; let bestCost=Infinity;
    const tryCuts=(from:number,part:number,acc:number[])=>{
      if(part===k-1){ const all=[...acc,letters.length]; let prev2=0; const counts:number[]=[]; const ws:number[]=[];
        for(let q=0;q<all.length;q++){ const w=blockWidth(prev2,all[q]!); if(w>display[start+q]!.windowCols)return; counts.push(all[q]!-prev2); ws.push(w); prev2=all[q]!; }
        const cost=(Math.max(...counts)-Math.min(...counts))*1000+(Math.max(...ws)-Math.min(...ws));
        if(cost<bestCost){bestCost=cost;bestEnds=all;} return; }
      for(let cut=from+1;cut<=letters.length-(k-1-part);cut++)tryCuts(cut,part+1,[...acc,cut]);
    };
    if(k>1&&letters.length<=12)tryCuts(0,0,[]);
    ends.splice(0,ends.length,...bestEnds);
    let from=Infinity, to=-Infinity, prev=0;
    ends.forEach((end,n)=>{ const b=display[start+n]!; const w=blockWidth(prev,end); const left=offsets[start+n]!+Math.floor((b.windowCols-w)/2); from=Math.min(from,left); to=Math.max(to,left+w); prev=end; });
    const dist=Math.abs((from+to)/2-acc/2);
    if(dist<bestDist){bestDist=dist;best={start,ends};}
  }
  if(!best)return fail(`word needs ${usedCols} columns of whole letters; the facade cannot hold it`);
  const run=display.slice(best.start,best.start+best.ends.length);
  const rowStart=alignedRowStarts(run,gh);
  const placements:MapResult["placements"]=[]; let prev=0;
  best.ends.forEach((end,n)=>{
    const b=run[n]!; const w=blockWidth(prev,end); let c0=Math.floor((b.windowCols-w)/2); const r0=rowStart.get(b.id)!;
    for(let q=prev;q<end;q++){ const m=letters[q]!;
      for(let y=0;y<m.length;y++)for(let x=0;x<m[y]!.length;x++){ const v=m[y]![x]!; if(v<=0.05)continue; const row=r0+y; if(row<0||row>=b.windowRows)continue; placements.push({buildingId:b.id,row,col:c0+x,brightness:v}); }
      c0+=widths[q]!+spacing; }
    prev=end;
  });
  return{placements,fallback:"none",reason:`ok (word over ${run.length} building${run.length>1?"s":""})`,usedCols,usedRows:gh};
}
