import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, makePaneHaloSprite, type FrameResult, type FrameWindow } from "../../src/engine/renderer/renderer";
import type { SceneGeom, ScreenWin } from "../../src/engine/renderer/sceneGeometry";
import { localHaloCompression, localHaloLimits } from "../../src/engine/renderer/textOptics";
import { getTheme } from "../../src/engine/themes/themes";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));
// Fixed 16x16 mask from the existing Golden suite (繁). Keep this test
// independent of the system font and verify actual rasterized pane centers.
const mask = "0000000010203f7c3ffc1ff83f303f7c1f4c0fe00ff01ffc1d801db8338c0000";
const ink = (x: number, y: number) => x >= 0 && x < 16 && y >= 0 && y < 16 &&
  !!(parseInt(mask.slice(y * 4, y * 4 + 4), 16) & (1 << (15 - x)));
const lum = (data: Uint8ClampedArray, width: number, x: number, y: number) => {
  const i = (Math.floor(y) * width + Math.floor(x)) * 4;
  return .2126 * data[i]! + .7152 * data[i + 1]! + .0722 * data[i + 2]!;
};
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

function paint(px: number, py: number, quality: 0 | 1 | 2, bloom: number, brightness: number, candidate: boolean, color = "#7df9ff") {
  const W = Math.ceil(16 * px + 30), H = Math.ceil(16 * py + 30);
  const canvas = createCanvas(W, H), ctx = canvas.getContext("2d");
  ctx.fillStyle = "#193a4e"; ctx.fillRect(0, 0, W, H);
  const winGeom = new Map<string, ScreenWin>(), lit = new Map<string, FrameWindow>();
  const w = Math.max(1, px * .7), h = Math.max(1, py * 10 / 14);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const key = `b:${y}:${x}`, g = { x: 15 + x * px - w / 2, y: 15 + y * py - h / 2, w, h, fade: 1 };
    winGeom.set(key, g); ctx.fillStyle = "#0e141c"; ctx.fillRect(g.x, g.y, w, h);
    if (ink(x, y)) lit.set(key, { brightness, color, isText: true });
  }
  const frame: FrameResult = { lit, textCount: lit.size, ambientCount: 0, totalWindows: 256, maxTextBrightness: brightness, maxAmbientBrightness: 0 };
  const geom: SceneGeom = { scaleX: px / 10, scaleY: py / 14, offsetX: 0, horizon: H,
    compact: false, framing: 1, winGeom, buildingRects: new Map(), haze: new Map() };
  if (candidate) {
    // Exercise the production pass, not just the numerical helper.
    const renderer = new CanvasRenderer(canvas);
    (renderer as unknown as { drawLitWindows(c: typeof ctx, f: FrameResult, g: SceneGeom, q: 0 | 1 | 2, b: number): void })
      .drawLitWindows(ctx, frame, geom, quality, bloom);
  } else {
    // Frozen 0.4.15 local pass: original sprite diameter and body/core.
    // Facade clarity replaced the halo's radial profile (makePaneHaloSprite:
    // same reach, energy held near the pane); the reference uses that base
    // so this suite still isolates U16b's compression.
    const sprite = makePaneHaloSprite(96, color);
    for (const [key, fw] of lit) {
      const g = winGeom.get(key)!;
      const gs = g.w * (quality === 0 ? 3.7 : 2.7) * (.55 + .65 * bloom);
      if (quality < 2 && bloom > 0) {
        ctx.globalAlpha = fw.brightness;
        ctx.drawImage(sprite as never, g.x + g.w / 2 - gs / 2, g.y + g.h / 2 - gs / 2, gs, gs);
      }
      ctx.globalAlpha = fw.brightness; ctx.fillStyle = color; ctx.fillRect(g.x, g.y, w, h);
      ctx.globalAlpha = fw.brightness * .38; ctx.fillStyle = "#f5f5f5";
      const iw = w * .44, ih = h * .44;
      ctx.fillRect(g.x + (w - iw) / 2, g.y + (h - ih) / 2, iw, ih);
    }
    ctx.globalAlpha = 1;
  }
  const pixels = ctx.getImageData(0, 0, W, H).data, core: number[] = [], gap: number[] = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const value = lum(pixels, W, 15 + x * px, 15 + y * py);
    if (ink(x, y)) core.push(value);
    else if ([[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([dx, dy]) => ink(x + dx!, y + dy!)).length >= 2) gap.push(value);
  }
  expect(core.length).toBeGreaterThan(0); expect(gap.length).toBeGreaterThan(0);
  return { pixels, core: mean(core), gap: mean(gap) };
}

describe("U16b local facade optics", () => {
  it("uses actual projected pitch, preserves dim halos and bounds smooth compression", () => {
    expect(localHaloLimits(.7, .5)).toEqual({ x: 2.1 * 10 * .7, y: 2.1 * 14 * .5 });
    let previous = 0;
    for (let i = 0; i <= 1000; i++) {
      const b = i / 1000, k = localHaloCompression(b);
      expect(k).toBeGreaterThanOrEqual(previous - 1e-12);
      expect(k).toBeLessThanOrEqual(.25 + 1e-12);
      expect(k - previous).toBeLessThan(.002);
      if (b <= .7) expect(k).toBe(0);
      previous = k;
    }
    expect(previous).toBeCloseTo(.25);
  });
  it("opens the dense mask's unlit cells without losing the window cores", () => {
    for (const [px, py] of [[7, 7], [4, 6], [5.5, 5.5], [2.7, 3.8]] as const) {
      const bloom = getTheme("neon-future").post.bloom;
      const a = paint(px, py, 0, bloom, 1, false), b = paint(px, py, 0, bloom, 1, true);
      expect(b.core).toBeGreaterThanOrEqual(.98 * a.core);
      expect(b.gap).toBeLessThan(a.gap);
      expect(b.core - b.gap).toBeGreaterThan(a.core - a.gap);
      expect(paint(px, py, 0, bloom, 1, true).pixels).toEqual(b.pixels);
    }
  });
  it("compresses the active quality-1 halo without losing core separation", () => {
    const px = 7, py = 7, bloom = getTheme("neon-future").post.bloom;
    const limits = localHaloLimits(px / 10, py / 14);
    // Medium quality must actually exceed the target at full brightness.
    const diameter = Math.max(1, px * .7) * 2.7 * (.55 + .65 * bloom);
    expect(diameter).toBeGreaterThan(Math.min(limits.x, limits.y));
    const a = paint(px, py, 1, bloom, 1, false), b = paint(px, py, 1, bloom, 1, true);
    expect(b.core).toBeGreaterThanOrEqual(.98 * a.core);
    expect(b.gap).toBeLessThan(a.gap);
    expect(b.core - b.gap).toBeGreaterThan(a.core - a.gap);
    expect(paint(px, py, 1, bloom, 1, true).pixels).toEqual(b.pixels);
  });
  it("retains dim, zero-bloom and low-quality pixels exactly", () => {
    for (const [q, bloom, b] of [[0, 1.05, .65], [1, 1.05, .7], [0, 0, 1], [2, 1.05, 1]] as const) {
      expect(paint(7, 7, q, bloom, b, true).pixels).toEqual(paint(7, 7, q, bloom, b, false).pixels);
    }
  });
});
