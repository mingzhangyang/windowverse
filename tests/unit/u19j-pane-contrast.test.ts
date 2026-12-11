import { describe, expect, it } from "vitest";
import { messagePanePairs, paneContrast, type PanePair } from "../e2e/paneContrast";

function fixture() {
  const w = 600, h = 1, d = new Uint8ClampedArray(w * h * 4);
  const set = (x: number, value: number) => d.set([value, value, value, 255], x * 4);
  const pairs: PanePair[] = Array.from({ length: 100 }, (_, i) => ({
    left: { x: 6 * i, y: 0 }, gap: { x: 6 * i + 2, y: 0 }, right: { x: 6 * i + 4, y: 0 },
  }));
  for (const p of pairs) { set(p.left.x, 230); set(p.gap.x, 100); set(p.right.x, 230); }
  return { im: { w, h, d }, set, pairs };
}

describe("U19j geometry-pinned message contrast", () => {
  it("counts washed-out gaps instead of shrinking the sample to one good pair", () => {
    const { im, set, pairs } = fixture();
    expect(paneContrast(im, pairs)).toMatchObject({ count: 100, coverage: 1 });
    expect(paneContrast(im, pairs).mean).toBeCloseTo(130 / 255);
    for (const p of pairs.slice(1)) set(p.gap.x, 220);
    const result = paneContrast(im, pairs);
    expect(result.count).toBe(100);
    expect(result.coverage).toBe(0.01);
    expect(result.mean).toBeCloseTo((130 + 99 * 10) / 25500);
  });

  it("penalizes dim or missing panes, invalid geometry and empty samples", () => {
    const { im, set, pairs } = fixture();
    for (const p of pairs.slice(1)) set(p.right.x, 120);
    expect(paneContrast(im, pairs).coverage).toBe(0.01);
    expect(paneContrast(im, pairs).mean).toBeCloseTo(130 / 25500);
    expect(paneContrast(im, [null, { ...pairs[0]!, gap: { x: -1, y: 0 } }])).toEqual({ mean: 0, coverage: 0, count: 2 });
    expect(paneContrast(im, [])).toEqual({ mean: 0, coverage: 0, count: 0 });
  });

  it("uses only strong adjacent authored panes on the same facade", () => {
    const placements = [
      { buildingId: "a", row: 0, col: 0, brightness: 1 },
      { buildingId: "a", row: 0, col: 1, brightness: 1 },
      { buildingId: "a", row: 0, col: 2, brightness: 0.2 },
      { buildingId: "b", row: 0, col: 0, brightness: 1 },
    ];
    const rects = new Map([
      ["a:0:0", { x: 2, y: 4, w: 4, h: 4 }], ["a:0:1", { x: 8, y: 4, w: 4, h: 4 }],
      ["a:0:2", { x: 14, y: 4, w: 4, h: 4 }], ["b:0:0", { x: 20, y: 4, w: 4, h: 4 }],
      ["a:0:3", { x: 20, y: 4, w: 4, h: 4 }], // ordinary room, not authored
    ]);
    expect(messagePanePairs(placements, rects)).toEqual([{ left: { x: 4, y: 6 }, gap: { x: 7, y: 6 }, right: { x: 10, y: 6 } }]);
    rects.delete("a:0:1");
    expect(messagePanePairs(placements, rects)).toEqual([null]);
  });
});
