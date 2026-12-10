import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CANVAS_AREA_LIMIT, MAX_CANVAS_PIXELS, STAGE_DPR_CAP, fitCanvasSize, structureSupersample } from "../../src/engine/renderer/renderer";
import { recordingBitrate, RECORD_FPS } from "../../src/app/recorder";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";

describe("U18c art first: resolution and capture limits", () => {
  it("renders phones at their native 3× and large screens up to a 5K backing store", () => {
    expect(STAGE_DPR_CAP).toBe(3);
    expect(fitCanvasSize(390, 693, 3).scale).toBe(3);
    const fiveK = fitCanvasSize(2560, 1440, 2);
    expect(fiveK.width).toBe(5120);
    expect(fiveK.width * fiveK.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  });

  it("keeps every canvas, supersampled caches included, under the per-canvas area limit", () => {
    expect(MAX_CANVAS_PIXELS).toBeLessThanOrEqual(CANVAS_AREA_LIMIT);
    for (const [w, h] of [[1170, 2079], [2732, 2048], [3840, 2160], [5120, 2880]] as const) {
      const k = structureSupersample(w, h);
      expect(Math.round(w * k) * Math.round(h * k), `${w}×${h}`).toBeLessThanOrEqual(CANVAS_AREA_LIMIT * 1.001);
    }
  });

  it("records at 60 fps with a bitrate that follows the stage size", () => {
    expect(RECORD_FPS).toBe(60);
    expect(recordingBitrate(640, 360)).toBe(12_000_000);
    expect(recordingBitrate(1920, 1080)).toBeGreaterThan(12_000_000);
    expect(recordingBitrate(5120, 2880)).toBe(60_000_000);
  });

  it("clamps a ×2 frame export of a large stage to the per-canvas limit", async () => {
    setCanvasFactory((w, h) => createCanvas(w, h));
    const cfg = createDefaultShowConfig();
    const out = await renderFrameExportCanvas(cfg, 3000, 3840, 2160, 2, { quality: 2, reducedMotion: true });
    expect(out.width * out.height).toBeLessThanOrEqual(CANVAS_AREA_LIMIT);
    expect(out.width / out.height).toBeCloseTo(16 / 9, 2);
  }, 60_000);
});
