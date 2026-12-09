import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { SKY_PROFILES, cloudDensity, paintAtmosphericSky, paintCelestial } from "../../src/engine/renderer/atmosphere";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { THEMES } from "../../src/engine/themes/themes";

beforeAll(()=>setCanvasFactory((w,h)=>createCanvas(w,h) as never));

describe("U14b atmospheric sky",()=>{
  it("uses continuous, bounded, independent non-tiled fields; noir stays cloud-free",()=>{
    expect(new Set(Object.values(SKY_PROFILES).map(p=>JSON.stringify(p))).size).toBe(8);
    for(const theme of THEMES){
      const p=SKY_PROFILES[theme.id], values:number[]=[], other:number[]=[];
      for(let j=0;j<21;j++)for(let i=0;i<31;i++){
        const x=i/12,y=j/20,d=cloudDensity(42,x,y,p);
        expect(d).toBeGreaterThanOrEqual(0);expect(d).toBeLessThanOrEqual(1);
        expect(cloudDensity(42,x,y,p)).toBe(d);
        expect(Math.abs(d-cloudDensity(42,x+1e-6,y,p))).toBeLessThan(.001);
        expect(cloudDensity(42,x,1,p)).toBe(0);
        values.push(d);other.push(cloudDensity(43,x,y,p));
      }
      if(theme.silhouette)expect(values.every(x=>x===0)).toBe(true);
      else {
        expect(Math.max(...values)).toBeGreaterThan(.02);
        expect(values).not.toEqual(other);
      }
    }
  });
  it("bakes opaque deterministic native skies at all four aspects, with independent seeded detail",()=>{
    for(const theme of THEMES)for(const aspect of [16/9,1,4/5,9/16]){
      const H=320,W=Math.round(H*aspect),h=H*(1-theme.water.band);
      const draw=(seed:number)=>{
        const c=createCanvas(W,H),ctx=c.getContext("2d") as unknown as CanvasRenderingContext2D;
        paintAtmosphericSky(ctx,seed,W,H,h,theme,ART_DIRECTION[theme.id]);
        paintCelestial(ctx,seed,W,H,h,theme);
        const p=ctx.getImageData(0,0,W,H).data;
        expect(ctx.globalAlpha).toBe(1);
        expect(p.every((v,i)=>i%4!==3||v===255)).toBe(true);
        return p;
      };
      const a=draw(0),b=draw(0);
      expect(a.every((v,i)=>v===b[i])).toBe(true);
      const drawn=draw(43);
      if(!theme.silhouette)expect(a.some((v,i)=>v!==drawn[i])).toBe(true);
    }
  });
  it("preserves moon geometry, directional light and the invisible-moon case",()=>{
    const W=720,H=480;
    for(const theme of THEMES){
      const c=createCanvas(W,H),ctx=c.getContext("2d") as unknown as CanvasRenderingContext2D;
      paintCelestial(ctx,42,W,H,H*(1-theme.water.band),theme);
      const m=theme.moon,mx=W*m.x,my=H*m.y,r=Math.max(2,H*.03)*m.radius;
      const sample=(x:number,y:number)=>ctx.getImageData(Math.round(x),Math.round(y),1,1).data;
      if(m.visible){
        const center=sample(mx,my),lit=sample(mx-r*.45,my),shade=sample(mx+r*.45,my);
        expect(center[3]).toBeGreaterThan(230);
        expect(lit[3]).toBeGreaterThan(230);expect(shade[3]).toBeGreaterThan(230);
        // The directional phase remains on the original celestial position,
        // with no circular sticker or lighting outside the disk.
        expect(sample(mx,my+r*4)[3]).toBeLessThan(220);
        if(theme.id==="moonlit-city"){
          // A 1x1 ImageData sample contains exactly one RGBA pixel.
          expect(lit).toHaveLength(4);expect(shade).toHaveLength(4);
          expect(lit[0]!+lit[1]!+lit[2]!).toBeGreaterThan(shade[0]!+shade[1]!+shade[2]!);
        }
      }else expect(sample(mx,my)[3]).toBeLessThan(220);
    }
  });
});
