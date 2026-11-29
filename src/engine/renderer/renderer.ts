import type {City} from "../city/city"; import type {MapResult} from "../mapping/mapper";
// Pure frame computation (testable/benchable without DOM)
export function computeFrame(city:City, mapped:MapResult, intensity:number){ const lit=new Map<string,number>(); for(const p of mapped.placements) lit.set(`${p.buildingId}:${p.row}:${p.col}`,p.brightness*intensity); let ambient=0; for(const b of city.buildings) for(const win of b.windows) if(win.baseBrightness>0) ambient++; return{lit,ambientCount:ambient,totalWindows:city.buildings.reduce((s,b)=>s+b.windows.length,0)}; }
export function makeGlowSprite(size=32,color="#ffd98a"):HTMLCanvasElement|OffscreenCanvas{ const c=typeof document!=="undefined"?document.createElement("canvas"):new OffscreenCanvas(size,size); (c as any).width=size;(c as any).height=size; const ctx=(c as any).getContext("2d"); const g=ctx.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2); g.addColorStop(0,color); g.addColorStop(0.4,"rgba(255,180,80,0.45)"); g.addColorStop(1,"rgba(255,180,80,0)"); ctx.fillStyle=g; ctx.fillRect(0,0,size,size); return c as any; }
export class CanvasRenderer{
 private staticCache:HTMLCanvasElement|null=null; private glow:any=null;
 constructor(private canvas:HTMLCanvasElement){ this.glow=makeGlowSprite(); }
 resize(w:number,h:number){this.canvas.width=w;this.canvas.height=h;this.staticCache=null;}
 render(city:City,mapped:MapResult,intensity:number,timeMs=0){
  const ctx=this.canvas.getContext("2d"); if(!ctx)return; const W=this.canvas.width,H=this.canvas.height, horizon=H*0.78;
  if(!this.staticCache){ const sc=document.createElement("canvas"); sc.width=W; sc.height=H; const s=sc.getContext("2d")!; const grad=s.createLinearGradient(0,0,0,H); grad.addColorStop(0,"#050a1c"); grad.addColorStop(0.6,"#0b1a3a"); grad.addColorStop(1,"#071022"); s.fillStyle=grad; s.fillRect(0,0,W,H); s.fillStyle="#f5eeda"; s.beginPath(); s.arc(W*0.82,H*0.14,22,0,Math.PI*2); s.fill(); // distant skyline
   s.fillStyle="rgba(10,18,36,0.8)"; for(let i=0;i<20;i++){const bw=W/20; s.fillRect(i*bw,horizon-60-((i*37)%50),bw,120);} this.staticCache=sc; }
  ctx.drawImage(this.staticCache,0,0);
  const frame=computeFrame(city,mapped,intensity); const scaleX=W/Math.max(1,city.buildings.reduce((s,b)=>s+b.width+12,0));
  const drawBuildings=(mirror:boolean)=>{ const opacity=mirror?0.45:1; let bx=0; for(const b of city.buildings){ const bw=b.width*scaleX, bh=b.height*(mirror?0.55:1), by=mirror?horizon+8:horizon-bh; ctx.globalAlpha=opacity; ctx.fillStyle=b.isDisplay?"#16233f":"#101a30"; ctx.fillRect(bx,by,bw,bh); const cw=bw/b.windowCols, ch=bh/b.windowRows; for(const win of b.windows){ const key=`${b.id}:${win.row}:${win.col}`; const textB=frame.lit.get(key); const base=win.baseBrightness; const wx=bx+win.col*cw, wy=by+(mirror?b.windowRows-1-win.row:win.row)*ch; if(textB!==undefined&&textB>0.03){ ctx.globalAlpha=opacity*Math.min(1,textB); ctx.drawImage(this.glow,wx-2,wy-2,cw+4,ch+4); ctx.fillStyle="#ffe9b0"; ctx.fillRect(wx+1,wy+1,Math.max(1,cw-2),Math.max(1,ch-2)); } else if(base>0){ ctx.globalAlpha=opacity*base*0.7; ctx.fillStyle="#c9a86a"; ctx.fillRect(wx+1,wy+1,Math.max(1,cw-2),Math.max(1,ch-2)); } } bx+=bw+6; } ctx.globalAlpha=1; };
  drawBuildings(false);
  // water reflection: reverse window rows, attenuate all building/window layers, reuse same frame.lit
  ctx.save(); drawBuildings(true); ctx.restore(); ctx.fillStyle="rgba(30,60,110,0.25)"; ctx.fillRect(0,horizon,W,H-horizon);
 }
 destroy(){this.staticCache=null;}
}
export interface CityLightEngine{load(config:unknown):Promise<void>;play():void;pause():void;seek(time:number):void;resize(w:number,h:number):void;renderAt(time:number):void;destroy():void}
