// U26h: the background city, in every city that has one.
import { describe, expect, it } from "vitest";
import { addDistrict, BLOCK_X, BLOCK_Z, type DistrictPlan } from "../../src/engine/renderer/world/district";
import { solidFS, shoreFS } from "../../src/engine/renderer/world/shaders";
import { stride } from "../../src/engine/renderer/world/world";

const base: DistrictPlan = { quarter: "highrise", left: 0, right: 1297, back: -155, textLeft: 348, textRight: 936, textTop: 448 };
function build(plan: DistrictPlan) {
  const batch: number[] = [];
  addDistrict(batch, plan);
  const parts: number[][] = [];
  for (let i = 0; i < batch.length; i += stride) parts.push(batch.slice(i, i + stride));
  return { batch, parts };
}

describe("U26h district", () => {
  it.each(["highrise", "gabled", "docks"] as const)("%s: finite, repeatable and bounded", (quarter) => {
    const { batch, parts } = build({ ...base, quarter });
    expect(batch.length % stride).toBe(0);
    expect(batch.every(Number.isFinite)).toBe(true);
    expect(build({ ...base, quarter }).batch).toEqual(batch);
    expect(parts.length).toBeGreaterThan(quarter === "docks" ? 500 : 1500);
    expect(parts.length).toBeLessThan(3500);
    for (const p of parts) expect(Math.min(p[4]!, p[5]!, p[6]!)).toBeGreaterThan(0);
  });

  it("leaves the blueprint's ground free and keeps buildings off the roads", () => {
    for (const [x, , z, kind, w, , d] of build(base).parts as [number, number, number, number, number, number, number][]) {
      if (kind !== 5) continue;
      const inside = x + w / 2 > base.left && x - w / 2 < base.right;
      if (inside) expect(z + d / 2).toBeLessThan(base.back);
      expect(z + d / 2).toBeLessThanOrEqual(0);
      if (z < -60) {
        // Roads run half a block off the grid multiples (streetShaders.ts).
        const off = (v: number, size: number) => Math.abs(v / size - Math.round(v / size)) * size;
        expect(off(x, BLOCK_X) + w / 2).toBeLessThan(BLOCK_X / 2 - 9);
        expect(off(z, BLOCK_Z) + d / 2).toBeLessThan(BLOCK_Z / 2 - 9);
      }
    }
  });

  it("stays below the message towers as the fixed camera sees them", () => {
    const cx = (base.left + base.right) / 2;
    for (const p of build(base).parts) {
      if (p[3] !== 5 || p[4] === 1.6) continue;
      const k = (1160 - p[2]!) / 1160, seen = cx + (p[0]! - cx) / k;
      const top = 120 + (p[1]! + p[5]! / 2 - 120) / k;
      if (seen > base.textLeft && seen < base.textRight) expect(top).toBeLessThan(base.textTop * .6);
    }
  });

  it("only the city program carries the district material", () => {
    expect(solidFS).toContain("if(kind==5){");
    expect(shoreFS).toContain("#define SHORE");
  });
});
