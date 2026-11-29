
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
export class CanvasGlyphSource{
 rasterize(g:string,size=16):BrightnessMatrix{
   const doc=(globalThis as any).document; if(!doc) return new EmbeddedGlyphSource().rasterize(g,size);
   const scale=4, cv=doc.createElement("canvas"); cv.width=size*scale; cv.height=size*scale; const ctx=cv.getContext("2d"); if(!ctx) return new EmbeddedGlyphSource().rasterize(g,size);
   ctx.fillStyle="#000"; ctx.fillRect(0,0,cv.width,cv.height); ctx.fillStyle="#fff"; ctx.font=`bold ${size*scale*0.85}px sans-serif`; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText(g,cv.width/2,cv.height/2);
   const img=ctx.getImageData(0,0,cv.width,cv.height).data; const out:BrightnessMatrix=[];
   for(let y=0;y<size;y++){const row:number[]=[]; for(let x=0;x<size;x++){let sum=0; for(let sy=0;sy<scale;sy++)for(let sx=0;sx<scale;sx++){const idx=((y*scale+sy)*cv.width+(x*scale+sx))*4; sum+=img[idx]/255;} row.push(sum/(scale*scale));} out.push(row);} return out;
 }
}
export class GlyphRasterizer{
 constructor(private source:EmbeddedGlyphSource|CanvasGlyphSource=new EmbeddedGlyphSource()){}
 rasterize(text:string,size=16):BrightnessMatrix[]{return segmentGraphemes(text).map(g=>{ if(PATTERNS[g]) return this.source.rasterize(PATTERNS[g]!,size); return this.source.rasterize(g,size);});}
 static occupancy(m:BrightnessMatrix){let s=0,n=0; for(const r of m)for(const v of r){s+=v;n++;} return n?s/n:0;}
}
