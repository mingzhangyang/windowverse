
// Seeded RNG: mulberry32 (32-bit, deterministic across JS engines for integer ops)
export function hashSeed(seed:number|string):number{let h=2166136261>>>0; const s=String(seed); for(let i=0;i<s.length;i++){h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0;}
export function mulberry32(seed:number){let a=hashSeed(seed); return()=>{a|=0;a=(a+0x6D2B79F5)|0; let t=Math.imul(a^(a>>>15),1|a); t=(t+Math.imul(t^(t>>>7),61|t))^t; return((t^(t>>>14))>>>0)/4294967296;};}
export type BuildingType="modern-glass"|"office"|"residential"|"twin"|"stepped"|"tower"|"low-rise"|"futuristic";
export interface WindowCell{row:number;col:number;baseBrightness:number;isDisplayCandidate:boolean}
export interface Building{id:string;x:number;width:number;height:number;floors:number;windowRows:number;windowCols:number;type:BuildingType;isDisplay:boolean;windows:WindowCell[]}
export interface City{seed:number;buildings:Building[]}
export class CityGenerator{
 generate(seed:number,count=18):City{ const rnd=mulberry32(seed); const types:BuildingType[]=["modern-glass","office","residential","twin","stepped","tower","low-rise","futuristic"]; const buildings:Building[]=[]; let x=0;
  for(let i=0;i<count;i++){ const type=types[Math.floor(rnd()*types.length)]!; const width=40+Math.floor(rnd()*50); const height=120+Math.floor(rnd()*260); const isDisplay=i>=Math.floor(count/3)&&i<Math.floor(count/3)+Math.max(3,Math.floor(count/3)); const effHeight=isDisplay?Math.max(height,300):height; const cols=Math.max(6,Math.floor(width/8)); const rows=Math.max(10,Math.floor(effHeight/14)); const windows:WindowCell[]=[]; for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)windows.push({row:r,col:c,baseBrightness:rnd()<0.28?0.25+rnd()*0.5:0,isDisplayCandidate:isDisplay});
   buildings.push({id:`b${i}`,x,width,height:effHeight,floors:rows,windowRows:rows,windowCols:cols,type,isDisplay,windows}); x+=width+6+Math.floor(rnd()*14); }
  return{seed,buildings}; }
}
