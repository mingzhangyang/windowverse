import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { sceneProjection, compactShoreTransform } from "../../src/engine/renderer/composition";
import { computeSceneGeometry, PANE_SNAP_MIN } from "../../src/engine/renderer/sceneGeometry";
import { CityGenerator } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import * as painter from "../../src/engine/renderer/painting/support";
import { CanvasRenderer, PARALLAX } from "../../src/engine/renderer/renderer";
import { CAMERA_MODES, layerTransform, transformBounds } from "../../src/engine/renderer/camera";
import { getTheme, THEME_IDS } from "../../src/engine/themes/themes";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { renderFrameExportCanvas } from "../../src/app/frameExport";

beforeAll(()=>setCanvasFactory((w,h)=>createCanvas(w,h) as never));
const rendererOf=(e:CityLightEngineImpl)=>(e as unknown as {renderer:CanvasRenderer}).renderer;

describe("U14a-2 shared composition lens",()=>{
  it("retains all world cells and their projected proportions at each ratio and size",()=>{
    for(const id of THEME_IDS) for(const aspect of [16/9,1,4/5,9/16]) for(const seed of [42,172,20261129]){
      const city=new CityGenerator().generate(seed,18,"skyline",16,aspect,{theme:id});
      const theme=getTheme(id), H=720, W=H*aspect;
      const p=sceneProjection(city,W,H,theme.water.band), g=computeSceneGeometry(city,W,H,theme);
      expect(p.framing).toBeGreaterThanOrEqual(.84-1e-10);
      expect(p.framing).toBeCloseTo(1-.16*Math.max(0,Math.min(1,(1.24-aspect)/(1.24-9/16))),9);
      expect(p.framing).toBeLessThanOrEqual(1);
      if(aspect===16/9)expect(p.framing).toBe(1);
      else expect(p.offsetX).toBeGreaterThan(0);
      const doubled=sceneProjection(city,W*2,H*2,theme.water.band);
      expect(doubled.offsetX).toBeCloseTo(p.offsetX*2,9);
      expect(doubled.scaleX).toBeCloseTo(p.scaleX*2,9);
      expect(doubled.scaleY).toBeCloseTo(p.scaleY*2,9);
      expect(p.scaleX/p.scaleY).toBeCloseTo((W/city.worldWidth)/(H*.74/city.worldHeight),9);
      expect(p.horizon).toBe(H*(1-theme.water.band));
      expect(g.winGeom.size).toBe(city.buildings.reduce((n,b)=>n+b.windows.length,0));
      for(const b of city.buildings){
        const rect=g.buildingRects.get(b.id)!;
        // Facade clarity: tower edges snap to whole pixels (≤ ½ px from the
        // exact projection); the base stays on the horizon.
        const rawX=p.offsetX+b.x*p.scaleX, rawTop=p.horizon-b.height*p.scaleY;
        expect(Math.abs(rect.x-rawX)).toBeLessThanOrEqual(.5);
        expect(Number.isInteger(rect.x)&&Number.isInteger(rect.top)).toBe(true);
        expect(rect.top+rect.h).toBeCloseTo(p.horizon,9);
        const snapX=b.windowWidth*p.scaleX>=PANE_SNAP_MIN, snapY=b.windowHeight*p.scaleY>=PANE_SNAP_MIN;
        for(const win of b.windows){
          const pane=g.winGeom.get(`${b.id}:${win.row}:${win.col}`)!;
          const x=rawX+win.x*p.scaleX, y=rawTop+win.y*p.scaleY;
          if(snapX){
            expect(Math.abs(pane.x-x)).toBeLessThanOrEqual(.5);
            expect(pane.w).toBe(Math.max(1,Math.round(win.width*p.scaleX)));
            expect(Number.isInteger(pane.x)).toBe(true);
          }else{
            expect(pane.x).toBeCloseTo(x,9);
            expect(pane.w).toBe(Math.max(1,win.width*p.scaleX));
          }
          if(snapY){
            expect(Math.abs(pane.y-y)).toBeLessThanOrEqual(.5);
            expect(pane.h).toBe(Math.max(1,Math.round(win.height*p.scaleY)));
          }else{
            expect(pane.y).toBeCloseTo(y,9);
            expect(pane.h).toBe(Math.max(1,win.height*p.scaleY));
          }
        }
      }
    }
  });
  it("keeps compact near-shore overscan and a fixed bottom even on extreme camera requests",()=>{
    for(const W of [270,540,720]) for(const zoom of [.4,1,1.06,2]) for(const panX of [-1,-.03,0,.03,1]){
      const t=compactShoreTransform({zoom,panX,panY:-.3},W);
      const ext=Math.max(40,W*.08);
      expect(t.s).toBeGreaterThanOrEqual(1);expect(t.s).toBeLessThanOrEqual(1.1);
      expect(t.ty).toBe(0);expect(Math.abs(t.tx)).toBeLessThanOrEqual(ext*.5);
      expect(W/2+(-ext-W/2)*t.s+t.tx).toBeLessThanOrEqual(0);
      expect(W/2+(W+ext-W/2)*t.s+t.tx).toBeGreaterThanOrEqual(W);
    }
  });
  // Without their painter the painted themes are drawn by these layers too; painting.test.ts asks the same of the paintings.
  it.each(THEME_IDS)("preserves the message, cache and compact reflection clearance under cameras and quality levels (%s)",async theme=>{
    vi.spyOn(painter,"loadPaintingKit").mockResolvedValue(null);onTestFinished(()=>{vi.restoreAllMocks();});
    const W=270,H=480,c=createCanvas(W,H),e=new CityLightEngineImpl(c as never);
    const base=createDefaultShowConfig();
    const cfg={...base,theme,aspectRatio:"9:16",scenes:[{text:"我"}],
      city:{...base.city,layout:"single-tower"},weather:{kind:"clear",intensity:0},
      playback:{...base.playback,mode:"per-char" as const,enter:"fade-in",hold:"static",exit:"fade",loop:false}};
    try{
      await e.load(cfg);
      const r=rendererOf(e),horizon=H*(1-getTheme(theme).water.band);
      const p=r.foregroundPlan(e.city!)!;
      expect(p.top).toBeGreaterThanOrEqual(H*.947-1e-6);
      expect(p.lamps.length+p.trees.length+p.sheds.length).toBe(0);
      expect(H+(p.top-H)*1.10).toBeGreaterThan(horizon+(H-horizon)*.65);
      const seg=e.schedule!.segments[0]!,mid=seg.startMs+seg.enterMs+seg.holdMs*.5;
      let seen=0;
      for(const quality of [0,1,2] as const)for(const mode of CAMERA_MODES){
        e.config!.camera.mode=mode;e.quality.level=quality;
        for(const t of [mid,seg.endMs-1]){
          e.renderAt(t);
          const frame=e.lastFrame!,bounds=r.textBounds(frame);
          if(!bounds)continue;
          seen++;
          const cam=r.lastCameraClamp!.effective;
          const tb=transformBounds(bounds,layerTransform(cam,PARALLAX.display,W,H),W/2,horizon);
          expect(tb.minX).toBeGreaterThanOrEqual(-1e-6);expect(tb.maxX).toBeLessThanOrEqual(W+1e-6);
          expect(tb.minY).toBeGreaterThanOrEqual(-1e-6);expect(tb.maxY).toBeLessThan(H+(p.top-H)*1.10);
        }
      }
      expect(seen).toBeGreaterThanOrEqual(18);
      expect(e.rendererStats!.staticBuilds).toBe(1);expect(e.rendererStats!.structureBuilds).toBe(1);
      e.config!.camera.mode="fixed";e.quality.level=0;e.renderAt(mid);
      const ctx=c.getContext("2d"),pixels=ctx.getImageData(0,0,W,H).data;
      const bounds=r.textBounds(e.lastFrame!)!,band=e.textExtent()!;
      expect(bounds.minX/W).toBeGreaterThanOrEqual(band.left-.003);
      expect(bounds.maxX/W).toBeLessThanOrEqual(band.right+.003);
      expect(bounds.minY/H).toBeGreaterThanOrEqual(band.top-.003);
      expect(bounds.maxY/H).toBeLessThanOrEqual(band.bottom+.003);
      e.renderAt(mid-100);e.renderAt(mid);
      expect(ctx.getImageData(0,0,W,H).data.every((v,i)=>v===pixels[i])).toBe(true);
      const off=await renderFrameExportCanvas(e.config!,mid,W,H,1,{quality:0,reducedMotion:false});
      expect(off.getContext("2d").getImageData(0,0,W,H).data.every((v:number,i:number)=>v===pixels[i])).toBe(true);
    }finally{e.destroy();}
  },20000);
});
