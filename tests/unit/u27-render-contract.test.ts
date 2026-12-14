import { describe, expect, it } from "vitest";
import { cityGeometrySeed } from "../../src/engine/city/city";
import { cityFromBlueprint } from "../../src/engine/city/cityFromBlueprint";
import { MIDNIGHT_GOLD_V1 as gold } from "../../src/engine/city/midnightGoldBlueprint";
import { planForeground } from "../../src/engine/renderer/foreground";
import { Facade, planFacades } from "../../src/engine/renderer/gl/glFacades";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { resolveFacadeStyle } from "../../src/engine/themes/facadeDirection";
import { paintDecoFacade } from "../../src/engine/renderer/decoArchitecturePainter";

const aspects = [16 / 9, 1, 9 / 16, 4 / 5];
const make = (seed: number, aspect: number) => cityFromBlueprint(gold, { seed, aspect, matrixSize: 24 });

describe("U27 blueprint render contract", () => {
  it.each(aspects)("honors the authored finish in both backends at aspect %f", aspect => {
    const { city, theme } = make(1, aspect);
    const crown = city.buildings.find(b => b.id === "crown")!;
    const quay = city.buildings.find(b => b.id === "east")!;
    const tower = city.buildings.find(b => b.isDisplay)!;
    expect(resolveFacadeStyle(city, crown, theme.id)).toEqual({ material: "metal", decoTreatment: "bands" });
    expect(resolveFacadeStyle(city, quay, theme.id)).toEqual({ material: "concrete", decoTreatment: "none" });
    expect(resolveFacadeStyle(city, tower, theme.id)).toEqual({ material: "glass", decoTreatment: "none" });
    const plan = planFacades(city.buildings, theme.id, cityGeometrySeed(city), !!city.blueprint);
    expect(plan.get(crown.id)).toBe(Facade.banded);
    expect(plan.get(quay.id)).toBe(Facade.plain);
    expect(plan.get(tower.id)).toBe(Facade.display);
    const legacy = { ...city, blueprint: undefined };
    expect(resolveFacadeStyle(legacy, crown, theme.id)).toEqual({ material: "concrete", decoTreatment: "full" });
    expect(planFacades(legacy.buildings, theme.id, legacy.seed)).not.toEqual(plan);
  });

  it("paints horizontal Deco bands without vertical pilasters for authored banded plots", () => {
    const rects: number[][] = [];
    const ctx = { fillRect: (...args: number[]) => rects.push(args) } as unknown as CanvasRenderingContext2D;
    const grid = { firstX: 5, firstY: 5, cols: 12, rows: 12, winW: 4, winH: 5, gapX: 4, gapY: 4 };
    paintDecoFacade(ctx, 0, 0, 110, 116, 2, 2, grid, true);
    expect(rects.length).toBeGreaterThan(0);
    expect(rects.every(r => r[2] === 110)).toBe(true);
    rects.length = 0;
    paintDecoFacade(ctx, 0, 0, 110, 116, 2, 2, grid);
    expect(rects.some(r => r[3] === 116 && r[2]! < 110)).toBe(true);
  });

  it.each(aspects)("keeps the distant skyline and near shore fixed at aspect %f", aspect => {
    const plan = (seed: number) => {
      const { city, theme } = make(seed, aspect);
      const W = Math.round(aspect * 1080), H = 1080;
      const geom = computeSceneGeometry(city, W, H, theme);
      const rects = city.buildings.filter(b => b.isDisplay).map(b => geom.buildingRects.get(b.id)!);
      const span = { min: Math.min(...rects.map(r => r.x)), max: Math.max(...rects.map(r => r.x + r.w)) };
      const geometrySeed = cityGeometrySeed(city);
      return {
        geometrySeed,
        far: planDistantSkyline(geometrySeed, W / H, ART_DIRECTION[theme.id]),
        near: planForeground(geometrySeed, [], W, H, span, theme.silhouette || geom.compact),
        lights: city.buildings.map(b => b.windows.map(w => w.baseBrightness)),
      };
    };
    const a = plan(1), b = plan(2);
    expect(a.far.length).toBeGreaterThan(0);
    expect(a.near.posts.length).toBeGreaterThan(0);
    expect(a.geometrySeed).toBe(b.geometrySeed);
    expect(a.far).toEqual(b.far);
    expect(a.near).toEqual(b.near);
    expect(a.lights).not.toEqual(b.lights);
    expect(a).toEqual(plan(1));
  });

  it("keys composition geometry by revision and shot, and keeps legacy seed semantics", () => {
    const { city } = make(41, 1);
    expect(cityGeometrySeed({ seed: 41 })).toBe(41);
    expect(cityGeometrySeed({ seed: 42 })).toBe(42);
    expect(new Set(aspects.map(aspect => cityGeometrySeed(make(41, aspect).city))).size).toBe(4);
    const next = cityFromBlueprint({ ...gold, revision: gold.revision + 1 }, { seed: 41, aspect: 1, matrixSize: 24 });
    expect(cityGeometrySeed(next.city)).not.toBe(cityGeometrySeed(city));
  });
});
