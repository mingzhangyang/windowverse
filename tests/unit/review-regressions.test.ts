import {afterEach,describe,expect,it,vi} from "vitest";
import {createDefaultShowConfig,createTextShowConfig,validateShowConfig} from "../../src/engine/config/showConfig";
import {decodeShowConfig,encodeShowConfig} from "../../src/sharing/codec/codec";
import {Player} from "../../src/app/player";
import {CityLightEngineImpl} from "../../src/engine/engine";
import {CanvasRenderer} from "../../src/engine/renderer/renderer";
import {CityGenerator} from "../../src/engine/city/city";
import {getTheme} from "../../src/engine/themes/themes";
import type {MapResult} from "../../src/engine/mapping/mapper";
import { classicShowConfig } from "./classicShow";
const rawLink=(value:unknown)=>"raw."+btoa(Array.from(new TextEncoder().encode(JSON.stringify(value)),b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("share trust boundary",()=>{
 it("rejects malformed nested fields without throwing from validation",async()=>{
  const changes:Record<string,unknown>[]=[{playback:undefined},{playback:null},{city:{layout:"skyline"}},{typography:{letterSpacing:2,lineSpacing:2}},{scenes:[null]},{scenes:[{text:""}]},{scenes:[{text:"A",durationMs:0}]},{theme:"unknown"},{lighting:null},{weather:null},{camera:null},{aspectRatio:7},{rendererVersion:null}];
  // The classic per-char show: five scenes, so 3 × 60 s phases exceed the
  // 10-minute timeline (scroll timing does not depend on the phases).
  const c=classicShowConfig();
  changes.push({city:{...c.city,buildingCount:1.5}},{typography:{...c.typography,matrixSize:12}},{playback:{...c.playback,enterMs:0}},{playback:{...c.playback,mode:"unknown"}},{playback:{...c.playback,loop:1}},{playback:{...c.playback,enterMs:60000,holdMs:60000,exitMs:60000}});
  for(const patch of changes){const invalid={...c,...patch};expect(validateShowConfig(invalid).ok).toBe(false);await expect(decodeShowConfig(rawLink(invalid))).rejects.toThrow();}
  expect(validateShowConfig({...c,playback:{...c.playback,enterMs:Infinity}}).ok).toBe(false);
 });
 it("rejects oversized gzip output and oversized raw payloads",async()=>{
  const huge=new TextEncoder().encode("x".repeat(200000));
  const gzip=new Uint8Array(await new Response(new Blob([huge as any]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const enc="gz."+btoa(Array.from(gzip,b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  expect(enc.length).toBeLessThan(30000);
  const materialize=vi.spyOn(Response.prototype,"arrayBuffer");
  await expect(decodeShowConfig(enc)).rejects.toThrow("decoded too large");expect(materialize).not.toHaveBeenCalled();
  await expect(decodeShowConfig(rawLink("x".repeat(20001)))).rejects.toThrow("decoded too large");
  await expect(encodeShowConfig({...createDefaultShowConfig(),extra:"x".repeat(20001)} as any)).rejects.toThrow("decoded too large");
 });
 it("shares graphemes intact and refuses more than 32 scenes",async()=>{
  const c=createDefaultShowConfig(); const text="我🇨🇳👨‍👩‍👧";
  const share=createTextShowConfig(c,text); expect(share.scenes.map(s=>s.text)).toEqual(["我","🇨🇳","👨‍👩‍👧"]);
  expect(await decodeShowConfig(await encodeShowConfig(share))).toEqual(share);
  expect(createTextShowConfig(c,"A".repeat(32)).scenes).toHaveLength(32);
  expect(()=>createTextShowConfig(c,"A".repeat(33))).toThrow("32 scenes");
  await expect(encodeShowConfig({...c,scenes:Array.from({length:33},()=>({text:"A"}))})).rejects.toThrow("32 scenes");
 });
});
function fakeGradient(){
 const stops:{offset:number;color:string}[]=[];
 return {stops,addColorStop(offset:number,color:string){stops.push({offset,color});}};
}
function fakeCanvas(){
 const fills:{style:string|ReturnType<typeof fakeGradient>;x:number;y:number;w:number;h:number;alpha:number}[]=[]; const glows:{y:number;alpha:number}[]=[]; const stack:number[]=[];
 const ctx={globalAlpha:1,fillStyle:"" as string|ReturnType<typeof fakeGradient>,createRadialGradient:fakeGradient,createLinearGradient:fakeGradient,beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},closePath(){},translate(){},scale(){},fillText(){},getImageData(_x:number,_y:number,w:number,h:number){return {data:new Uint8ClampedArray(w*h*4)};},fillRect(x:number,y:number,w:number,h:number){if(fills.length>60000)throw new Error("unbounded drawing");fills.push({style:this.fillStyle,x,y,w,h,alpha:this.globalAlpha});},// A glow is a sprite scaled into place (5 arguments); a layer is copied whole or by rows.
 drawImage(_image:unknown,_x:number,y:number,...size:number[]){if(size.length===2)glows.push({y,alpha:this.globalAlpha});},save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()!;}};
 return {canvas:{width:400,height:400,clientWidth:400,getContext:()=>ctx} as unknown as HTMLCanvasElement,fills,glows};
}
it("keeps one animation callback and the clock in sync across reload, pause, replay and resize",async()=>{
 const pending=new Map<number,FrameRequestCallback>(); let id=0; let now=0;
 vi.spyOn(performance,"now").mockImplementation(()=>now);
 vi.stubGlobal("window",{devicePixelRatio:1,addEventListener(){},removeEventListener(){}});
 vi.stubGlobal("document",{hidden:false,createElement:()=>fakeCanvas().canvas,addEventListener(){},removeEventListener(){}});
 vi.stubGlobal("requestAnimationFrame",(cb:FrameRequestCallback)=>{pending.set(id,cb);return id++;});
 vi.stubGlobal("cancelAnimationFrame",(key:number)=>pending.delete(key));
 const {canvas}=fakeCanvas(); const player=new Player(canvas); const cfg=createDefaultShowConfig();
 await player.load(cfg); player.play();player.play();player.replay();expect(pending.size).toBe(1);
 now=1000; expect(player.engine.elapsedMs).toBe(1000);
 await player.load({...cfg,seed:7,city:{...cfg.city,layout:"twin-towers"}});
 expect(player.engine.isPlaying).toBe(true); expect(pending.size).toBe(1);
 now=2400; expect(player.engine.elapsedMs).toBe(1400);
 player.pause();player.pause();expect(pending.size).toBe(0);
 const frozen=player.engine.elapsedMs; const frames=player.engine.stats.framesRendered;
 Object.defineProperty(canvas,"clientWidth",{value:500}); player.fit();
 expect(player.engine.elapsedMs).toBe(frozen);expect(player.engine.stats.framesRendered).toBe(frames+1);
 expect(player.engine.lastFrame).toEqual(player.engine.frameAt(frozen).frame);
 player.play();player.pause();player.play();expect(pending.size).toBe(1);
 const [key,cb]=[...pending][0]!;pending.delete(key);now+=100;cb(now);expect(pending.size).toBe(1);
 player.destroy();expect(pending.size).toBe(0);
});
it("only the latest asynchronous engine load commits",async()=>{
 const releases:(()=>void)[]=[];
 vi.stubGlobal("document",{createElement:()=>fakeCanvas().canvas,fonts:{load:()=>new Promise<unknown[]>(resolve=>releases.push(()=>resolve([])))}});
 const engine=new CityLightEngineImpl();const cfg=createDefaultShowConfig();
 const first=engine.load({...cfg,seed:1});const second=engine.load({...cfg,seed:2});
 releases[1]!();await second;releases[0]!();await first;
 expect(engine.config?.seed).toBe(2);expect(engine.city?.seed).toBe(2);expect(engine.stats.cityGenerations).toBe(1);
 engine.destroy();
});
it("reflects roof and ground rows in reverse order with attenuated light and glow",()=>{
 vi.stubGlobal("document",{createElement:()=>fakeCanvas().canvas});
 const {canvas,fills,glows}=fakeCanvas();
 const city=new CityGenerator().generate(1,3,"single-tower");
 const b=city.buildings.find(b=>b.isDisplay)!;for(const building of city.buildings)for(const w of building.windows)w.baseBrightness=0;
 const mapped:MapResult={placements:[{buildingId:b.id,row:0,col:0,brightness:1},{buildingId:b.id,row:1,col:0,brightness:0.5}],fallback:"none",reason:"ok",usedCols:1,usedRows:2};
 new CanvasRenderer(canvas).render(city,mapped,1);
 const lit=fills.filter(f=>f.style==="#ffe9b0");expect(lit).toHaveLength(4);
 expect(lit[0]!.y).toBeLessThan(lit[1]!.y);expect(lit[2]!.y).toBeGreaterThan(lit[3]!.y);
 // Reflection ratios scale with the theme's water strength (reflectionAlpha / 0.5).
 const strength=getTheme("midnight-gold").water.reflectionAlpha/0.5;
 expect(lit[2]!.alpha).toBeCloseTo(lit[0]!.alpha*0.6*strength);expect(lit[3]!.alpha).toBeCloseTo(lit[1]!.alpha*0.6*strength);
 expect(glows[2]!.alpha).toBeCloseTo(glows[0]!.alpha*0.55/0.85*strength);expect(glows[3]!.alpha).toBeCloseTo(glows[1]!.alpha*0.55/0.85*strength);
});
it.each(["midnight-gold","minimal-noir"] as const)("far skyline draws positive bounded rectangles for extreme and fractional seeds (%s)",(themeId)=>{
 const theme=getTheme(themeId);
 for(const seed of [-1e30,-0.5,Number.MAX_VALUE,-Number.MAX_VALUE]){
  const layers:ReturnType<typeof fakeCanvas>[]=[];
  vi.stubGlobal("document",{createElement:()=>{const f=fakeCanvas();layers.push(f);return f.canvas;}});
  const renderer=new CanvasRenderer(fakeCanvas().canvas);renderer.setScene(new CityGenerator().generate(seed,3),theme.id);
  // Identify the near horizon tier by its two theme-specific upper stops,
  // not a frozen palette or unrelated sky, water, mist or lamp fills.
  const near=layers.flatMap(l=>l.fills).filter(({style})=>typeof style!=="string"&&
   style.stops.length===3&&style.stops[0]?.offset===0&&style.stops[0]?.color===theme.farSkyline&&
   style.stops[1]?.offset===0.55&&style.stops[1]?.color===theme.farSkyline&&style.stops[2]?.offset===1);
  expect(near.length).toBeGreaterThan(0);expect(near.length).toBeLessThan(100);
  expect(near.every(f=>f.w>0&&f.h>0&&[f.x,f.y,f.w,f.h].every(Number.isFinite))).toBe(true);
 }
});
