import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, LAYOUT_MODES, mulberry32 } from "../../src/engine/city/city";
import { planDecoTower, type DecoRoof } from "../../src/engine/city/decoArchitecture";
import { paintDecoRoof, paintDecoFacade } from "../../src/engine/renderer/decoArchitecturePainter";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { buildStrip, scrollPlacements } from "../../src/engine/mapping/scroll";
import { planFirework } from "../../src/engine/renderer/fireworks";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { getTheme, THEME_IDS } from "../../src/engine/themes/themes";

describe("U13c-6 Midnight Gold Art Deco architecture", () => {
  it("sculpts decorative plots without changing display geometry, order or obstacle envelopes", () => {
    const kinds=new Set<string>();
    for(const layout of LAYOUT_MODES)for(const seed of [42,172,20261129])for(const aspect of [16/9,9/16,1,4/5]){
      const gen=new CityGenerator();
      const plain=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24});
      const gold=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      expect(gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"midnight-gold"})).toEqual(gold);
      expect([gold.worldWidth,gold.worldHeight,gold.foreground]).toEqual([plain.worldWidth,plain.worldHeight,plain.foreground]);
      expect(gold.buildings.length).toBe(plain.buildings.length);
      for(const [i,b] of gold.buildings.entries()){
        const old=plain.buildings[i]!;
        expect([b.id,b.x,b.width,b.depth,b.stratum,b.isDisplay]).toEqual([old.id,old.x,old.width,old.depth,old.stratum,old.isDisplay]);
        if(old.isDisplay||!b.decoRoof){expect(b).toEqual(old);continue;}
        kinds.add(b.decoRoof.kind);
        expect(b.height+b.decoRoof.rise).toBeLessThanOrEqual(old.height);
        expect(b.fireworkRoofEnvelope).toBe(old.height+old.antennaHeight);
        expect(b.antennaHeight).toBe(0);
        expect(b.roof).toBe("flat");
        expect(b.material).toBe("concrete");
        expect(b.windows.every(w=>!w.isDisplayCandidate&&w.x+w.width<=b.width&&w.y+w.height<=b.height)).toBe(true);
      }
    }
    expect([...kinds].sort()).toEqual(["finial","lantern","setback"]);
  },30_000);

  it("keeps glyph, word, scroll and moon-aware firework placement identical", () => {
    const gen=new CityGenerator(),matrix=Array.from({length:16},()=>Array<number>(8).fill(1)),theme=getTheme("midnight-gold");
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const a=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24});
      const b=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      const mapper=new FacadeMapper();
      expect(mapper.map(b,[matrix])).toEqual(mapper.map(a,[matrix]));
      expect(mapWord(b,[matrix,matrix])).toEqual(mapWord(a,[matrix,matrix]));
      for(const dir of ["rtl","ttb"] as const){
        const strip=buildStrip([matrix,matrix],2,dir);
        expect(scrollPlacements(b,strip,2,dir)).toEqual(scrollPlacements(a,strip,2,dir));
      }
      const letters=Array.from({length:11},()=>matrix),texts=[..."CELEBRATION"];
      const opts={seed,unitIndex:0,aspect,waterBand:theme.water.band,moon:theme.moon};
      expect(planFirework(b,letters,texts,opts)).toEqual(planFirework(a,letters,texts,opts));
    }
  });

  it("chooses the three styles, excludes undersized plots and respects minimum grid bounds", () => {
    const b=new CityGenerator().generate(42,18,"skyline").buildings.find(b=>!b.isDisplay)!;
    for(const patch of [{isDisplay:true},{stratum:"display" as const},{width:40},{height:98}])
      expect(planDecoTower({...b,...patch},mulberry32(42))).toBeNull();
    for(const [pick,kind] of [[0.1,"setback"],[0.55,"lantern"],[0.90,"finial"]] as const)
      expect(planDecoTower({...b,width:65,height:220},()=>pick)?.roof.kind).toBe(kind);
    for(const w of [41,45,68,89])for(const h of [99,154,155,220,299])for(const seed of [42,172,20261129]){
      const p=planDecoTower({...b,width:w,height:h},mulberry32(seed))!;
      expect(p.spec.width).toBe(w);
      expect(p.spec.height).toBeGreaterThanOrEqual(85);
      expect(p.spec.height+p.roof.rise).toBeLessThanOrEqual(h);
      expect(p.roof.rise).toBeGreaterThan(0);
    }
  });

  it("isolates both decorative crown metadata and distant stepped silhouettes to Midnight Gold", () => {
    const art=ART_DIRECTION["midnight-gold"];let deco=0;
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const plan=planDistantSkyline(seed,aspect,art);
      const control=planDistantSkyline(seed,aspect,{...art,skylineRoofStyle:undefined});
      expect(plan).toEqual(planDistantSkyline(seed,aspect,art));
      deco+=plan.filter(b=>b.roof==="deco").length;
      expect(plan.map(b=>({...b,roof:b.roof==="deco"?"step":b.roof}))).toEqual(control);
      for(const id of THEME_IDS.filter(v=>v!=="midnight-gold")){
        expect(planDistantSkyline(seed,aspect,ART_DIRECTION[id]).some(b=>b.roof==="deco")).toBe(false);
        const city=new CityGenerator().generate(seed,18,"skyline",16,aspect,{theme:id});
        expect(city.buildings.every(b=>b.decoRoof===undefined)).toBe(true);
      }
    }
    expect(deco).toBeGreaterThan(0);
  });

  it("paints solid stepped crowns above the facade, with a centered narrowing silhouette", () => {
    for(const kind of ["setback","lantern","finial"] as const){
      const c=createCanvas(160,160),ctx=c.getContext("2d"),roof:DecoRoof={kind,rise:40};
      paintDecoRoof(ctx as unknown as CanvasRenderingContext2D,30,100,100,1,roof,"#232936","#141926");
      const d=ctx.getImageData(0,0,160,160).data;
      let inside=0,outside=0;
      for(let y=0;y<160;y++)for(let x=0;x<160;x++){
        if(!d[(y*160+x)*4+3])continue;
        if(x>=30&&x<130&&y>=60&&y<100)inside++;else outside++;
      }
      const alpha=(x:number,y:number)=>d[(y*160+x)*4+3];
      expect(inside).toBeGreaterThan(500);
      expect(outside).toBe(0);
      expect(alpha(80,61)).toBeGreaterThan(0);
      expect(alpha(80,98)).toBeGreaterThan(0);
      expect(alpha(45,61)).toBe(0);
      expect(alpha(114,61)).toBe(0);
      expect(alpha(45,98)).toBeGreaterThan(0);
      expect(alpha(114,98)).toBeGreaterThan(0);
    }
  });

  it("keeps all Art Deco ornaments outside actual screen panes even at tiny scales", () => {
    for(const sx of [.04,.1,.14,.2,.3,.5,1,2,4])for(const sy of [.05,.1,.3,.5,1,2])
      for(const cols of [4,5,6,16,24,48,90])for(const rows of [6,16,48]){
        const w=(5+cols*10)*sx,h=(6+rows*14)*sy,rects:number[][]=[];
        paintDecoFacade({fillRect(...args:number[]){rects.push(args);}} as unknown as CanvasRenderingContext2D,
          0,0,w,h,sx,sy,{firstX:4,firstY:5,cols,rows,winW:7,winH:10,gapX:3,gapY:4});
        const overlap=(lo:number,hi:number,start:number,pitch:number,dim:number,count:number)=>{
          for(let i=0;i<count;i++){const v=start+i*pitch;if(lo<v+dim-1e-8&&hi>v+1e-8)return true;}
          return false;
        };
        for(const r of rects){
          const [x,y,rw,rh]=r as [number,number,number,number];
          expect(x>=0&&y>=0&&rw>0&&rh>0&&x+rw<=w+1e-8&&y+rh<=h+1e-8).toBe(true);
          expect(overlap(x,x+rw,4*sx,10*sx,Math.max(1,7*sx),cols)&&overlap(y,y+rh,5*sy,14*sy,Math.max(1,10*sy),rows)).toBe(false);
        }
      }
  });
});
