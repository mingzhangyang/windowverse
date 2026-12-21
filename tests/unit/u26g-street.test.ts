// U26g: street life and the near promenade, in every admitted city.
import { describe, expect, it } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { SHORE_TOP } from "../../src/engine/renderer/world/track";
import { NEAR_SPACING } from "../../src/engine/renderer/world/street";
import { finish, reduce, sky, solidFS } from "../../src/engine/renderer/world/shaders";
import { buildWorld, nearBankZ, stride, worldConfig } from "../../src/engine/renderer/world/world";
import { LAYOUTS, quayShow, type LayoutKey } from "../../experiments/u26f-world-city/show";

async function build(key: LayoutKey) {
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(quayShow("16:9", 0, LAYOUTS[key])));
  const world = buildWorld(engine.city!);
  engine.destroy();
  const parts: number[][] = [];
  for (let i = 0; i < world.instances.length; i += stride) parts.push([...world.instances.slice(i, i + stride)]);
  return { world, parts, of: (kind: number) => parts.filter((p) => p[3] === kind) };
}

describe("U26g street life", () => {
  it.each(["gold", "winter", "harbor", "neon", "moon"] as const)("%s: cars keep to the quay, in front of the towers", async (key) => {
    const { world, of } = await build(key);
    const cars = of(50);
    expect(cars.length).toBeGreaterThan(10);
    for (const c of cars) {
      const [x, y, z, , , h, d] = c as [number, number, number, number, number, number, number];
      expect(x).toBeCloseTo(world.cx, 2);
      expect(y - h / 2).toBeGreaterThanOrEqual(0);
      expect(z - d / 2).toBeGreaterThan(world.plane);
      expect(z + d / 2).toBeLessThan(0);
      // Speed, lane and starting offset: the shader wraps the car in its lane.
      expect(Math.abs(c[12]!)).toBeGreaterThan(20);
      expect(c[14]!).toBeGreaterThanOrEqual(0);
      expect(c[14]!).toBeLessThanOrEqual(c[13]!);
    }
  });

  it.each(["gold", "neon", "moon"] as const)("%s: the promenade stays below the readable region, a pool under every lantern", async (key) => {
    const { world, parts, of } = await build(key);
    const near = parts.filter((p) => p[2]! >= nearBankZ - 5 && p[3] !== 6 && p[3] !== 11);
    expect(near.length).toBeGreaterThan(100);
    for (const p of near) expect(p[1]! + p[5]! / 2).toBeLessThanOrEqual(SHORE_TOP);
    // promenade (streetShaders.ts) centres its pools at mod(x - cx, 58) = 29.
    const lanterns = of(51);
    expect(lanterns.length).toBe(18);
    for (const l of lanterns) {
      const at = (((l[0]! - world.cx) % NEAR_SPACING) + NEAR_SPACING) % NEAR_SPACING;
      expect(at).toBeCloseTo(NEAR_SPACING / 2, 2);
    }
  });

  it("noir stays empty", async () => {
    const { parts } = await build("noir");
    expect(parts.some((p) => p[3]! >= 50)).toBe(false);
  });

  it("sky, haze, glazing and river share one definition of air", () => {
    for (const src of [sky, solidFS, finish]) {
      expect(src.match(/vec3 air\(vec3 dir\)/g)).toHaveLength(1);
      expect(src.match(/\bair\(/g)!.length).toBeGreaterThan(0);
    }
    // Every stored or shown colour is dithered, or gradients band in 8 bits.
    for (const src of [sky, solidFS, reduce, finish]) expect(src).toMatch(/dither\(\)[^;]*;\s*\}`?$|\+dither\(\)/);
  });
});
