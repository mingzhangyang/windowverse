import { describe, expect, it } from "vitest";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { STRUCTURE_SUPERSAMPLE_BUDGET, structureSupersample } from "../../src/engine/renderer/renderer";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";

/** RMS of the horizontal Laplacian over the facade band: fine detail. */
function detail(c: Canvas): number {
  const W = c.width, H = c.height;
  const d = c.getContext("2d").getImageData(0, 0, W, H).data;
  let s = 0, n = 0;
  for (let y = Math.floor(H * 0.3); y < H * 0.62; y++) for (let x = 1; x < W - 1; x++) {
    const i = (y * W + x) * 4;
    const l = (k: number) => d[k]! + d[k + 1]! + d[k + 2]!;
    const lap = 2 * l(i) - l(i - 4) - l(i + 4);
    s += lap * lap; n++;
  }
  return Math.sqrt(s / n);
}

describe("U18b facade sharpness under a moving camera", () => {
  it("supersamples the structure cache within a bounded budget", () => {
    expect(structureSupersample(960, 540)).toBe(2);
    expect(structureSupersample(1600, 900)).toBe(2);
    const big = structureSupersample(2560, 1620);
    expect(big).toBeGreaterThanOrEqual(1.25);
    expect(2560 * 1620 * big * big).toBeLessThanOrEqual(STRUCTURE_SUPERSAMPLE_BUDGET + 1);
    expect(structureSupersample(4000, 3000)).toBe(1);
  });

  it("keeps ≥80% of the fixed-camera facade detail while the camera zooms", async () => {
    setCanvasFactory((w, h) => createCanvas(w, h));
    const at = async (mode: string) => {
      const canvas = createCanvas(960, 540);
      const e = new CityLightEngineImpl(canvas as never, true);
      const base = createDefaultShowConfig();
      await e.load({ ...base, theme: "midnight-gold", camera: { mode }, playback: { ...base.playback, mode: "per-char", loop: false } });
      e.renderAt(6000);
      const v = detail(canvas);
      e.destroy();
      return v;
    };
    const fixed = await at("fixed");
    const moving = await at("slow-zoom-out");
    // A 1× cache resampled by the camera kept ~70% of the detail.
    expect(moving / fixed).toBeGreaterThan(0.8);
  });
});
