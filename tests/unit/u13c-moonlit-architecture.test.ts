import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, LAYOUT_MODES, mulberry32 } from "../../src/engine/city/city";
import { planMoonlitTower, type MoonlitRoof } from "../../src/engine/city/moonlitArchitecture";
import { paintMoonlitRoof, paintMoonlitPiers } from "../../src/engine/renderer/moonlitArchitecturePainter";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { planFirework } from "../../src/engine/renderer/fireworks";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { getTheme } from "../../src/engine/themes/themes";

describe("U13c-3 Moonlit City architecture", () => {
  it("opens real space between decorative towers while keeping display grids and original obstacles", () => {
    let narrowed=0;
    const kinds=new Set<string>();
    for(const layout of LAYOUT_MODES)for(const seed of [42,172,20261129])for(const aspect of [16/9,9/16,1,4/5]){
      const gen=new CityGenerator(), plain=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24});
      const moonlit=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"moonlit-city"});
      expect(gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"moonlit-city"})).toEqual(moonlit);
      // Midnight Gold now has its own architecture; verify theme isolation
      // against it instead of expecting an explicitly themed city to be legacy.
      const gold=gen.generate(seed,18,layout,16,aspect,{minDisplayCols:24,theme:"midnight-gold"});
      expect(gold.buildings.every(b=>b.moonlitRoof===undefined)).toBe(true);
      expect(gold.buildings.filter(b=>b.isDisplay)).toEqual(plain.buildings.filter(b=>b.isDisplay));
      expect([moonlit.worldWidth,moonlit.worldHeight,moonlit.foreground]).toEqual([plain.worldWidth,plain.worldHeight,plain.foreground]);
      expect(moonlit.buildings.length).toBe(plain.buildings.length);
      for(const [i,b] of moonlit.buildings.entries()){
        const old=plain.buildings[i]!;
        expect([b.id,b.depth,b.stratum,b.isDisplay]).toEqual([old.id,old.depth,old.stratum,old.isDisplay]);
        if(b.isDisplay||!b.moonlitRoof){expect(b).toEqual(old);continue;}
        if(b.width<old.width)narrowed++;
        kinds.add(b.moonlitRoof.kind);
        expect(b.x).toBeGreaterThanOrEqual(old.x);
        expect(b.x+b.width).toBeLessThanOrEqual(old.x+old.width);
        expect(b.x+b.width/2).toBe(old.x+old.width/2);
        expect(b.antennaHeight).toBe(0);
        expect(b.roof).toBe("flat");
        expect(b.height+b.moonlitRoof.rise).toBeLessThanOrEqual(old.height);
        expect(b.fireworkRoofSpan).toEqual({x:old.x,width:old.width});
        expect(b.fireworkRoofEnvelope).toBe(old.height+old.antennaHeight);
        expect(b.windows.every(w=>!w.isDisplayCandidate&&w.x+w.width<=b.width&&w.y+w.height<=b.height)).toBe(true);
      }
    }
    expect(narrowed).toBeGreaterThan(0);
    expect([...kinds].sort()).toEqual(["chamfer","needle","terrace"]);
  },30_000);

  it("preserves static, whole-word and moon-aware firework placement exactly", () => {
    const gen=new CityGenerator(), matrix=Array.from({length:16},()=>Array<number>(8).fill(1));
    const theme=getTheme("moonlit-city");
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const a=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24});
      const b=gen.generate(seed,18,"skyline",16,aspect,{minDisplayCols:24,theme:"moonlit-city"});
      const mapper=new FacadeMapper();
      expect(mapper.map(b,[matrix])).toEqual(mapper.map(a,[matrix]));
      expect(mapWord(b,[matrix,matrix])).toEqual(mapWord(a,[matrix,matrix]));
      const letters=Array.from({length:11},()=>matrix),texts=[..."CELEBRATION"];
      const opts={seed,unitIndex:0,aspect,waterBand:theme.water.band,moon:theme.moon};
      expect(planFirework(b,letters,texts,opts)).toEqual(planFirework(a,letters,texts,opts));
    }
  });

  it("keeps both narrow and tall decorative plots inside the legacy footprint and grid", () => {
    const b=new CityGenerator().generate(42,18,"skyline").buildings.find(b=>!b.isDisplay)!;
    expect(planMoonlitTower({...b,isDisplay:true},mulberry32(42))).toBeNull();
    expect(planMoonlitTower({...b,width:40,height:200},mulberry32(42))).toBeNull();
    expect(planMoonlitTower({...b,width:60,height:98},mulberry32(42))).toBeNull();
    for(const h of [99,154,155,220,300])for(const w of [41,45,68,89]){
      const p=planMoonlitTower({...b,width:w,height:h},mulberry32(42))!;
      expect(p.spec.width).toBeGreaterThanOrEqual(41);
      expect(p.spec.height).toBeGreaterThanOrEqual(85);
      expect(p.spec.height+p.roof.rise).toBeLessThanOrEqual(h);
      expect(p.x+p.spec.width).toBeLessThanOrEqual(b.x+w);
      expect(p.span).toEqual({x:b.x,width:w});
    }
  });

  it("leaves more sky between distant towers in both tiers at all four ratios", () => {
    const art=ART_DIRECTION["moonlit-city"];
    for(const aspect of [16/9,9/16,1,4/5])for(const seed of [42,172,20261129]){
      const plan=planDistantSkyline(seed,aspect,art);
      const control=planDistantSkyline(seed,aspect,{...art,skylineFill:undefined});
      expect(plan).toEqual(planDistantSkyline(seed,aspect,art));
      expect(plan.length).toBe(control.length);
      for(const tier of [0,1]){
        const rows=plan.filter(b=>b.tier===tier);
        const sum=rows.reduce((n,b)=>n+b.width,0);
        expect(sum).toBeLessThan(control.filter(b=>b.tier===tier).reduce((n,b)=>n+b.width,0)*0.60);
        for(let i=1;i<rows.length;i++)expect(rows[i]!.x).toBeGreaterThan(rows[i-1]!.x+rows[i-1]!.width);
      }
    }
  });

  it("draws all three actual roof silhouettes inside the plot and above the facade", () => {
    for(const kind of ["needle","chamfer","terrace"] as const){
      const canvas=createCanvas(128,128),ctx=canvas.getContext("2d");
      const roof:MoonlitRoof={kind,rise:20};
      paintMoonlitRoof(ctx as unknown as CanvasRenderingContext2D,24,80,80,1,roof,"#39465a","#111c29");
      const data=ctx.getImageData(0,0,128,128).data;
      let inside=0,outside=0;
      for(let y=0;y<128;y++)for(let x=0;x<128;x++){
        if(!data[(y*128+x)*4+3])continue;
        if(x>=24&&x<104&&y>=60&&y<80)inside++;else outside++;
      }
      expect(inside).toBeGreaterThan(100);
      expect(outside).toBe(0);
    }
  });

  it("does not draw vertical piers over any window even with the one-pixel minimum pane width", () => {
    for(const sx of [.05,.1,.2,.3,.5,1,1.5,2,4])for(const cols of [4,6,16,48,90]){
      const w=(5+cols*10)*sx,h=300;
      const rects:number[][]=[];
      const ctx={fillRect(...args:number[]){rects.push(args);}};
      paintMoonlitPiers(ctx as unknown as CanvasRenderingContext2D,0,0,w,h,sx,1,4,cols,7,3);
      expect(rects.length).toBeGreaterThan(0);
      for(const rect of rects){
        const [x,y,rw,rh]=rect as [number,number,number,number];
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x+rw).toBeLessThanOrEqual(w+1e-9);
        expect(y+rh).toBeLessThanOrEqual(h+1e-9);
        if(y+rh<=5)continue;
        for(let i=0;i<cols;i++){
          const wx=(4+i*10)*sx,ww=Math.max(1,7*sx);
          expect(x+rw<=wx||x>=wx+ww).toBe(true);
        }
      }
    }
  });
});
