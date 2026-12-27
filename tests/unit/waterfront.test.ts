import { describe, expect, it } from "vitest";
import { ASPECTS, LAYOUTS, letterShow, quayShow } from "../../experiments/u26f-world-city/show";
import { cityForShow } from "../../src/engine/animation/schedule";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { buildWorld, paneRect, worldConfig } from "../../src/engine/renderer/world/world";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { ferryOffsetAt, podiumHeight } from "../../src/engine/renderer/world/waterfront";

describe("residential waterfront", () => {
  it.each([16, 24, 32, 48])("keeps the original %i grid above the podium", size => {
    const cfg = quayShow();
    cfg.typography.matrixSize = size;
    cfg.city.textFit = "1";
    const city = cityForShow(cfg);
    const world = buildWorld(city, true);
    expect(world.waterfront).toBe(true);
    expect(world.indices).toEqual(buildWorld(city).indices);
    const bottoms = [];
    for (const tower of city.buildings.filter(b => b.isDisplay)) {
      const f = world.facades.get(tower.id)!;
      expect(f.pitchY / f.pitchX).toBeCloseTo(1.02, 2);
      expect(f.ox).toBeGreaterThan(3);
      const last = paneRect(world, tower.id + ":" + (f.rows - 1) + ":0")!;
      expect(last.y0).toBeGreaterThan(podiumHeight + 1);
      bottoms.push(last.y0);
    }
    expect(bottoms).toHaveLength(4);
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThan(1e-6);
  });
  it("centres all four glyphs and keeps their projected bounds in frame", async () => {
    const e = new CityLightEngineImpl(undefined, true);
    try {
      await e.load(worldConfig(letterShow()));
      const world = buildWorld(e.city!, true);
      const track = createTrack(world, scriptFrom(e));
      expect(track.centre).toBe(world.cx);
      for (const aspect of Object.values(ASPECTS)) {
        const b = track.extent(aspect)!;
        expect(Math.min(b.top, b.left, 1 - b.right, 1 - b.bottom)).toBeGreaterThan(0);
      }
      const wide = track.extent(16 / 9)!;
      expect(wide.right - wide.left).toBeGreaterThan(.64);
      expect(wide.bottom).toBeLessThan(.61);
    } finally { e.destroy(); }
  });
  it("reconstructs the same scene and boat position after a seek", () => {
    const city = cityForShow(quayShow());
    expect(buildWorld(city, true).instances).toEqual(buildWorld(city, true).instances);
    const offset = ferryOffsetAt(17000);
    expect(offset).toBe(-102);
    expect(ferryOffsetAt(0)).toBe(0);
    expect(ferryOffsetAt(17000)).toBe(offset);
  });
  it("leaves the other blueprints unchanged", () => {
    for (const layout of Object.values(LAYOUTS)) {
      if (layout === LAYOUTS.gold) continue;
      const city = cityForShow(letterShow("16:9", false, layout));
      expect(buildWorld(city, true).instances).toEqual(buildWorld(city).instances);
    }
  });
});
