import { describe, expect, it } from "vitest";
import { CityGenerator } from "../../src/engine/city/city";
import { reflectionSources } from "../../src/engine/renderer/gl/glFacades";
import { boatFrameAt, hash01 } from "../../src/engine/renderer/gl/glLife";

const seed = 20261129;

describe("U20c atmospheric lighting", () => {
  it("mirrors only an adjacent ordinary facade and never crosses the letter", () => {
    const city = new CityGenerator().generate(seed, 18, "skyline", 24, 16 / 9, { theme: "midnight-gold" });
    const street = [6, 8, 15, 25, 7].map((height, x) => ({
      ...city.buildings[0]!, id: String(x), x, height, isDisplay: x === 3,
    }));
    const sources = reflectionSources(street);
    expect(sources).toEqual(new Map([["0", "1"], ["1", "2"], ["2", "1"]]));
    expect(reflectionSources([...street].reverse())).toEqual(sources);
  });

  it("anchors wake and navigation lights to the same moving waterline in both directions", () => {
    const directions = new Set<number>();
    for (let t = 0; t < 900_000; t += 5000) {
      const frame = boatFrameAt(seed, t, 1280, 720, 560);
      const next = boatFrameAt(seed, t + 100, 1280, 720, 560);
      if (!frame || !next) continue;
      directions.add(frame.dir);
      expect(Math.sign(next.x - frame.x)).toBe(frame.dir);
      expect(frame.lights[0]!.x).toBe(frame.x);
      expect(frame.lights[0]!.y).toBeCloseTo(frame.y - 720 * 0.016 * frame.scale);
      expect(Math.sign(frame.lights[1]!.x - frame.x)).toBe(frame.dir);
      expect(frame.fade).toBeGreaterThanOrEqual(0);
      expect(frame.fade).toBeLessThanOrEqual(1);
    }
    expect(directions).toEqual(new Set([-1, 1]));
  });

  it("fades out at the end of a crossing and stays absent until the next one", () => {
    const end = 70_000 - hash01(seed + 7) * 90_000;
    const sample = (t: number) => boatFrameAt(seed, t, 1280, 720, 560);
    expect(sample(end - 2000)?.fade).toBe(1);
    expect(sample(end - 1)?.fade).toBeLessThan(0.001);
    expect(sample(end + 1)).toBeNull();
    expect(sample(end + 10_000)).toBeNull();
  });

  it("keeps the boat registered when replaying the same moment at double resolution", () => {
    const a = boatFrameAt(seed, 4000, 1280, 720, 560)!;
    const b = boatFrameAt(seed, 4000, 2560, 1440, 1120)!;
    expect(b.x).toBeCloseTo(2 * a.x);
    expect(b.y).toBeCloseTo(2 * a.y);
    expect([b.dir, b.scale, b.fade]).toEqual([a.dir, a.scale, a.fade]);
  });
});
