import {afterEach,describe,expect,it,vi} from "vitest";
import {createDefaultShowConfig,createTextShowConfig,validateShowConfig} from "../../src/engine/config/showConfig";
import {decodeShowConfig,encodeShowConfig} from "../../src/sharing/codec/codec";
import {startPlayer} from "../../src/app/player";
import {CanvasRenderer} from "../../src/engine/renderer/renderer";
import type {City} from "../../src/engine/city/city";
import type {MapResult} from "../../src/engine/mapping/mapper";
const rawLink=(value:unknown)=>"raw."+btoa(Array.from(new TextEncoder().encode(JSON.stringify(value)),b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("share trust boundary",()=>{
 it("rejects malformed nested fields without throwing from validation",async()=>{
  const changes:Record<string,unknown>[]=[{playback:undefined},{playback:null},{city:{layout:"skyline"}},{typography:{letterSpacing:2,lineSpacing:2}},{scenes:[null]},{scenes:[{text:""}]},{scenes:[{text:"A",durationMs:0}]},{theme:"unknown"},{lighting:null},{weather:null},{camera:null},{aspectRatio:7},{rendererVersion:null}];
  const c=createDefaultShowConfig();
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
function fakeCanvas(){
 const fills:{style:unknown;y:number;alpha:number}[]=[]; const glows:{y:number;alpha:number}[]=[]; const stack:number[]=[];
 const ctx={globalAlpha:1,fillStyle:"",createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),beginPath(){},arc(){},fill(){},fillRect(_x:number,y:number,_w:number,_h:number){fills.push({style:this.fillStyle,y,alpha:this.globalAlpha});},drawImage(_image:unknown,_x:number,y:number,...size:number[]){if(size.length)glows.push({y,alpha:this.globalAlpha});},save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()!;}};
 return {canvas:{width:400,height:400,getContext:()=>ctx} as unknown as HTMLCanvasElement,fills,glows};
}
it("keeps one animation callback across play, pause and replay",()=>{
 const pending=new Map<number,FrameRequestCallback>(); let id=0;
 vi.stubGlobal("document",{createElement:()=>fakeCanvas().canvas});
 vi.stubGlobal("requestAnimationFrame",(cb:FrameRequestCallback)=>{pending.set(id,cb);return id++;});
 vi.stubGlobal("cancelAnimationFrame",(key:number)=>pending.delete(key));
 const player=startPlayer(fakeCanvas().canvas,createDefaultShowConfig());
 player.play();player.play();player.replay();expect(pending.size).toBe(1);
 player.pause();player.pause();expect(pending.size).toBe(0);
 player.play();player.pause();player.play();expect(pending.size).toBe(1);
 const [key,cb]=[...pending][0]!;pending.delete(key);cb(performance.now()+100);expect(pending.size).toBe(1);
 player.pause();expect(pending.size).toBe(0);
});
it("reflects roof and ground rows in reverse order with attenuated light and glow",()=>{
 vi.stubGlobal("document",{createElement:()=>fakeCanvas().canvas});
 const {canvas,fills,glows}=fakeCanvas();
 const city:City={seed:1,buildings:[{id:"b",x:0,width:40,height:100,floors:2,windowRows:2,windowCols:1,type:"office",isDisplay:true,windows:[{row:0,col:0,baseBrightness:0,isDisplayCandidate:true},{row:1,col:0,baseBrightness:0,isDisplayCandidate:true}]}]};
 const mapped:MapResult={placements:[{buildingId:"b",row:0,col:0,brightness:1},{buildingId:"b",row:1,col:0,brightness:0.5}],fallback:"none",reason:"ok",usedCols:1,usedRows:2};
 new CanvasRenderer(canvas).render(city,mapped,1);
 const lit=fills.filter(f=>f.style==="#ffe9b0");expect(lit).toHaveLength(4);
 expect(lit[0]!.y).toBeLessThan(lit[1]!.y);expect(lit[2]!.y).toBeGreaterThan(lit[3]!.y);
 expect(lit[2]!.alpha).toBeCloseTo(lit[0]!.alpha*0.45);expect(lit[3]!.alpha).toBeCloseTo(lit[1]!.alpha*0.45);
 expect(glows[2]!.alpha).toBeCloseTo(glows[0]!.alpha*0.45);expect(glows[3]!.alpha).toBeCloseTo(glows[1]!.alpha*0.45);
});
