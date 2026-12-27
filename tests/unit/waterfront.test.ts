import { describe, expect, it } from "vitest";
import { ASPECTS, LAYOUTS, letterShow, quayShow } from "../../experiments/u26f-world-city/show";
import { cityForShow } from "../../src/engine/animation/schedule";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";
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
      // The light receivers use floating point cell coordinates. Their
      // origins and addresses must agree with the corresponding facade.
      const start = world.indices.get(tower.id + ":0:0")!;
      const first = paneRect(world, tower.id + ":0:0")!;
      const x0 = (first.x0 + first.x1) * .5, y0 = (first.y0 + first.y1) * .5;
      let piers = 0, slabs = 0;
      const data = world.instances;
      for (let i = 0; i < world.shoreStart * stride; i += stride) {
        if (data[i + 3] !== 48 || data[i + 14] !== start) continue;
        expect(data.slice(i + 8, i + 14)).toEqual(
          new Float32Array([x0, y0, f.pitchX, f.pitchY, f.cols, f.rows]));
        // The nearest window opening must lie outside this projection.
        const width = data[i + 4]!, height = data[i + 5]!;
        if (width > height) {
          const y = data[i + 1]!, row = Math.round((y0 - y) / f.pitchY);
          expect(Math.abs(y0 - row * f.pitchY - y)).toBeGreaterThan((height + f.paneH) / 2);
          slabs++;
        } else {
          const x = data[i]!, col = Math.max(0, Math.min(f.cols - 1, Math.round((x - x0) / f.pitchX)));
          expect(Math.abs(x0 + col * f.pitchX - x)).toBeGreaterThan((width + f.paneW) / 2);
          piers++;
        }
      }
      expect(piers).toBeGreaterThan(2);
      expect(slabs).toBeGreaterThan(0);
    }
    expect(bottoms).toHaveLength(4);
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThan(1e-6);
  });
  it("keeps the riverside foliage below the writing and behind the street lamps", () => {
    const world = buildWorld(cityForShow(quayShow()), true);
    const data = world.instances;
    let trees = 0, branches = 0;
    for (let i = 0; i < data.length; i += stride) {
      const kind = data[i + 3]!, mid = data[i + 1]!;
      if ((kind !== 8 && kind !== 49) || mid >= podiumHeight) continue;
      expect(mid + data[i + 5]! / 2).toBeLessThan(podiumHeight);
      // Low shrubs grow at the water's edge. Only taller foliage could
      // cover the lamps while their lens flares remain visible.
      if (mid + data[i + 5]! / 2 < 23) continue;
      expect(data[i + 2]! + data[i + 6]! / 2).toBeLessThan(world.lampZ);
      if (kind === 8) trees++;
      else if (data[i + 9] !== 0) branches++;
    }
    expect(trees).toBeGreaterThan(0);
    expect(branches).toBeGreaterThan(0);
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
