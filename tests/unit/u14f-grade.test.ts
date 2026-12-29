import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import * as painter from "../../src/engine/renderer/painting/support";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, PARALLAX } from "../../src/engine/renderer/renderer";
import { layerTransform } from "../../src/engine/renderer/camera";
import { THEMES, THEME_IDS } from "../../src/engine/themes/themes";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { LIGHTING_PROFILES } from "../../src/engine/renderer/lighting";
import { renderFrameExportCanvas } from "../../src/app/frameExport";

beforeAll(()=>setCanvasFactory((w,h)=>createCanvas(w,h) as never));
describe("U14f source palette grade",()=>{
  it("has separate tonal ramps for sky, water and architecture without a post-filter",()=>{
    const rgb=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
    const luma=(s:string)=>rgb(s).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i]!,0);
    expect(new Set(THEMES.map(t=>t.sky.horizon)).size).toBe(8);
    expect(new Set(THEMES.map(t=>t.water.top)).size).toBe(8);
    for(const t of THEMES){
      expect(luma(t.sky.top)).toBeLessThan(luma(t.sky.upper));
      expect(luma(t.sky.upper)).toBeLessThan(luma(t.sky.horizon));
      expect(luma(t.water.bottom)).toBeLessThan(luma(t.water.top));
      for(const m of Object.values(t.materials))expect(luma(m.bottom)).toBeLessThan(luma(m.top));
    }
    const noir=THEMES.find(t=>t.id==="minimal-noir")!;
    const profile=LIGHTING_PROFILES[noir.id],art=ART_DIRECTION[noir.id];
    for(const hex of [...Object.values(noir.sky).filter(v=>v.startsWith("#")),noir.water.top,noir.water.bottom,noir.foreground.shore,profile.key,profile.sky,profile.bounce]){
      const [r,g,b]=rgb(hex);expect(r).toBe(g);expect(g).toBe(b);
    }
    for(const triplet of [noir.haze.rgb,art.distantRgb,art.edgeRgb,art.waterRgb,art.weatherRgb]){
      const [r,g,b]=triplet.split(",");expect(r).toBe(g);expect(g).toBe(b);
    }
    expect(noir.post.grain).toBe(0);
    expect(noir.textColor).toBe("#ffffff");
  });
  it("keeps night facade materials dark enough for lit text to separate",()=>{
    // The first U14f grade lifted Moonlit/Winter/Harbor facades to 62-69 luma
    // and failed the native local text-separation guard (which only runs on
    // PRs). Hue may be graded; facade value stays in the night range.
    const luma=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i]!,0);
    for(const t of THEMES)for(const m of Object.values(t.materials)){
      expect(luma(m.top)).toBeLessThanOrEqual(58);
      expect(luma(m.bottom)).toBeLessThanOrEqual(32);
    }
  });
  // Without their painter the painted themes are drawn by these layers too; painting.test.ts asks the same of the paintings.
  it.each(THEME_IDS)("keeps authored red/green emission and offscreen export identical to the stage (%s)",async theme=>{
    vi.spyOn(painter,"loadPaintingKit").mockResolvedValue(null);onTestFinished(()=>{vi.restoreAllMocks();});
    const W=270,H=480,c=createCanvas(W,H),e=new CityLightEngineImpl(c as never);
    const base=createDefaultShowConfig(),cfg={...base,theme,aspectRatio:"9:16",scenes:[{text:"我"}],
      city:{...base.city,layout:"single-tower"},weather:{kind:"clear",intensity:0},camera:{mode:"fixed"},
      playback:{...base.playback,mode:"per-char" as const,enter:"fade-in",hold:"static",exit:"fade",loop:false}};
    try{
      await e.load(cfg);e.quality.level=0;
      const s=e.schedule!.segments[0]!,t=s.startMs+s.enterMs+s.holdMs*.5;
      const r=(e as unknown as {renderer:CanvasRenderer}).renderer;
      const ctx=c.getContext("2d");
      for(const color of ["#ff4567","#34e08a"]){
        e.config!.textColor=color;e.renderAt(t);
        const frame=e.lastFrame!,actual=[...frame.lit.values()].filter(v=>v.isText);
        expect(actual.length).toBeGreaterThan(0);
        expect(actual.every(v=>v.color===color)).toBe(true);
        const rects=r.litScreenRects(frame).filter(v=>v.isText);
        const cam=r.lastCameraClamp!.effective,transform=layerTransform(cam,PARALLAX.display,W,H);
        const horizon=H*(1-e.theme.water.band),pixels=ctx.getImageData(0,0,W,H).data;
        let red=0,green=0;
        for(const g of rects){
          const x=Math.max(0,Math.min(W-1,Math.round(W/2+(g.x+g.w/2-W/2)*transform.s+transform.tx)));
          const y=Math.max(0,Math.min(H-1,Math.round(horizon+(g.y+g.h/2-horizon)*transform.s+transform.ty)));
          const i=(y*W+x)*4;red+=pixels[i]!;green+=pixels[i+1]!;
        }
        expect(color==="#ff4567"?red-green:green-red).toBeGreaterThan(0);
        const off=await renderFrameExportCanvas(e.config!,t,W,H,1,{quality:0,reducedMotion:false});
        expect(off.getContext("2d").getImageData(0,0,W,H).data.every((v:number,i:number)=>v===pixels[i])).toBe(true);
      }
      expect(e.rendererStats!.staticBuilds).toBe(1);expect(e.rendererStats!.structureBuilds).toBe(1);
    }finally{e.destroy();}
  },20000);
});
