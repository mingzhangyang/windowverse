import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { planStarrySky, planCypress, drawStarPulse, paintSpire } from "../../src/engine/renderer/starryNight";
import { getTheme } from "../../src/engine/themes/themes";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";

describe("Starry Night (星月夜)", () => {
  it("is a complete theme that validates and survives a share link", async () => {
    const theme = getTheme("starry-night");
    expect(theme.id).toBe("starry-night");
    expect(theme.nameZh).toBe("星月夜");
    const cfg = { ...createDefaultShowConfig(), theme: "starry-night" as const };
    expect(validateShowConfig(cfg).ok).toBe(true);
    expect((await decodeShowConfig(await encodeShowConfig(cfg))).theme).toBe("starry-night");
  });

  it("plans a seeded sky whose stars keep apart and stay in the sky", () => {
    for (const [W, H] of [[1280, 720], [720, 1280], [384, 384]] as const) {
      const horizon = H * 0.76;
      const a = planStarrySky(42, W, H, horizon);
      expect(planStarrySky(42, W, H, horizon)).toEqual(a);
      expect(a.stars.length).toBeGreaterThanOrEqual(3);
      expect(a.stars.length).toBeLessThanOrEqual(12);
      for (const s of a.stars) {
        expect(s.y).toBeLessThan(horizon);
        expect(Math.hypot(s.x - a.moon.x, s.y - a.moon.y)).toBeGreaterThan(a.moon.r * 3);
        for (const t of a.stars) if (t !== s) expect(Math.hypot(s.x - t.x, s.y - t.y)).toBeGreaterThan((s.r + t.r) * 2.5);
      }
    }
    // a narrow sky holds fewer stars than a wide one
    expect(planStarrySky(42, 720, 1280, 970).stars.length).toBeLessThan(planStarrySky(42, 1280, 720, 547).stars.length);
  });

  it("stands the cypress beside the message, or not at all", () => {
    const c = planCypress(42, 1280, 720, 690, { min: 400, max: 880 })!;
    expect(c).not.toBeNull();
    expect(c.x < c.clear.min || c.x > c.clear.max).toBe(true);
    expect(planCypress(42, 1280, 720, 690, { min: 10, max: 1270 })).toBeNull();
  });

  it("pulses the stars deterministically in time", () => {
    const sky = planStarrySky(7, 320, 180, 140);
    const at = (t: number) => {
      const c = createCanvas(320, 180);
      drawStarPulse(c.getContext("2d"), sky, t);
      return [...c.getContext("2d").getImageData(0, 0, 320, 180).data];
    };
    expect(at(2500)).toEqual(at(2500));
    expect(at(0)).not.toEqual(at(1200));
  });

  it("never raises the spire over a tower that carries the message", () => {
    const rects = new Map([
      ["d", { x: 100, top: 100, w: 80, h: 300 }],
      ["n1", { x: 150, top: 300, w: 40, h: 100 }], // overlaps the display tower
      ["n2", { x: 300, top: 320, w: 30, h: 80 }],
    ]);
    const bs = [{ id: "d", isDisplay: true }, { id: "n1", isDisplay: false }, { id: "n2", isDisplay: false }];
    const c = createCanvas(400, 400);
    const ctx = c.getContext("2d");
    paintSpire(ctx, bs, rects, 400, 400);
    const d = ctx.getImageData(0, 0, 400, 400).data;
    let inDisplay = 0, overN2 = 0;
    for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) {
      if (!d[(y * 400 + x) * 4 + 3]) continue;
      if (x >= 100 && x < 180) inDisplay++;
      if (x >= 300 && x < 330 && y < 320) overN2++;
    }
    expect(inDisplay).toBe(0);
    expect(overN2).toBeGreaterThan(0);
  });
});
