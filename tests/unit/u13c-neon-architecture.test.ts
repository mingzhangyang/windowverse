import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, LAYOUT_MODES, mulberry32 } from "../../src/engine/city/city";
import { planNeonTower, type NeonRoof } from "../../src/engine/city/neonArchitecture";
import { paintNeonRoof, paintNeonFacade } from "../../src/engine/renderer/neonArchitecturePainter";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { planFirework } from "../../src/engine/renderer/fireworks";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { getTheme } from "../../src/engine/themes/themes";

describe("U13c-4 Neon Future architecture", () => {
  it("recomposes decorative cores only, retaining all original display and firework geometry", () => {
    const kinds = new Set<string>(); let offset = 0;
    for (const layout of LAYOUT_MODES) for (const seed of [42,172,20261129]) for (const aspect of [16/9,9/16,1,4/5]) {
      const gen = new CityGenerator(), plain = gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24});
      const neon = gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"neon-future"});
      expect(gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"neon-future"})).toEqual(neon);
      // Midnight Gold now has its own architecture; verify theme isolation
      // against it instead of expecting an explicitly themed city to be legacy.
      const gold=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      expect(gold.buildings.every(b=>b.neonRoof===undefined)).toBe(true);
      expect(gold.buildings.filter(b=>b.isDisplay)).toEqual(plain.buildings.filter(b=>b.isDisplay));
      expect([neon.worldWidth,neon.worldHeight,neon.foreground]).toEqual([plain.worldWidth,plain.worldHeight,plain.foreground]);
      expect(neon.buildings.length).toBe(plain.buildings.length);
      for (const [i,b] of neon.buildings.entries()) {
        const old = plain.buildings[i]!;
        expect([b.id,b.depth,b.stratum,b.isDisplay]).toEqual([old.id,old.depth,old.stratum,old.isDisplay]);
        if (b.isDisplay || !b.neonRoof) { expect(b).toEqual(old); continue; }
        kinds.add(b.neonRoof.kind);
        if (b.x !== old.x + (old.width-b.width)/2) offset++;
        expect(b.x).toBeGreaterThanOrEqual(old.x);
        expect(b.x+b.width).toBeLessThanOrEqual(old.x+old.width);
        expect(b.width).toBeGreaterThanOrEqual(41);
        expect(b.height+b.neonRoof.rise).toBeLessThanOrEqual(old.height);
        expect(b.fireworkRoofSpan).toEqual({x:old.x,width:old.width});
        expect(b.fireworkRoofEnvelope).toBe(old.height+old.antennaHeight);
        expect(b.roof).toBe("flat");
        expect(b.antennaHeight).toBe(0);
        expect(b.windows.every(w=>!w.isDisplayCandidate&&w.x+w.width<=b.width&&w.y+w.height<=b.height)).toBe(true);
      }
    }
    expect(offset).toBeGreaterThan(0);
    expect([...kinds].sort()).toEqual(["blade","cantilever","split"]);
  },30_000);

  it("preserves static, word and firework placement despite offset cores", () => {
    const gen=new CityGenerator(), matrix=Array.from({length:16},()=>Array<number>(8).fill(1));
    const theme=getTheme("neon-future");
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const a=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24});
      const b=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24,theme:"neon-future"});
      const mapper=new FacadeMapper();
      expect(mapper.map(b,[matrix])).toEqual(mapper.map(a,[matrix]));
      expect(mapWord(b,[matrix,matrix])).toEqual(mapWord(a,[matrix,matrix]));
      const letters=Array.from({length:11},()=>matrix),texts=[..."CELEBRATION"];
      const opts={seed,unitIndex:0,aspect,waterBand:theme.water.band,moon:theme.moon};
      expect(planFirework(b,letters,texts,opts)).toEqual(planFirework(a,letters,texts,opts));
    }
  });

  it("fits narrow and tall plots, skips undersized and display plots", () => {
    const b=new CityGenerator().generate(42,18,"skyline").buildings.find(b=>!b.isDisplay)!;
    for(const patch of [{isDisplay:true},{width:40},{height:98}])expect(planNeonTower({...b,...patch},mulberry32(42))).toBeNull();
    for(const width of [41,55,68,89])for(const height of [99,150,240,299])for(const seed of [42,172,20261129]){
      const p=planNeonTower({...b,width,height},mulberry32(seed))!;
      expect(p.spec.width).toBeGreaterThanOrEqual(41);
      expect(p.spec.height).toBeGreaterThanOrEqual(85);
      expect(p.spec.height+p.roof.rise).toBeLessThanOrEqual(height);
      expect(p.x+p.spec.width).toBeLessThanOrEqual(b.x+width);
      if(p.roof.kind==="cantilever")expect(p.spec.width).toBeLessThan(width);
    }
  });

  it("replaces distant stepped silhouettes only for Neon Future", () => {
    const art=ART_DIRECTION["neon-future"];let blades=0;
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const plan=planDistantSkyline(seed,aspect,art);
      const control=planDistantSkyline(seed,aspect,{...art,skylineRoofStyle:undefined});
      expect(plan).toEqual(planDistantSkyline(seed,aspect,art));
      blades+=plan.filter(b=>b.roof==="blade").length;
      expect(plan.map(b=>({...b,roof:b.roof==="blade"?"step":b.roof}))).toEqual(control);
      for(const id of ["midnight-gold","moonlit-city","winter-letter","harbor-lights","minimal-noir"] as const)
        expect(planDistantSkyline(seed,aspect,ART_DIRECTION[id]).some(b=>b.roof==="blade")).toBe(false);
    }
    expect(blades).toBeGreaterThan(0);
  });

  it("paints real mirrored crowns inside the plot; sky decks actually overhang the core", () => {
    for(const kind of ["cantilever","blade","split"] as const)for(const facing of [-1,1] as const){
      const c=createCanvas(140,140),ctx=c.getContext("2d"),x=facing===1?25:55,w=60,top=85,rise=40;
      const roof:NeonRoof={kind,rise,facing};
      paintNeonRoof(ctx as unknown as CanvasRenderingContext2D,x,top,w,1,roof,"#294a69","#0c1929",{x:20,w:100});
      const d=ctx.getImageData(0,0,140,140).data;let inside=0,overhang=0,outside=0;
      for(let y=0;y<140;y++)for(let px=0;px<140;px++){
        if(!d[(y*140+px)*4+3])continue;
        if(px>=20&&px<120&&y>=top-rise&&y<top)inside++;else outside++;
        if(px<x||px>=x+w)overhang++;
      }
      expect(inside).toBeGreaterThan(200);
      expect(outside).toBe(0);
      if(kind==="cantilever")expect(overhang).toBeGreaterThan(100);else expect(overhang).toBe(0);
    }
  });

  it("keeps all facade spine and lobby accents outside screen pane rectangles, even at tiny scales", () => {
    for(const sx of [.04,.1,.14,.3,.5,1,2,4])for(const sy of [.05,.1,.3,.5,1,2])
      for(const cols of [4,6,16,48])for(const rows of [6,16,48])for(const facing of [-1,1] as const){
        const w=(5+cols*10)*sx,h=(6+rows*14)*sy,rects:number[][]=[];
        paintNeonFacade({fillRect(...args:number[]){rects.push(args);}} as unknown as CanvasRenderingContext2D,
          0,0,w,h,sx,sy,{firstX:4,firstY:5,cols,rows,winW:7,winH:10,gapX:3,gapY:4},facing);
        expect(rects.length).toBeGreaterThan(0);
        const overlaps=(lo:number,hi:number,start:number,pitch:number,dim:number,count:number)=>{
          for(let i=0;i<count;i++){const v=start+i*pitch;if(lo<v+dim-1e-8&&hi>v+1e-8)return true;}
          return false;
        };
        for(const rect of rects){
          const [x,y,rw,rh]=rect as [number,number,number,number];
          expect(x>=0&&y>=0&&rw>=0&&rh>=0&&x+rw<=w+1e-8&&y+rh<=h+1e-8).toBe(true);
          expect(overlaps(x,x+rw,4*sx,10*sx,Math.max(1,7*sx),cols)&&overlaps(y,y+rh,5*sy,14*sy,Math.max(1,10*sy),rows)).toBe(false);
        }
      }
  });
});
