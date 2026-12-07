import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, LAYOUT_MODES, mulberry32 } from "../../src/engine/city/city";
import { planWinterHouse } from "../../src/engine/city/winterArchitecture";
import { paintWinterRoof, paintWinterCornice } from "../../src/engine/renderer/winterArchitecturePainter";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { planFirework } from "../../src/engine/renderer/fireworks";

describe("U13c-1 winter architecture", () => {
  it("keeps display geometry, order, IDs, world scale and foreground unchanged across layouts, seeds and aspects", () => {
    let houses=0;
    const kinds=new Set<string>();
    for(const layout of LAYOUT_MODES)for(const seed of [42,172,20261129])for(const aspect of [16/9,9/16,1,4/5]){
      const gen=new CityGenerator();
      const plain=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24});
      const winter=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"winter-letter"});
      expect(gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"winter-letter"})).toEqual(winter);
      // Midnight Gold now has its own architecture; verify theme isolation
      // against it instead of expecting an explicitly themed city to be legacy.
      const gold=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      expect(gold.buildings.every(b=>b.winterRoof===undefined)).toBe(true);
      expect(gold.buildings.filter(b=>b.isDisplay)).toEqual(plain.buildings.filter(b=>b.isDisplay));
      expect(winter.worldWidth).toBe(plain.worldWidth);
      expect(winter.worldHeight).toBe(plain.worldHeight);
      expect(winter.foreground).toEqual(plain.foreground);
      expect(winter.buildings.length).toBe(plain.buildings.length);
      for(const [i,b] of winter.buildings.entries()){
        const old=plain.buildings[i]!;
        expect([b.id,b.x,b.width,b.stratum,b.isDisplay]).toEqual([old.id,old.x,old.width,old.stratum,old.isDisplay]);
        if(b.isDisplay){expect(b).toEqual(old);continue;}
        if(!b.winterRoof){expect(b).toEqual(old);continue;}
        houses++;kinds.add(b.winterRoof.kind);
        expect(b.antennaHeight).toBe(0);
        expect(b.height).toBeLessThan(old.height);
        expect(b.height+b.winterRoof.rise).toBeLessThanOrEqual(old.height);
        expect(b.fireworkRoofEnvelope).toBe(old.height+old.antennaHeight);
        expect(b.material).toBe("concrete");
        expect(b.windows.every(w=>!w.isDisplayCandidate&&w.x+w.width<=b.width&&w.y+w.height<=b.height)).toBe(true);
      }
    }
    expect(houses).toBeGreaterThan(0);
    expect([...kinds].sort()).toEqual(["gable","hip"]);
  }, 30_000);

  it("keeps static, Latin word and firework mapping identical", () => {
    const gen=new CityGenerator(), matrix=Array.from({length:16},()=>Array<number>(8).fill(1));
    for(const aspect of [16/9,9/16])for(const seed of [42,172,20261129]){
      const a=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24});
      const b=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24,theme:"winter-letter"});
      const mapper=new FacadeMapper();
      expect(mapper.map(b,[matrix])).toEqual(mapper.map(a,[matrix]));
      expect(mapWord(b,[matrix,matrix])).toEqual(mapWord(a,[matrix,matrix]));
      const letters=Array.from({length:11},()=>matrix), texts=[..."CELEBRATION"];
      const opts={seed,unitIndex:0,aspect,waterBand:.24};
      expect(planFirework(b,letters,texts,opts)).toEqual(planFirework(a,letters,texts,opts));
    }
  });

  it("respects the minimum window-grid bounds and does not restyle display plots", () => {
    const b=new CityGenerator().generate(42,18,"skyline").buildings.find(b=>!b.isDisplay)!;
    expect(planWinterHouse({...b,width:40,height:200},mulberry32(42))).toBeNull();
    expect(planWinterHouse({...b,width:60,height:97},mulberry32(42))).toBeNull();
    expect(planWinterHouse({...b,isDisplay:true},mulberry32(42))).toBeNull();
    for(const h of [98,120,220,470])for(const w of [41,60,89]){
      const p=planWinterHouse({...b,width:w,height:h},mulberry32(42))!;
      expect(p.spec.height).toBeGreaterThanOrEqual(85);
      expect(p.spec.height+p.roof.rise).toBeLessThanOrEqual(h);
      expect(p.roof.rise).toBeGreaterThan(0);
    }
  });

  it("paints both roof silhouettes within their footprint and the cornice above the first window", () => {
    for(const kind of ["gable","hip"] as const){
      const canvas=createCanvas(128,128), ctx=canvas.getContext("2d");
      const roof={kind,rise:20};
      paintWinterRoof(ctx as unknown as CanvasRenderingContext2D,24,80,80,1,roof,"#293243","#101722");
      paintWinterCornice(ctx as unknown as CanvasRenderingContext2D,24,80,80,1);
      const alpha=(x:number,y:number)=>ctx.getImageData(x,y,1,1).data[3];
      expect(alpha(64,70)).toBeGreaterThan(0);
      expect(alpha(64,81)).toBeGreaterThan(0);
      expect(alpha(64,85)).toBe(0);
      expect(alpha(23,79)).toBe(0);
      expect(alpha(104,79)).toBe(0);
      expect(alpha(64,59)).toBe(0);
    }
  });
});
