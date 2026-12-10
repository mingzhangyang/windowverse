import { describe, expect, it } from "vitest";
import { CityGenerator, LAYOUT_MODES, mulberry32 } from "../../src/engine/city/city";
import { planLayout } from "../../src/engine/city/layoutPlan";
import { fitDisplayBounds, planWindowGrid, PITCH_Y } from "../../src/engine/city/windowGrid";
import { displayFacades, type FacadeCity } from "../../src/engine/city/displayFacade";
import { FacadeMapper, mapWord } from "../../src/engine/mapping/mapper";
import { facadeColumns, widestDisplayBuilding, buildStrip, scrollPlacements } from "../../src/engine/mapping/scroll";
import { alignedRowStarts } from "../../src/engine/mapping/rows";

describe("U13a architecture boundary", () => {
  it("preserves the ordered, seeded layout and display roles", () => {
    for (const layout of LAYOUT_MODES) for (const seed of [42,172,20261129]) {
      const a=planLayout(mulberry32(seed),18,layout);
      expect(planLayout(mulberry32(seed),18,layout)).toEqual(a);
      expect(a.some(b=>b.isDisplay)).toBe(true);
      expect(a.some(b=>!b.isDisplay)).toBe(true);
      for(const b of a)expect(b.isDisplay).toBe(b.stratum==="display");
    }
  });
  it("only display specs must grow/snap to the glyph grid", () => {
    const fit=fitDisplayBounds(40,90,32,24);
    const g=planWindowGrid(fit.width,fit.height,true);
    expect(g.cols).toBeGreaterThanOrEqual(32);
    expect(g.rows).toBeGreaterThanOrEqual(24);
    expect((g.height-6)%PITCH_Y).toBe(0);
    expect(planWindowGrid(40,91,false).height).toBe(91);
    for(const layout of LAYOUT_MODES)for(const seed of [42,172,20261129])for(const ratio of [16/9,9/16,1,4/5]){
      const city=new CityGenerator().generate(seed,18,layout,24,ratio,{minDisplayCols:32});
      const displays=displayFacades(city);
      expect(displays.length).toBeGreaterThan(0);
      for(const b of displays){
        expect(b.windowRows).toBeGreaterThanOrEqual(24);
        expect(b.windowCols).toBeGreaterThanOrEqual(32);
        expect(b.windows.every(w=>w.isDisplayCandidate)).toBe(true);
        expect(b.windows.every(w=>w.x+w.width<=b.width&&w.y+w.height<=b.height)).toBe(true);
      }
      for(const b of city.buildings.filter(b=>!b.isDisplay))expect(b.windows.every(w=>!w.isDisplayCandidate)).toBe(true);
      const starts=alignedRowStarts(displays,24);
      const worldRows=displays.map(b=>Math.round((b.height-b.windows[starts.get(b.id)!*b.windowCols]!.y)*1e6)/1e6);
      expect(new Set(worldRows).size).toBe(1);
    }
  });
  it("static, word and scroll mapping accept only facade data and ignore decorative capacity", () => {
    const city=new CityGenerator().generate(42,18,"continuous-group",16,16/9,{minDisplayCols:32});
    const bare:FacadeCity={buildings:city.buildings.map(({id,isDisplay,height,windowRows,windowCols,windowHeight,windowGapY})=>({id,isDisplay,height,windowRows,windowCols,windowHeight,windowGapY}))};
    const enlarged:FacadeCity={buildings:bare.buildings.map(b=>b.isDisplay?b:{...b,windowCols:999,windowRows:999,height:999})};
    const matrix=Array.from({length:16},()=>Array<number>(8).fill(1));
    const strip=buildStrip([matrix,matrix],2,"rtl");
    const mapper=new FacadeMapper();
    const checks=(c:FacadeCity)=>[mapper.map(c,[matrix]),mapWord(c,[matrix,matrix]),scrollPlacements(c,strip,2,"rtl"),scrollPlacements(c,buildStrip([matrix,matrix],2,"ttb"),1,"ttb")];
    expect(checks(bare)).toEqual(checks(city));
    expect(checks(enlarged)).toEqual(checks(bare));
    expect(facadeColumns(bare).totalCols).toBe(facadeColumns(enlarged).totalCols);
    expect(widestDisplayBuilding(enlarged)?.id).toBe(widestDisplayBuilding(bare)?.id);
    const ids=new Set(displayFacades(city).map(b=>b.id));
    for(const result of checks(bare)){
      expect(result.placements.length).toBeGreaterThan(0);
      expect(result.placements.every(p=>ids.has(p.buildingId))).toBe(true);
    }
  });
});
