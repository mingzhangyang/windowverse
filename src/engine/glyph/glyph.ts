
import {createCanvas} from "../renderer/canvasFactory";
export type BrightnessMatrix=number[][]; // rows x cols, 0..1 grayscale
export function segmentGraphemes(text:string):string[]{ const seg=new Intl.Segmenter(undefined,{granularity:"grapheme"}); return [...seg.segment(text)].map(s=>s.segment); }
// 16x16 hand-defined bitmaps using # / . ; designed legible silhouettes for verification, not production font data
const B:Record<string,string[]>={};
function def(k:string,rows:string[]){B[k]=rows}
def("我",["................",".....##.........","....####..##....",".....##...##....","..############..",".....##....##...","....##.....##...","...##..##...##..","..##...##....##.",".#############..","......##........",".....##..##.....","....##....##....","...##......##...","..##........##..","................"]);
def("想",["................","...##......##...","..############..","...##..##..##...","..############..","......##........","..############..","..#..........#..","..#..######..#..","..#..#....#..#..","..#..#....#..#..","..#..######..#..","..############..",".......##.......","....########....","................"]);
def("你",["................","....##..........","...##....#####..","..##....#.....#.","..#############.","..##....#.....#.",".##.....#####...",".##......#......","##.......#......",".##....#####....","..##.............","..##....#####...","..##.............","...##..#####....","................","................"]);
def("了",["................","....########....","...........#....","..........#.....",".........##.....","................","...##########...","...........#....","...........#....","...........#....","...........#....","....#......#....",".....#.....#....","......#####.....","................","................"]);
def("A",["................",".......##.......","......####......",".....##..##.....","....##....##....","...##......##...","...##########...","..##........##..","..##........##..",".##..........##.",".##..........##.","................","................","................","................","................"]);
def("♡",["................","..###......###..",".#####....#####.","###############.","###############.",".#############..","..###########...","...#########....","....#######.....",".....#####......","......###.......",".......#........","................","................","................","................"]);
def("♥",B["♡"]!); def("★",["................",".......#........","......###.......","......###.......",".#############..","..###########...","...#########....","....#######.....","....##...##.....","...##.....##....","..##.......##...",".##.........##..","................","................","................","................"]);
def("☺",["................","....########....","..##........##..",".#............#.","#...##....##...#","#..............#","#..............#","#...#......#...#",".#...######...#.","..##........##..","....########....","................","................","................","................","................"]);
export const PATTERNS:Record<string,string>={"♡":"♡","♥":"♥","★":"★","☺":"☺",":)":"☺"};
export class EmbeddedGlyphSource{
 has(g:string){return g in B}
 rasterize(g:string,size=16):BrightnessMatrix{
   const src=B[g]??B["A"]!; const out:BrightnessMatrix=[];
   for(let y=0;y<size;y++){const row:number[]=[]; const sy=Math.min(15,Math.floor(y*16/size)); for(let x=0;x<size;x++){const sx=Math.min(15,Math.floor(x*16/size)); row.push(src[sy]![sx]==="#"?1:0);} out.push(row);} return out;
 }
}
export const DEFAULT_FONT_ID="wv-sans-v1";
export const FONT_STACKS:Record<string,string>={ "wv-sans-v1":`"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif` };
export function fontStackFor(fontId:string){return FONT_STACKS[fontId]??FONT_STACKS[DEFAULT_FONT_ID]!;}
// Anti-alias sampling + soft threshold (spec §5.1): supersample the glyph,
// average each cell, then apply a gentle contrast curve so faint AA fringe
// drops out while genuine gray stroke coverage survives as grayscale.
export function applyThresholdCurve(v:number){ const t=Math.min(1,Math.max(0,(v-0.1)/0.8)); return Math.round(t*1000)/1000; }
export class CanvasGlyphSource{
 constructor(private opts:{fontId?:string;supersample?:number}={}){}
 rasterize(g:string,size=16):BrightnessMatrix{
   let cv:any; try{ cv=createCanvas(size*(this.opts.supersample??4),size*(this.opts.supersample??4)); }catch{ return new EmbeddedGlyphSource().rasterize(g,size); }
   const scale=this.opts.supersample??4; const ctx=cv.getContext("2d"); if(!ctx) return new EmbeddedGlyphSource().rasterize(g,size);
   const fontId=this.opts.fontId??DEFAULT_FONT_ID;
   ctx.fillStyle="#000"; ctx.fillRect(0,0,cv.width,cv.height); ctx.fillStyle="#fff"; ctx.font=`700 ${Math.floor(size*scale*0.82)}px ${fontStackFor(fontId)}`; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText(g,cv.width/2,cv.height/2+size*scale*0.02);
   let img:Uint8ClampedArray; try{ img=ctx.getImageData(0,0,cv.width,cv.height).data; }catch{ return new EmbeddedGlyphSource().rasterize(g,size); }
   const out:BrightnessMatrix=[];
   for(let y=0;y<size;y++){const row:number[]=[]; for(let x=0;x<size;x++){let sum=0; for(let sy=0;sy<scale;sy++)for(let sx=0;sx<scale;sx++){const idx=((y*scale+sy)*cv.width+(x*scale+sx))*4; sum+=img[idx]!/255;} row.push(applyThresholdCurve(sum/(scale*scale)));} out.push(row);} return out;
 }
}
export type FontStatus={status:"loaded";fontId:string}|{status:"fallback"|"unavailable";fontId:string;reason:string};
/** Detect whether the configured font is actually available (spec §5.1).
 *  Never throws; the caller records the result and falls back to the
 *  deterministic embedded source when the font is missing. */
