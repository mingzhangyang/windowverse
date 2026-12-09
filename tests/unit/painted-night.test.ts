import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { planPaintedTrees, drawFallingLeaves } from "../../src/engine/renderer/paintedNight";
import { getTheme } from "../../src/engine/themes/themes";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";

describe("Painted Night (夜色油画)", () => {
  it("is a complete theme that validates and survives a share link", async () => {
    const theme = getTheme("painted-night");
    expect(theme.id).toBe("painted-night");
    expect(theme.nameZh).toBe("夜色油画");
    const cfg = { ...createDefaultShowConfig(), theme: "painted-night" as const };
    expect(validateShowConfig(cfg).ok).toBe(true);
    expect((await decodeShowConfig(await encodeShowConfig(cfg))).theme).toBe("painted-night");
  });

  it("plans seeded bare trees that stay beside the message", () => {
    const W = 1280, H = 720, shore = 690, keep = { min: 400, max: 880 };
    const a = planPaintedTrees(42, W, H, shore, keep);
    expect(planPaintedTrees(42, W, H, shore, keep)).toEqual(a);
    expect(a.trees.length).toBeGreaterThan(0);
    // Every trunk foot is outside the cleared span (branches are clipped to it when drawn).
    for (const t of a.trees) {
      const foot = t.branches[0]!;
      expect(foot.x0 < a.clear.min || foot.x0 > a.clear.max).toBe(true);
    }
    expect(a.clear.min).toBeLessThan(keep.min);
    expect(a.clear.max).toBeGreaterThan(keep.max);
    // No side space, no trees.
    expect(planPaintedTrees(42, W, H, shore, { min: 0, max: W }).trees).toHaveLength(0);
  });

  it("draws falling leaves deterministically and never inside the text bounds", () => {
    const W = 640, H = 360;
    const render = (t: number, avoid: { minX: number; maxX: number; minY: number; maxY: number } | null) => {
      const c = createCanvas(W, H);
      drawFallingLeaves(c.getContext("2d"), 7, W, H, t, avoid);
      return c.getContext("2d").getImageData(0, 0, W, H).data;
    };
    expect([...render(5000, null)]).toEqual([...render(5000, null)]);
    const avoid = { minX: 200, maxX: 440, minY: 80, maxY: 280 };
    let painted = 0;
    for (const t of [0, 1300, 5000, 12000]) {
      const d = render(t, avoid);
      for (let y = avoid.minY; y < avoid.maxY; y++) for (let x = avoid.minX; x < avoid.maxX; x++) {
        expect(d[(y * W + x) * 4 + 3]).toBe(0);
      }
      for (let i = 3; i < d.length; i += 4) if (d[i]) painted++;
    }
    expect(painted).toBeGreaterThan(0);
  });

  it("keeps whole leaves, not just their centres, out of the text bounds at 4K", () => {
    // Leaf radius grows with H, so a fixed centre margin let a leaf's edge
    // cross into the message at high resolution (review of PR #50).
    const W = 3840, H = 2160;
    const avoid = { minX: 960, maxX: 2880, minY: 540, maxY: 1404 };
    for (const [seed, t] of [[21, 10700], [7, 0], [3, 4200], [99, 23000]] as const) {
      const c = createCanvas(W, H);
      drawFallingLeaves(c.getContext("2d"), seed, W, H, t, avoid);
      const d = c.getContext("2d").getImageData(avoid.minX, avoid.minY, avoid.maxX - avoid.minX, avoid.maxY - avoid.minY).data;
      let inside = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) inside++;
      expect(inside, `seed ${seed} t ${t}`).toBe(0);
    }
  });
});
