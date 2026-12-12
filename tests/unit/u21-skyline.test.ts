import { describe, expect, it } from "vitest";
import { CityLightEngineImpl, messageClearance } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { widestDisplayBuilding } from "../../src/engine/mapping/scroll";
import { getTheme } from "../../src/engine/themes/themes";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { sculptSkyline } from "../../src/engine/renderer/gl/glSkyline";

describe("WebGL skyline", () => {
  it.each(["whole", "rtl", "ltr", "ttb", "btt"])("keeps the entire %s message path", async direction => {
    const cfg = createDefaultShowConfig();
    cfg.scenes = [{ text: "我想你了" }, { text: "你好" }];
    if (direction === "whole") cfg.playback.mode = "whole";
    else cfg.playback.scrollDirection = direction;
    const engine = new CityLightEngineImpl();
    await engine.load(cfg);
    const city = engine.city!;
    const geom = computeSceneGeometry(city, 1280, 720, getTheme(cfg.theme));
    const original = new Map(geom.winGeom);
    const shapes = sculptSkyline(city, cfg.theme, geom, messageClearance(city, engine.units));
    const heroes = city.buildings.filter(b => b.isDisplay);
    expect(heroes.filter(b => shapes.has(b.id)).length).toBeGreaterThanOrEqual(2);
    expect(geom.winGeom.size).toBeLessThan(original.size);
    for (const unit of engine.units) {
      for (const p of unit.map.placements) {
        const key = `${p.buildingId}:${p.row}:${p.col}`;
        expect(geom.winGeom.get(key)).toEqual(original.get(key));
      }
    }
    if (direction === "ttb" || direction === "btt") {
      const wide = widestDisplayBuilding(city)!;
      expect(shapes.has(wide.id)).toBe(false);
      expect(wide.windows.every(w => geom.winGeom.has(`${wide.id}:${w.row}:${w.col}`))).toBe(true);
    } else if (direction !== "whole") {
      const minRows = Math.min(...heroes.map(b => b.windowRows));
      for (const b of heroes) {
        const start = b.windowRows - minRows + Math.floor((minRows - cfg.typography.matrixSize) / 2);
        expect(b.windows.every(w => w.row < start || geom.winGeom.has(`${b.id}:${w.row}:${w.col}`))).toBe(true);
      }
    }
  });

  it.each(["midnight-gold", "harbor-lights", "winter-letter", "minimal-noir"] as const)(
    "only cuts inside the existing plots and preserves landmarks in %s", async theme => {
      const cfg = createDefaultShowConfig();
      cfg.theme = theme;
      const engine = new CityLightEngineImpl();
      await engine.load(cfg);
      const city = engine.city!;
      const geom = computeSceneGeometry(city, 1280, 720, getTheme(theme));
      const before = structuredClone(geom);
      const plan = sculptSkyline(city, theme, geom, messageClearance(city, engine.units));
      if (theme === "minimal-noir") expect(geom).toEqual(before);
      for (const b of city.buildings) {
        const r = geom.buildingRects.get(b.id)!;
        const old = before.buildingRects.get(b.id)!;
        expect(r.top).toBeGreaterThanOrEqual(old.top);
        expect(r.top + r.h).toBeCloseTo(geom.horizon);
        expect([r.x, r.w]).toEqual([old.x, old.w]);
        if (b.harborRoof || b.winterRoof) {
          expect(r).toEqual(old);
          expect(plan.has(b.id)).toBe(false);
        }
      }
    });
});

it.each([16, 24, 48])("keeps the display grid anchored on portrait stages at matrix %i", async size => {
  const cfg = createDefaultShowConfig();
  cfg.aspectRatio = "9:16";
  cfg.typography.matrixSize = size;
  const engine = new CityLightEngineImpl();
  await engine.load(cfg);
  const city = engine.city!;
  const geom = computeSceneGeometry(city, 540, 960, getTheme(cfg.theme));
  const clear = messageClearance(city, engine.units);
  const plan = sculptSkyline(city, cfg.theme, geom, clear);
  expect(plan.size).toBeGreaterThan(0);
  for (const b of city.buildings.filter(b => b.isDisplay)) {
    const start = clear.get(b.id)!;
    expect(b.windows.every(w => w.row < start || geom.winGeom.has(`${b.id}:${w.row}:${w.col}`))).toBe(true);
    const shape = plan.get(b.id);
    if (shape) {
      const r = geom.buildingRects.get(b.id)!;
      const tiers = shape[2] > r.top ? 2 : 1;
      expect((shape[0] + shape[1]) * tiers).toBeLessThan(r.w * 0.5);
      expect(shape[3]).toBeLessThan(geom.winGeom.get(`${b.id}:${start}:0`)!.y);
    }
  }
});