export async function detectFont(fontId:string=DEFAULT_FONT_ID,timeoutMs=1500):Promise<FontStatus>{
 const fonts=(globalThis as any).document?.fonts; if(!fonts?.load) return{status:"unavailable",fontId,reason:"document.fonts not available in this environment"};
 const spec=`700 32px ${fontStackFor(fontId)}`;
 try{
   const loaded=await Promise.race([ fonts.load(spec,"我"), new Promise<never>((_,rej)=>setTimeout(()=>rej(new Error("font load timeout")),timeoutMs)) ]);
   if(Array.isArray(loaded)&&loaded.length>0&&fonts.check(spec)) return{status:"loaded",fontId};
   return{status:"fallback",fontId,reason:"font not present; using embedded glyph source"};
 }catch(e){ return{status:"fallback",fontId,reason:(e as Error).message}; }
}
export class GlyphRasterizer{
 constructor(private source:EmbeddedGlyphSource|CanvasGlyphSource=new EmbeddedGlyphSource()){}
 rasterize(text:string,size=16):BrightnessMatrix[]{return segmentGraphemes(text).map(g=>{ if(PATTERNS[g]) return this.source.rasterize(PATTERNS[g]!,size); return this.source.rasterize(g,size);});}
 rasterizeOne(g:string,size=16):BrightnessMatrix{ const key=PATTERNS[g]??g; return this.source.rasterize(key,size); }
 static occupancy(m:BrightnessMatrix){let s=0,n=0; for(const r of m)for(const v of r){s+=v;n++;} return n?s/n:0;}
}
// --- Glyph snapshots (spec §5.1 / §14) -------------------------------------
// A snapshot is the rasterized brightness matrix of ONE grapheme, serialized
// once and reused for every frame — playback never re-rasterizes.
export interface GlyphSnapshot{char:string;size:number;fontId:string;glyphVersion:string;width:number;height:number;data:number[]}
export function snapshotKey(char:string,size:number,fontId:string,glyphVersion:string){return `${glyphVersion}|${fontId}|${size}|${char}`;}
export function createGlyphSnapshot(source:{rasterize(g:string,size:number):BrightnessMatrix},char:string,size:number,fontId:string,glyphVersion:string):GlyphSnapshot{
 const m=source.rasterize(PATTERNS[char]??char,size); const data:number[]=[]; for(const row of m)for(const v of row)data.push(Math.round(Math.min(1,Math.max(0,v))*1000)/1000);
 return{char,size,fontId,glyphVersion,width:m[0]?.length??0,height:m.length,data};
}
export function snapshotToMatrix(s:GlyphSnapshot):BrightnessMatrix{ const out:BrightnessMatrix=[]; for(let y=0;y<s.height;y++)out.push(s.data.slice(y*s.width,(y+1)*s.width)); return out; }
export function serializeSnapshot(s:GlyphSnapshot):string{return JSON.stringify(s);}
export function parseSnapshot(json:string):GlyphSnapshot{ const s=JSON.parse(json) as GlyphSnapshot; if(!s||typeof s.char!=="string"||!Array.isArray(s.data)||s.data.length!==s.width*s.height) throw new Error("invalid glyph snapshot"); return s; }
export class GlyphSnapshotCache{
 private map=new Map<string,GlyphSnapshot>(); hits=0; misses=0;
 get(char:string,size:number,fontId:string,glyphVersion:string){ const k=snapshotKey(char,size,fontId,glyphVersion); const v=this.map.get(k); if(v){this.hits++; return v;} this.misses++; return undefined; }
 put(s:GlyphSnapshot){ this.map.set(snapshotKey(s.char,s.size,s.fontId,s.glyphVersion),s); return s; }
 getOrCreate(source:{rasterize(g:string,size:number):BrightnessMatrix},char:string,size:number,fontId:string,glyphVersion:string){ return this.get(char,size,fontId,glyphVersion)??this.put(createGlyphSnapshot(source,char,size,fontId,glyphVersion)); }
 get size(){return this.map.size;}
 clear(){this.map.clear();}
}
