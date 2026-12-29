import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import * as painter from "../../src/engine/renderer/painting/support";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { cameraAt, CAMERA_MODES, IDENTITY_CAMERA, type Bounds } from "../../src/engine/renderer/camera";
import { CanvasRenderer } from "../../src/engine/renderer/renderer";
import { buildWeatherField, weatherParticlesAt, weatherWaveForce, weatherObscuration, WEATHER_STYLES, DISPLAY_WEATHER_ALPHA, type WeatherField } from "../../src/engine/renderer/weather";
import { waterMotion } from "../../src/engine/renderer/water";
import { THEMES, THEME_IDS, getTheme } from "../../src/engine/themes/themes";
import { renderFrameExportCanvas } from "../../src/app/frameExport";

beforeAll(()=>setCanvasFactory((w,h)=>createCanvas(w,h) as never));
describe("U14e depth and camera",()=>{
  it("partitions the existing weather budget and preserves deterministic scaled footprints",()=>{
    for(const [kind,n] of [["light-rain",110],["heavy-rain",260],["snow",150]] as const){
      for(const q of [0,1,2] as const){
        const f=buildWeatherField(42,kind,1,q);
        expect(f.particles.length).toBe(Math.round(n*[1,.6,.3][q]!));
        expect(new Set(f.particles.map(p=>p.depth))).toEqual(new Set([0,1,2]));
        expect(weatherObscuration(f)).toBeLessThanOrEqual(DISPLAY_WEATHER_ALPHA);
      }
      for(const t of THEMES){
        const field:WeatherField={kind,intensity:1,fogBands:[],particles:([0,1,2] as const).map(depth=>({x:.4,y:.4,size:.5,speed:.5,phase:0,depth}))};
        const a=weatherParticlesAt(field,0,320,540,WEATHER_STYLES[t.id]);
        const b=weatherParticlesAt(field,0,640,1080,WEATHER_STYLES[t.id]);
        expect(weatherParticlesAt(field,0,320,540,WEATHER_STYLES[t.id])).toEqual(a);
        expect(a[0]!.len+a[0]!.radius).toBeLessThan(a[1]!.len+a[1]!.radius);
        expect(a[1]!.len+a[1]!.radius).toBeLessThan(a[2]!.len+a[2]!.radius);
        expect(a[0]!.alpha).toBeLessThan(a[1]!.alpha);expect(a[1]!.alpha).toBeLessThan(a[2]!.alpha);
        for(let i=0;i<3;i++){
          expect(b[i]!.x).toBeCloseTo(a[i]!.x*2,8);expect(b[i]!.y).toBeCloseTo(a[i]!.y*2,8);
          expect(b[i]!.radius+b[i]!.len).toBeCloseTo((a[i]!.radius+a[i]!.len)*2,8);
        }
        const pan=weatherParticlesAt(field,0,320,540,WEATHER_STYLES[t.id],{panX:.01,panY:0});
        expect(pan[0]!.x-a[0]!.x).toBeLessThan(pan[2]!.x-a[2]!.x);
      }
    }
  });
  it("makes rain alter the shared wave field without exceeding its displacement budget",()=>{
    const light=buildWeatherField(42,"light-rain",1),heavy=buildWeatherField(42,"heavy-rain",1);
    expect(weatherWaveForce(null)).toBe(0);
    expect(weatherWaveForce(buildWeatherField(42,"snow",1))).toBe(0);
    expect(weatherWaveForce(light)).toBeLessThan(weatherWaveForce(heavy));
    for(const t of THEMES){
      const a=waterMotion(t,1.8,540,420,1500),b=waterMotion(t,1.8,540,420,1500,weatherWaveForce(heavy));
      expect(b.shifts).not.toEqual(a.shifts);
      expect(waterMotion(t,1.8,540,420,1500,weatherWaveForce(heavy)).shifts).toEqual(b.shifts);
      expect(b.shifts.every((v,i)=>Math.abs(v)<=540*.018*i/32+1e-6)).toBe(true);
    }
  });
  it("keeps camera endpoints and makes start/stop velocity and acceleration vanish",()=>{
    for(const mode of CAMERA_MODES){
      const a=cameraAt(mode,0),b=cameraAt(mode,.001),c=cameraAt(mode,.002);
      for(const k of ["zoom","panX","panY"] as const){
        expect(Math.abs(b[k]-a[k])).toBeLessThan(1e-8);
        expect(Math.abs(c[k]-2*b[k]+a[k])).toBeLessThan(1e-7);
      }
    }
    expect(cameraAt("push-in",1).zoom).toBeCloseTo(1.07);
    expect(cameraAt("slow-zoom-out",1)).toEqual(IDENTITY_CAMERA);
  });
  // Without their painter the painted themes are drawn by these layers too; painting.test.ts asks the same of the paintings.
  it.each(THEME_IDS)("locks every camera and environmental pass in both reduced-motion modes, including export (%s)",async theme=>{
    vi.spyOn(painter,"loadPaintingKit").mockResolvedValue(null);onTestFinished(()=>{vi.restoreAllMocks();});
    const W=270,H=480,c=createCanvas(W,H),e=new CityLightEngineImpl(c as never);
    const base=createDefaultShowConfig();
    const cfg={...base,theme,aspectRatio:"9:16",scenes:[{text:"HI"}],
      weather:{kind:"light-rain",intensity:.65},camera:{mode:"push-in"},
      playback:{...base.playback,mode:"per-char" as const,latinUnits:"word" as const,enter:"fade-in",hold:"static",exit:"fade",loop:false,lowMotion:true}};
    try {
      await e.load(cfg);
      const seg=e.schedule!.segments[0]!,time=seg.startMs+seg.enterMs+seg.holdMs*.5;
      for(const mode of CAMERA_MODES){
        e.config!.camera.mode=mode;
        for(const t of [0,time,e.durationMs])expect(e.cameraAtTime(t)).toEqual(IDENTITY_CAMERA);
      }
      const {renderer:r,cameraEnvelope}=e as unknown as {renderer:CanvasRenderer;cameraEnvelope:Bounds|null};
      expect(cameraEnvelope).not.toBeNull();
      e.quality.level=0;e.renderAt(time);
      expect(r.lastCameraClamp!.requested).toEqual(IDENTITY_CAMERA);
      const frame=e.lastFrame!,ctx=c.getContext("2d"),pixels=ctx.getImageData(0,0,W,H).data;
      const opts={theme,weather:e.effectiveWeather,camera:e.cameraAtTime(time),cameraEnvelope,reducedMotion:true,quality:0 as const,bloom:getTheme(theme).post.bloom*(.35+.65*cfg.lighting.glow)};
      r.renderFrame(e.city!,frame,{...opts,timeMs:time+2000});
      expect(ctx.getImageData(0,0,W,H).data.every((v,i)=>v===pixels[i])).toBe(true);
      const off=await renderFrameExportCanvas(e.config!,time,W,H,1,{quality:0,reducedMotion:true});
      expect(off.getContext("2d").getImageData(0,0,W,H).data.every((v:number,i:number)=>v===pixels[i])).toBe(true);
      e.config!.playback.lowMotion=false;e.lowMotion=true;
      for(const mode of CAMERA_MODES){e.config!.camera.mode=mode;expect(e.cameraAtTime(time)).toEqual(IDENTITY_CAMERA);}
      const before=r.lastCameraClamp!.effective;
      e.renderAt(0);expect(r.lastCameraClamp!.effective).toEqual(before);
      e.renderAt(e.durationMs+1);expect(r.lastCameraClamp!.effective).toEqual(before);
      expect(e.rendererStats!.staticBuilds).toBe(1);expect(e.rendererStats!.structureBuilds).toBe(1);
    } finally {e.destroy();}
  },20_000);
});
