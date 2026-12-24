import { describe, expect, it } from "vitest";
import { fitSky } from "../../src/engine/renderer/world/sparks";

// A word that blooms above the roofs is planned over the wide city and must
// fit the sky each frame shape shows (world units, y up from the ground).
describe("firework words in the world city's sky", () => {
  const word = { minX: 300, maxX: 900, minY: 520, maxY: 600 };
  const edges = (view: { x: number; half: number; top: number }) => {
    const f = fitSky(word, view), w = (word.maxX - word.minX) * f.scale / 2, h = (word.maxY - word.minY) * f.scale / 2;
    return { ...f, left: f.toX - w, right: f.toX + w, bottom: f.toY - h, top: f.toY + h };
  };

  it("keeps its planned size and height where there is room, centred in the frame", () => {
    expect(edges({ x: 640, half: 800, top: 900 })).toMatchObject({ scale: 1, toX: 640, toY: 560 });
  });

  it("shrinks into a narrow frame and comes down from a low top edge, whole", () => {
    for (const view of [{ x: 600, half: 180, top: 900 }, { x: 600, half: 800, top: 560 }, { x: 420, half: 120, top: 300 }]) {
      const e = edges(view);
      expect(e.scale).toBeLessThanOrEqual(1);
      expect(e.left).toBeGreaterThan(view.x - view.half);
      expect(e.right).toBeLessThan(view.x + view.half);
      expect(e.top).toBeLessThan(view.top);
      expect(e.bottom).toBeGreaterThan(0);
    }
  });
});
