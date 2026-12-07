import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, LAYOUT_MODES, mulberry32 } from "../../src/engine/city/city";
import { planHarborPlot, selectLighthousePlot, type HarborRoof } from "../../src/engine/city/harborArchitecture";
import { paintHarborRoof, paintHarborCornice, paintHarborQuay } from "../../src/engine/renderer/harborArchitecturePainter";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { planFirework } from "../../src/engine/renderer/fireworks";

describe("U13c-2 Harbor Lights architecture", () => {
  it("preserves all display windows and original footprints after aspect trimming", () => {
    let lights=0, warehouses=0;
    for(const layout of LAYOUT_MODES)for(const seed of [42,172,20261129])for(const aspect of [16/9,9/16,1,4/5]){
      const gen=new CityGenerator();
      const plain=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24});
      const harbor=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"harbor-lights"});
      expect(gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"harbor-lights"})).toEqual(harbor);
      // Midnight Gold now has its own architecture; verify theme isolation
      // against it instead of expecting an explicitly themed city to be legacy.
      const gold=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      expect(gold.buildings.every(b=>b.harborRoof===undefined)).toBe(true);
      expect(gold.buildings.filter(b=>b.isDisplay)).toEqual(plain.buildings.filter(b=>b.isDisplay));
      expect(harbor.worldWidth).toBe(plain.worldWidth);
      expect(harbor.worldHeight).toBe(plain.worldHeight);
      expect(harbor.foreground).toEqual(plain.foreground);
      expect(harbor.buildings.length).toBe(plain.buildings.length);
      const expected=selectLighthousePlot(plain.buildings);
      const found=harbor.buildings.filter(b=>b.harborRoof?.kind==="lighthouse").map(b=>b.id);
      expect(found).toEqual(expected?[expected]:[]);
      lights+=found.length;
      for(const [i,b] of harbor.buildings.entries()){
        const old=plain.buildings[i]!;
        expect([b.id,b.x,b.width,b.depth,b.stratum,b.isDisplay]).toEqual([old.id,old.x,old.width,old.depth,old.stratum,old.isDisplay]);
        if(b.isDisplay||!b.harborRoof){expect(b).toEqual(old);continue;}
        if(b.harborRoof.kind==="warehouse")warehouses++;
        expect(b.type).toBe("low-rise");
        expect(b.height).toBeLessThan(old.height);
        expect(b.antennaHeight).toBe(0);
        expect(b.height+b.harborRoof.rise).toBeLessThanOrEqual(old.height);
        expect(b.fireworkRoofEnvelope).toBe(old.height+old.antennaHeight);
        expect(b.windows.every(w=>!w.isDisplayCandidate&&w.x+w.width<=b.width&&w.y+w.height<=b.height)).toBe(true);
      }
    }
    expect(lights).toBeGreaterThan(0);
    expect(warehouses).toBeGreaterThan(0);
  },30_000);

  it("does not perturb glyph, word, or firework geometry", () => {
    const gen=new CityGenerator(), matrix=Array.from({length:16},()=>Array<number>(8).fill(1));
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const a=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24});
      const b=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24,theme:"harbor-lights"});
      const mapper=new FacadeMapper();
      expect(mapper.map(b,[matrix])).toEqual(mapper.map(a,[matrix]));
      expect(mapWord(b,[matrix,matrix])).toEqual(mapWord(a,[matrix,matrix]));
      const letters=Array.from({length:11},()=>matrix),texts=[..."CELEBRATION"];
      const opts={seed,unitIndex:0,aspect,waterBand:.34};
      expect(planFirework(b,letters,texts,opts)).toEqual(planFirework(a,letters,texts,opts));
    }
  });

  it("chooses at most one suitable outer landmark and respects the minimum grid", () => {
    const b=new CityGenerator().generate(42,18,"skyline").buildings.find(b=>!b.isDisplay)!;
    const left={...b,id:"left",width:50,height:150},right={...b,id:"right",width:60,height:160};
    expect(selectLighthousePlot([left,{...b,id:"center",height:300,width:60},right])).toBe("right");
    expect(selectLighthousePlot([{...left,isDisplay:true},{...right,width:40}])).toBeUndefined();
    expect(planHarborPlot({...b,isDisplay:true},true,mulberry32(42))).toBeNull();
    expect(planHarborPlot({...b,width:40,height:200},true,mulberry32(42))).toBeNull();
    for(const h of [99,129,130,180,300])for(const w of [41,45,68,89])for(const light of [false,true]){
      const p=planHarborPlot({...b,width:w,height:h},light,mulberry32(42))!;
      expect(p.spec.height).toBeGreaterThanOrEqual(85);
      expect(p.spec.height+p.roof.rise).toBeLessThanOrEqual(h);
      expect(p.roof.kind).toBe(light&&h>=130&&w>=45?"lighthouse":"warehouse");
    }
  });

  it("renders real canvas silhouettes, lantern glass and cornices without covering the facade", () => {
    const roofs:HarborRoof[]=[{kind:"warehouse",rise:20,bays:2},{kind:"warehouse",rise:20,bays:3},{kind:"lighthouse",rise:40}];
    for(const roof of roofs){
      const canvas=createCanvas(128,128),ctx=canvas.getContext("2d");
      const draw=ctx as unknown as CanvasRenderingContext2D;
      paintHarborRoof(draw,24,80,80,1,roof,"#294456","#102032");
      paintHarborCornice(draw,24,80,80,1);
      const pixel=(x:number,y:number)=>ctx.getImageData(x,y,1,1).data;
      const x=roof.kind==="warehouse"?Math.floor(24+0.74*80/roof.bays):64;
      expect(pixel(x,72)[3]).toBeGreaterThan(0);
      expect(pixel(64,81)[3]).toBeGreaterThan(0);
      expect(pixel(64,85)[3]).toBe(0);
      expect(pixel(23,79)[3]).toBe(0);
      expect(pixel(104,79)[3]).toBe(0);
      expect(pixel(64,79-roof.rise)[3]).toBe(0);
      if(roof.kind==="lighthouse"){const lit=pixel(60,49);expect(lit[0]).toBeGreaterThan(lit[2]!);}
    }
  });

  it("keeps dock furniture wholly below the original opaque shore line", () => {
    const canvas=createCanvas(160,120),ctx=canvas.getContext("2d");
    paintHarborQuay(ctx as unknown as CanvasRenderingContext2D,160,120,98,40);
    const data=ctx.getImageData(0,0,160,120).data;
    let upper=0,lower=0;
    for(let y=0;y<120;y++)for(let x=0;x<160;x++){
      if(!data[(y*160+x)*4+3])continue;
      if(y<98)upper++;else lower++;
    }
    expect(upper).toBe(0);
    expect(lower).toBeGreaterThan(0);
  });
});
