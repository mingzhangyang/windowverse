// U11: the lit message emits light — a halo that reaches well past the
// per-window glow sprites onto the city, and light pillars on the water
// below it — while the far sky stays untouched. Real pixels on the real
// renderer (@napi-rs/canvas). Thresholds sit between measured values with
// the light bloom (halo ring ≈1.19–1.33×, water ≈3.5×) and without it
// (≈1.00–1.03×, ≈1.7×), so removing the bloom fails this file.
import { describe, it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, type FrameResult } from "../../src/engine/renderer/renderer";
import type { City } from "../../src/engine/city/city";

setCanvasFactory((w, h) => createCanvas(w, h));

const W = 960;
const H = 540;

async function litScene() {
  const engine = new CityLightEngineImpl(createCanvas(W, H) as never);
  const base = createDefaultShowConfig();
  await engine.load({ ...base, seed: 42, camera: { mode: "fixed" },
    weather: { kind: "clear", intensity: 0 }, playback: { ...base.playback, mode: "whole", hold: "static" } });
  const s = engine.schedule!.segments[0]!;
  engine.renderAt(s.startMs + s.enterMs + s.holdMs * 0.5);
  const city = (engine as unknown as { city: City }).city;
  return { engine, frame: engine.lastFrame!, city };
}

function withoutText(frame: FrameResult): FrameResult {
  return { ...frame, lit: new Map([...frame.lit].filter(([, w]) => !w.isText)), textCount: 0, maxTextBrightness: 0 };
}

function draw(city: City, frame: FrameResult, quality: 0 | 1 | 2 = 0) {
  const canvas = createCanvas(W, H);
  const r = new CanvasRenderer(canvas as never);
  r.renderFrame(city, frame, { timeMs: 4000, quality, theme: "midnight-gold", weather: null,
    camera: { zoom: 1, panX: 0, panY: 0 }, bloom: 0.8 });
  return { r, data: canvas.getContext("2d").getImageData(0, 0, W, H).data };
}

const lum = (d: Uint8ClampedArray, x: number, y: number) => {
  const i = (Math.round(y) * W + Math.round(x)) * 4;
  return 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
};

/** mean luminance ratio (a / b) over the band [lo, hi) px outside `box`, above the horizon */
function ringRatio(a: Uint8ClampedArray, b: Uint8ClampedArray, box: { minX: number; minY: number; maxX: number; maxY: number }, lo: number, hi: number, horizon: number) {
  let sa = 0, sb = 0;
  for (let y = Math.max(0, box.minY - hi); y < Math.min(horizon, box.maxY + hi); y += 2) {
    for (let x = Math.max(0, box.minX - hi); x < Math.min(W, box.maxX + hi); x += 2) {
      const d = Math.max(box.minX - x, x - box.maxX, box.minY - y, y - box.maxY, 0);
      if (d < lo || d >= hi) continue;
      sa += lum(a, x, y); sb += lum(b, x, y);
    }
  }
  return sa / sb;
}

describe("U11 light bloom", () => {
  it("throws light well past the window glow onto the city and down the water, not into the far sky", async () => {
    const { engine, frame, city } = await litScene();
    const lit = draw(city, frame);
    const dark = draw(city, withoutText(frame));
    const box = lit.r.textBounds(frame)!;
    const horizon = H * (1 - 0.22);

    // 12–60 px out: beyond the per-window sprites, only the bloom reaches
    const near = ringRatio(lit.data, dark.data, box, 12, 60, horizon);
    expect(near).toBeGreaterThan(1.12);
    // and it falls off with distance, like light does
    expect(ringRatio(lit.data, dark.data, box, 60, 100, horizon)).toBeLessThan(near);

    // the water under the message carries its pillars
    let wa = 0, wb = 0;
    for (let y = horizon + 2; y < H - 14; y++) {
      for (let x = box.minX - 30; x < box.maxX + 30; x += 2) { wa += lum(lit.data, x, y); wb += lum(dark.data, x, y); }
    }
    expect(wa / wb).toBeGreaterThan(2.5);

    // far corners of the sky: untouched
    for (const [x, y] of [[8, 8], [W - 8, 8]] as const) {
      expect(Math.abs(lum(lit.data, x, y) - lum(dark.data, x, y))).toBeLessThan(1.5);
    }
    engine.destroy();
  });

  it("is deterministic for a frame and absent at the lowest quality tier", async () => {
    const { engine, frame, city } = await litScene();
    const a = draw(city, frame).data;
    const b = draw(city, frame).data;
    expect(a.every((v, i) => v === b[i])).toBe(true);
    const low = draw(city, frame, 2);
    const lowDark = draw(city, withoutText(frame), 2);
    const box = low.r.textBounds(frame)!;
    expect(ringRatio(low.data, lowDark.data, box, 12, 60, H * 0.78)).toBeLessThan(1.04);
    engine.destroy();
  });
});
