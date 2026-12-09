import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { THEMES } from "../../src/engine/themes/themes";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { WATER_PROFILES, waterMotion, waterDepth, waterShift, reflectionBands, waterVeil, paintWaterSurface } from "../../src/engine/renderer/water";

describe("U14d water",()=>{
  it("has eight distinct bounded depth fields that are continuous, resolution-relative and time-addressable",()=>{
    expect(new Set(Object.values(WATER_PROFILES).map(v=>JSON.stringify(v))).size).toBe(8);
    for(const theme of THEMES)for(const phase of [0,1.8,5.4]){
      const H=720,h=H*(1-theme.water.band);
      const a=waterMotion(theme,phase,H,h,1800),b=waterMotion(theme,phase,H,h,1800),c=waterMotion(theme,phase,H*2,h*2,1800);
      expect(a.shifts).toEqual(b.shifts);expect(a.shifts.length).toBe(33);
      expect(a.shifts).not.toEqual(waterMotion(theme,phase,H,h,2800).shifts);
      expect(Math.abs(waterShift(a,h))).toBe(0);
      expect(waterDepth(a,h-1)).toBe(0);expect(waterDepth(a,H+10)).toBe(1);
      for(let i=0;i<=100;i++){
        const y=h+(H-h)*i/100, d=waterDepth(a,y),v=waterShift(a,y);
        expect(Math.abs(v)).toBeLessThanOrEqual(H*.018*d+1e-5);
        expect(waterShift(c,y*2)).toBeCloseTo(v*2,5);
        expect(Math.abs(v-waterShift(a,y+1e-5))).toBeLessThan(.001);
      }
    }
  });
  it("uses contiguous nonuniform bands covering the complete mirror, not a cropped source",()=>{
    for(const theme of THEMES)for(const H of [270,720,2160])for(const quality of [0,1] as const){
      const h=H*(1-theme.water.band),m=waterMotion(theme,2,H,h,1200);
      const rows=reflectionBands(m,theme.water.squash,quality);
      expect(rows.length).toBe(quality===0?6:4);
      expect(rows[0]!.start).toBe(0);
      expect(rows.at(-1)!.end).toBeGreaterThanOrEqual(Math.max(m.band,h*theme.water.squash+2));
      for(const [i,v] of rows.entries()){
        expect(v.end).toBeGreaterThan(v.start);expect(v.alpha).toBeGreaterThan(0);
        expect(v.alpha).toBeLessThanOrEqual(.38);expect(Math.abs(v.dx)).toBeLessThanOrEqual(H*.018+1e-6);
        if(i){expect(v.start).toBe(rows[i-1]!.end);expect(v.alpha).toBeLessThan(rows[i-1]!.alpha);}
      }
      expect(rows[1]!.end-rows[1]!.start).toBeGreaterThan(rows[0]!.end-rows[0]!.start);
      let prev=0;for(let i=0;i<=20;i++){const v=waterVeil(theme,i/20);expect(v).toBeGreaterThanOrEqual(prev);expect(v).toBeLessThan(1);prev=v;}
      expect(waterVeil(theme,0)).toBe(0);
    }
  });
  it("paints real deterministic bounded water fragments with no pixels in the sky",()=>{
    for(const theme of THEMES)for(const aspect of [16/9,9/16,1,4/5]){
      const H=360,W=Math.round(H*aspect),h=Math.round(H*(1-theme.water.band));
      const art=ART_DIRECTION[theme.id];
      const draw=(seed:number,time:number,rain:boolean)=>{
        const c=createCanvas(W,H),ctx=c.getContext("2d"),m=waterMotion(theme,1.8,H,h,time);
        paintWaterSurface(ctx as unknown as CanvasRenderingContext2D,m,W,seed,time,rain,art.waterRgb,art.waterDetail);
        expect(ctx.getImageData(0,0,W,h).data.every(x=>x===0)).toBe(true);
        const pixels=ctx.getImageData(0,0,W,H).data;
        expect(pixels.some((v,i)=>i%4===3&&v>0)).toBe(true);
        return pixels;
      };
      const a=draw(42,2000,false),b=draw(42,2000,false),c=draw(172,2000,true);
      expect(a.every((v,i)=>v===b[i])).toBe(true);expect(a.some((v,i)=>v!==c[i])).toBe(true);
    }
  });
});
