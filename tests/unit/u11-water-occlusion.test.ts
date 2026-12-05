import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, type City } from "../../src/engine/city/city";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, type FrameResult, type FrameWindow } from "../../src/engine/renderer/renderer";
import type { CameraTransform } from "../../src/engine/renderer/camera";

setCanvasFactory((w, h) => createCanvas(w, h));

const W = 960;
const H = 540;

function scene() {
  const city = new CityGenerator().generate(42, 8, "single-tower", 16, W / H);
  const tower = city.buildings.find((b) => b.isDisplay)!;
  const scaleY = H * 0.74 / city.worldHeight;
  // Choose a row whose mirrored bottom starts about 54px below the
  // horizon. Its ~57px pillar reaches the near shore, well past the
  // ordinary reflected window. Light the whole row to exercise glints too.
  const distance = (w: typeof tower.windows[number]) =>
    Math.abs((tower.height - w.y - w.height) * scaleY * 0.55 - 54);
  const nearest = tower.windows.reduce((a, b) => distance(a) <= distance(b) ? a : b);
  const lit = new Map<string, FrameWindow>();
  for (const w of tower.windows) {
    if (w.row === nearest.row) {
      lit.set(`${tower.id}:${w.row}:${w.col}`, { brightness: 1, color: "#ffe9b0", isText: true });
    }
  }
  const frame: FrameResult = {
    lit, ambientCount: 0, textCount: lit.size,
    totalWindows: city.buildings.reduce((n, b) => n + b.windows.length, 0),
    maxTextBrightness: 1, maxAmbientBrightness: 0,
  };
  const dark: FrameResult = { ...frame, lit: new Map(), textCount: 0, maxTextBrightness: 0 };
  // The opaque shore begins around y=490; the empty-foreground control's
  // fallback shore starts at y=521. The sampled band is strictly inside
  // the former and above the latter, even with the moving camera below.
  const shore: City = { ...city, foreground: [{ x: 0, width: 30, height: 54 / scaleY, depth: 0.95 }] };
  const water: City = { ...city, foreground: [] };
  return { frame, dark, shore, water };
}

function sample(city: City, frame: FrameResult, camera: CameraTransform, quality: 0 | 1) {
  const canvas = createCanvas(W, H);
  const renderer = new CanvasRenderer(canvas as never);
  renderer.renderFrame(city, frame, {
    theme: "midnight-gold", weather: null, timeMs: 4000, quality, camera, bloom: 0.8,
  });
  return canvas.getContext("2d").getImageData(W / 4, 506, W / 2, 9).data;
}

function maxDifference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
}

describe("U11 water light occlusion", () => {
  it.each([
    { name: "fixed camera", camera: { zoom: 1, panX: 0, panY: 0 } },
    { name: "moving camera", camera: { zoom: 1.02, panX: 0.02, panY: 0.008 } },
  ])("keeps pillars and glints behind the opaque shore ($name)", ({ camera }) => {
    const { frame, dark, shore, water } = scene();
    for (const quality of [0, 1] as const) {
      // Positive control: the same pixels visibly receive light when they
      // are water, so the occlusion assertion cannot pass vacuously.
      expect(maxDifference(sample(water, frame, camera, quality), sample(water, dark, camera, quality)),
        `visible water, quality ${quality}`).toBeGreaterThan(8);
      expect(maxDifference(sample(shore, frame, camera, quality), sample(shore, dark, camera, quality)),
        `opaque shore, quality ${quality}`).toBe(0);
    }
  });
});
