import { describe, expect, it } from "vitest";
import { COVER_PIXEL_BUDGET, coverCanvasSize } from "../../src/app/player";
import { fitCanvasSize, MAX_CANVAS_PIXELS } from "../../src/engine/renderer/renderer";

// The editor landing scales the 16:9 stage up by a CSS transform to cover the
// window. Its backing store must follow the displayed size, or the browser
// stretches the bitmap (1.11× on 16:10 desktops, 3.85× on a portrait phone).
describe("landing stage backing store", () => {
  const density = (cssW: number, scale: number, dpr: number, f: { width: number }) => f.width / (cssW * scale * dpr);

  it("draws a 16:10 desktop landing at full density", () => {
    const scale = 900 / 810; // 1440×810 box covering 1440×900
    for (const dpr of [1, 2, 3]) {
      const f = coverCanvasSize(1440, 810, scale, 1440, 900, dpr);
      expect(density(1440, scale, dpr, f)).toBeCloseTo(1, 3);
      // the untransformed box gave 0.9 of that
      expect(fitCanvasSize(1440, 810, dpr).width / f.width).toBeCloseTo(0.9, 3);
    }
  });

  it("keeps a portrait phone landing within 1.5× the full-window stage", () => {
    const scale = 844 / 219; // 390×219 box covering 390×844
    for (const dpr of [1, 2, 3]) {
      const f = coverCanvasSize(390, 219, scale, 390, 844, dpr);
      const view = 390 * 844 * dpr * dpr;
      // fitCanvasSize rounds each side; allow half a percent
      expect(f.width * f.height).toBeLessThanOrEqual(view * COVER_PIXEL_BUDGET * 1.005);
      expect(f.width * f.height).toBeGreaterThan(view * COVER_PIXEL_BUDGET * 0.99);
      // 0.26 of the displayed density before, about 0.62 now
      expect(density(390, scale, dpr, f)).toBeGreaterThan(0.6);
      expect(fitCanvasSize(390, 219, dpr).width / (390 * scale * dpr)).toBeLessThan(0.27);
    }
  });

  it("never exceeds the global backing-store ceiling", () => {
    const cases: [number, number, number, number][] = [[3840, 2160, 3840, 2400], [2560, 1440, 2560, 1600], [1024, 576, 1024, 1366]];
    for (const [w, h, vw, vh] of cases) {
      const scale = Math.max(vw / w, vh / h);
      const f = coverCanvasSize(w, h, scale, vw, vh, 3);
      expect(f.width * f.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS * 1.005);
    }
  });

  it("matches the ordinary stage when the box already fills the view", () => {
    for (const dpr of [1, 2, 3]) {
      expect(coverCanvasSize(1280, 720, 1, 1280, 720, dpr)).toEqual(fitCanvasSize(1280, 720, dpr));
    }
  });
});
