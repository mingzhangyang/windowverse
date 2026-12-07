import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, LAYOUT_MODES, mulberry32, type Building } from "../../src/engine/city/city";
import { composeNoirVolume, selectNoirMonoliths } from "../../src/engine/city/noirArchitecture";
import { paintNoirVolume } from "../../src/engine/renderer/noirArchitecturePainter";
import { computeFrame } from "../../src/engine/renderer/renderer";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { buildStrip, scrollPlacements } from "../../src/engine/mapping/scroll";
import { planFirework } from "../../src/engine/renderer/fireworks";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { getTheme } from "../../src/engine/themes/themes";

describe("U13c-5 Minimal Noir", () => {
  it("retains display objects and old firework envelopes with at most two windowless tall anchors", () => {
    let monoliths=0, plinths=0;
    for(const layout of LAYOUT_MODES)for(const seed of [42,172,20261129])for(const aspect of [16/9,9/16,1,4/5])for(const matrixSize of [16,48]){
      const gen=new CityGenerator();
      const plain=gen.generate(seed,18,layout,matrixSize,aspect,{minDisplayCols:24});
      const noir=gen.generate(seed,18,layout,matrixSize,aspect,{minDisplayCols:24,theme:"minimal-noir"});
      expect(gen.generate(seed,18,layout,matrixSize,aspect,{minDisplayCols:24,theme:"minimal-noir"})).toEqual(noir);
      // Midnight Gold now has its own architecture; verify theme isolation
      // against it instead of expecting an explicitly themed city to be legacy.
      const gold=gen.generate(seed,18,layout,matrixSize,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      expect(gold.buildings.every(b=>b.noirVolume===undefined)).toBe(true);
      expect(gold.buildings.filter(b=>b.isDisplay)).toEqual(plain.buildings.filter(b=>b.isDisplay));
      expect([noir.worldWidth,noir.worldHeight,noir.foreground]).toEqual([plain.worldWidth,plain.worldHeight,plain.foreground]);
      expect(noir.buildings.length).toBe(plain.buildings.length);
      const anchors=selectNoirMonoliths(plain.buildings);
      const actual=noir.buildings.filter(b=>b.noirVolume==="monolith").map(b=>b.id);
      expect(actual.sort()).toEqual([...anchors].sort());
      expect(actual.length).toBeLessThanOrEqual(2);
      monoliths+=actual.length;
      for(const [i,b] of noir.buildings.entries()){
        const old=plain.buildings[i]!;
        expect([b.id,b.depth,b.stratum,b.isDisplay]).toEqual([old.id,old.depth,old.stratum,old.isDisplay]);
        if(old.isDisplay){expect(b).toEqual(old);continue;}
        if(b.noirVolume==="plinth"){expect(b.height).toBeLessThanOrEqual(52);plinths++;}
        expect(b.x).toBeGreaterThanOrEqual(old.x);
        expect(b.x+b.width).toBeLessThanOrEqual(old.x+old.width);
        expect(b.height).toBeLessThanOrEqual(old.height);
        expect(b.fireworkRoofSpan).toEqual({x:old.x,width:old.width});
        expect(b.fireworkRoofEnvelope).toBe(old.height+old.antennaHeight);
        expect([b.floors,b.windowRows,b.windowCols,b.antennaHeight,b.ambientLight.level]).toEqual([0,0,0,0,0]);
        expect(b.windows).toHaveLength(0);
      }
    }
    expect(monoliths).toBeGreaterThan(0);
    expect(plinths).toBeGreaterThan(0);
  },30_000);

  it("keeps glyph, word, horizontal/vertical scroll and firework placement identical", () => {
    const gen=new CityGenerator(),matrix=Array.from({length:16},()=>Array<number>(8).fill(1)),theme=getTheme("minimal-noir");
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const a=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24});
      const b=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24,theme:"minimal-noir"});
      const mapper=new FacadeMapper(),m=mapper.map(a,[matrix]);
      expect(mapper.map(b,[matrix])).toEqual(m);
      expect(mapWord(b,[matrix,matrix])).toEqual(mapWord(a,[matrix,matrix]));
      for(const dir of ["rtl","ttb"] as const){
        const strip=buildStrip([matrix,matrix],2,dir);
        expect(scrollPlacements(b,strip,2,dir)).toEqual(scrollPlacements(a,strip,2,dir));
      }
      const letters=Array.from({length:11},()=>matrix),texts=[..."CELEBRATION"];
      const opts={seed,unitIndex:0,aspect,waterBand:theme.water.band,moon:theme.moon};
      expect(planFirework(b,letters,texts,opts)).toEqual(planFirework(a,letters,texts,opts));
      const frame=computeFrame(b,m,1,800,{ambientScale:theme.ambientScale,textColor:theme.textColor,ambientPalette:theme.ambientPalette});
      const displayIds=new Set(b.buildings.filter(v=>v.isDisplay).map(v=>v.id));
      expect(frame.textCount).toBe(m.placements.length);
      expect([...frame.lit.keys()].every(key=>displayIds.has(key.split(":")[0]!))).toBe(true);
    }
  });

  it("selects the tallest anchor on each occupied flank and handles a display-only crop", () => {
    const b=new CityGenerator().generate(42,18,"skyline").buildings.find(b=>!b.isDisplay)!;
    const make=(id:string,x:number,width:number,height:number,isDisplay=false):Building=>({...b,id,x,width,height,isDisplay,stratum:isDisplay?"display":"mid"});
    const l=make("L",0,50,180),l2=make("L2",60,50,230),d=make("D",120,150,300,true),r=make("R",280,55,210),r2=make("R2",345,55,200);
    expect([...selectNoirMonoliths([l,l2,d,r,r2])]).toEqual(["L2","R"]);
    expect([...selectNoirMonoliths([d,r])]).toEqual(["R"]);
    expect(selectNoirMonoliths([d]).size).toBe(0);
    expect(composeNoirVolume(d,true,mulberry32(42))).toBe(d);
    const p=composeNoirVolume(make("small",0,40,90),true,mulberry32(42));
    expect(p.noirVolume).toBe("plinth");
    expect(p.windows).toHaveLength(0);
  });

  it("renders only flat unlit distant volumes with generous gaps", () => {
    const art=ART_DIRECTION["minimal-noir"];
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const plan=planDistantSkyline(seed,aspect,art);
      const control=planDistantSkyline(seed,aspect,{...art,skylineFill:undefined});
      expect(plan).toEqual(planDistantSkyline(seed,aspect,art));
      expect(plan.every(b=>b.roof==="flat"&&b.lamps===0)).toBe(true);
      for(const tier of [0,1]){
        const rows=plan.filter(b=>b.tier===tier);
        expect(rows.reduce((n,b)=>n+b.width,0)).toBeLessThan(control.filter(b=>b.tier===tier).reduce((n,b)=>n+b.width,0)*0.5);
        for(let i=1;i<rows.length;i++)expect(rows[i]!.x).toBeGreaterThan(rows[i-1]!.x+rows[i-1]!.width);
      }
    }
    const theme=getTheme("minimal-noir");
    expect(theme.post.grain).toBe(0);
    expect(theme.textColor).toBe("#ffffff");
  });

  it("paints flat neutral architecture within the exact rectangle, with no external detail", () => {
    for(const kind of ["monolith","plinth",undefined] as const){
      const c=createCanvas(140,140),ctx=c.getContext("2d");
      paintNoirVolume(ctx as unknown as CanvasRenderingContext2D,{x:24,top:20,w:80,h:100},kind===undefined,kind,1,1);
      const d=ctx.getImageData(0,0,140,140).data;let inside=0,outside=0,nonNeutral=0;
      for(let y=0;y<140;y++)for(let x=0;x<140;x++){
        const i=(y*140+x)*4;if(!d[i+3])continue;
        if(d[i]!==d[i+1]||d[i+1]!==d[i+2])nonNeutral++;
        if(x>=24&&x<104&&y>=20&&y<120)inside++;else outside++;
      }
      expect(inside).toBe(8000);
      expect(outside).toBe(0);
      expect(nonNeutral).toBe(0);
    }
  });

  it("keeps display accents in the empty margins across 432 scale/grid combinations", () => {
    for(const sx of [.04,.1,.2,.3,.5,1,2,4])for(const sy of [.05,.1,.3,.5,1,2])
      for(const cols of [4,16,48])for(const rows of [6,16,48]){
        const rects:number[][]=[],w=(5+cols*10)*sx,h=(6+rows*14)*sy;
        paintNoirVolume({fillRect(...a:number[]){rects.push(a);}} as unknown as CanvasRenderingContext2D,
          {x:0,top:0,w,h},true,undefined,sx,sy);
        expect(rects[0]).toEqual([0,0,w,h]);
        for(const rect of rects.slice(1)){
          const [x,y,rw,rh]=rect as [number,number,number,number];
          expect(x>=0&&y>=0&&x+rw<=w&&y+rh<=h).toBe(true);
          expect(x+rw<=4*sx||y+rh<=5*sy).toBe(true);
        }
      }
  });
});
