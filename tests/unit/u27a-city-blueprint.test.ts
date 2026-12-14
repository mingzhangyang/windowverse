import { describe, expect, it } from "vitest";
import { framingForAspect, limitCityCamera } from "../../src/engine/city/cityBlueprint";
import { cityFromBlueprint } from "../../src/engine/city/cityFromBlueprint";
import { MIDNIGHT_GOLD_V1 as gold } from "../../src/engine/city/midnightGoldBlueprint";
import { displayFacades } from "../../src/engine/city/displayFacade";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { buildStrip, scrollPlacements } from "../../src/engine/mapping/scroll";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { getTheme } from "../../src/engine/themes/themes";

const shots = [
  [16 / 9, "landscape", 4], [1, "square", 3], [9 / 16, "portrait", 2], [4 / 5, "portrait", 2],
] as const;
const options = { seed: 20261129, matrixSize: 24, aspect: 1 };

describe("U27a · authored city", () => {
  it.each(shots)("projects aspect %f as %s", (aspect, framing, count) => {
    const baseBand = getTheme(gold.theme).water.band;
    const result = cityFromBlueprint(gold, { ...options, aspect });
    const { city, theme, composition } = result;
    expect(result.framing).toBe(framing);
    expect(displayFacades(city)).toHaveLength(count);
    const geom = computeSceneGeometry(city, aspect * 1080, 1080, theme);
    expect(geom.horizon).toBeCloseTo(composition.horizon * 1080);
    expect(getTheme(gold.theme).water.band).toBe(baseBand);
    expect(geom.buildingRects.size).toBe(composition.skyline.length);
    for (const plot of composition.skyline) {
      const rect = geom.buildingRects.get(plot.id)!;
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.w).toBeLessThanOrEqual(Math.round(aspect * 1080));
      expect(rect.top).toBeGreaterThan(0);
    }
    const limits = composition.camera;
    expect(limitCityCamera(composition, { zoom: 5, panX: -1, panY: 1 })).toEqual({
      zoom: limits.maxZoom, panX: -limits.maxPanX, panY: limits.maxPanY,
    });
  });

  it("keeps the skyline and every grid fixed across seeds, with reproducible local lighting", () => {
    const make = (seed: number) => cityFromBlueprint(gold, { ...options, seed }).city.buildings;
    const a = make(1), b = make(2);
    const structure = (bs: typeof a) => bs.map(({ windows, ...rest }) => rest);
    expect(structure(a)).toEqual(structure(b));
    const lights = (bs: typeof a) => bs.map(t => t.windows.map(w => w.baseBrightness));
    expect(lights(a)).toEqual(lights(make(1)));
    expect(lights(a)).not.toEqual(lights(b));
  });

  it.each([8, 16, 24, 32, 48])("aligns whole glyphs and scrolling rows at %i", matrixSize => {
    for (const [aspect, , count] of shots) {
      const { city, composition } = cityFromBlueprint(gold, { ...options, matrixSize, aspect });
      const towers = displayFacades(city);
      const ids = composition.skyline.filter(p => p.role === "display").map(p => p.id);
      expect(towers.map(t => t.id)).toEqual(ids);
      expect(city.buildings.map(b => b.height)).toEqual(composition.skyline.map(p => p.height));
      const glyph = Array.from({ length: matrixSize }, () => Array(matrixSize).fill(1));
      const mapped = new FacadeMapper().map(city, Array(count).fill(glyph));
      expect(mapped.fallback).toBe("none");
      expect(mapped.placements).toHaveLength(count * matrixSize ** 2);
      // Two small glyphs can share a tower. Each glyph must stay on one facade.
      for (let i = 0; i < count; i++) {
        const cells = mapped.placements.slice(i * matrixSize ** 2, (i + 1) * matrixSize ** 2);
        expect(ids).toContain(cells[0]!.buildingId);
        expect(new Set(cells.map(p => p.buildingId)).size).toBe(1);
      }

      const row = buildStrip([[[1, 1]]], 0, "rtl");
      let boundary = 0;
      for (const [i, left] of towers.slice(0, -1).entries()) {
        const right = towers[i + 1]!;
        boundary += left.windowCols;
        const pair = scrollPlacements(city, row, boundary - 1, "rtl").placements;
        expect(pair.map(p => p.buildingId)).toEqual([left.id, right.id]);
        const y = pair.map((p, j) => {
          const b = j === 0 ? left : right;
          return b.height - b.windows[p.row * b.windowCols + p.col]!.y;
        });
        expect(y[0]).toBeCloseTo(y[1]!);
      }
    }
  });

  it("rejects inconsistent authoring instead of moving the skyline to fit", () => {
    const square = gold.compositions.square;
    const edit = (index: number, changes: { x?: number; width?: number; height?: number; id?: string }) => {
      const skyline = square.skyline.map((p, i) => i === index ? { ...p, ...changes } : p);
      return cityFromBlueprint({
        ...gold, compositions: { ...gold.compositions, square: { ...square, skyline } },
      }, options);
    };
    expect(() => edit(1, { id: "west" })).toThrow(/Invalid skyline/);
    expect(() => edit(1, { x: 10 })).toThrow(/Invalid skyline/);
    expect(() => edit(1, { height: 535 })).toThrow(/Roof/);
    expect(() => edit(2, { width: 90 })).toThrow(/Grid/);
    expect(() => edit(3, { height: 395 })).toThrow(/Misaligned/);
    expect(() => framingForAspect(NaN)).toThrow(RangeError);
  });
});
