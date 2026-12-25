import { describe, expect, it } from "vitest";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { CanvasRenderer, structureRows, type FrameResult } from "../../src/engine/renderer/renderer";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { cityForShow } from "../../src/engine/animation/schedule";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { BLUEPRINT_THEMES, CityGenerator, GOLD_LAYOUT, LAYOUT_MODES, isBlueprintLayout } from "../../src/engine/city/city";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { getTheme, THEMES } from "../../src/engine/themes/themes";
import { paintPaneSlices, paintReflectionSlices, reflectionBands, waterMotion } from "../../src/engine/renderer/water";

// The Canvas 2D path skips transparent rows, reuses a 1× copy under a resting
// camera and keeps the unmoving night sky as one bitmap. None of this may show.
setCanvasFactory((w, h) => createCanvas(w, h) as never);
type Internals = {
  structureCache: Canvas; structureReflect: Canvas | null;
  backdrop: { key: string; canvas: unknown } | null;
};
const inside = (r: CanvasRenderer) => r as unknown as Internals;
const pixels = (c: Canvas) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
const worst = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
};
const quiet: FrameResult = { lit: new Map(), ambientCount: 0, textCount: 0, totalWindows: 0, maxTextBrightness: 0, maxAmbientBrightness: 0 };

describe("U27 Canvas 2D layer reuse", () => {
  it.each(THEMES.map(t => t.id))("finds every painted row of the architecture in every layout (%s)", id => {
    for (const layout of LAYOUT_MODES) {
      if (isBlueprintLayout(layout) && BLUEPRINT_THEMES[layout] !== id) continue;
      // Tiny covers have the tallest crowns for their size.
      for (const [W, H, seed] of [[160, 90, 42], [160, 90, 7], [180, 320, 172]] as const) {
        const city = new CityGenerator().generate(seed, 18, layout, 16, W / H, { theme: id });
        const r = new CanvasRenderer(createCanvas(W, H) as never);
        r.setScene(city, id);
        const layer = inside(r).structureCache, k = layer.height / H, d = pixels(layer);
        const rows = structureRows(city, computeSceneGeometry(city, W, H, city.blueprint?.theme ?? getTheme(id)), H);
        const top = Math.floor(rows.top * k), bottom = Math.ceil(rows.bottom * k);
        let stray = 0;
        for (let y = 0; y < layer.height; y++) {
          if (y >= top && y < bottom) continue;
          for (let x = 0; x < layer.width; x++) if (d[(y * layer.width + x) * 4 + 3]) stray++;
        }
        expect(stray, `${layout} ${W}x${H} seed ${seed}`).toBe(0);
        r.destroy();
      }
    }
  });

  it("copies the 1× architecture only where it equals the 2× layer scaled down", () => {
    const W = 480, H = 270;
    const city = new CityGenerator().generate(172, 18, "skyline", 16, W / H);
    const r = new CanvasRenderer(createCanvas(W, H) as never);
    r.setScene(city, "midnight-gold");
    const { structureCache, structureReflect } = inside(r);
    expect(structureCache.width).toBe(W * 2);
    const scaled = createCanvas(W, H), c = scaled.getContext("2d");
    c.imageSmoothingQuality = "low";
    c.scale(0.5, 0.5);
    c.drawImage(structureCache, 0, 0);
    expect(worst(pixels(scaled), pixels(structureReflect!))).toBeLessThanOrEqual(1);
    r.destroy();
  });

  it.each(["midnight-gold", "harbor-lights", "starry-night"] as const)("paints the same frame with and without the kept night sky (%s)", theme => {
    const W = 480, H = 270;
    const city = new CityGenerator().generate(172, 18, "skyline", 16, W / H);
    const canvas = createCanvas(W, H), r = new CanvasRenderer(canvas as never);
    const draw = (panY = 0) => {
      r.renderFrame(city, quiet, { theme, quality: 0, timeMs: 4321, camera: { zoom: 1.07, panX: 0.01, panY } });
      return pixels(canvas);
    };
    const first = draw();
    expect(inside(r).backdrop?.canvas ?? null).toBeNull(); // a single saved image builds none
    const second = draw(), third = draw();
    // Starry Night's stars breathe under the glow, so it never keeps one.
    expect(!!inside(r).backdrop?.canvas).toBe(theme !== "starry-night");
    expect(worst(first, second)).toBe(0);
    expect(worst(first, third)).toBe(0);
    // A rising camera moves the glow; the kept sky must follow, both ways.
    const raised = draw(0.03);
    expect(worst(first, raised)).toBeGreaterThan(8);
    draw(0.03);
    expect(worst(raised, draw(0.03))).toBe(0);
    expect(worst(first, draw())).toBe(0);
    r.destroy();
  });

  it("lights the far city of the letter on screen, not of the one before it", () => {
    // Blueprint cities share their towers and sky whatever the seed is; only
    // the far lights and the lit rooms differ, so the kept sky must notice.
    const W = 480, H = 270, theme = "midnight-gold";
    const [a, b] = [1, 2].map(seed => {
      const cfg = createDefaultShowConfig();
      cfg.seed = seed;
      cfg.theme = theme;
      cfg.city.layout = GOLD_LAYOUT;
      return cityForShow(cfg);
    });
    expect(a!.blueprint).toBeTruthy();
    const frame = (r: CanvasRenderer, canvas: Canvas, city: typeof a) => {
      for (let i = 0; i < 3; i++) r.renderFrame(city!, quiet, { theme, quality: 0, timeMs: 4321, camera: { zoom: 1, panX: 0, panY: 0 } });
      return pixels(canvas);
    };
    const shared = createCanvas(W, H), fresh = createCanvas(W, H);
    const r = new CanvasRenderer(shared as never), alone = new CanvasRenderer(fresh as never);
    const before = frame(r, shared, a);
    expect(inside(r).backdrop?.canvas).toBeTruthy();
    const after = frame(r, shared, b);
    expect(worst(before, after)).toBeGreaterThan(8);
    expect(worst(after, frame(alone, fresh, b))).toBe(0);
    r.destroy();
    alone.destroy();
  });

  it("cuts a reflected pane at the band seams as a clip would", () => {
    const theme = getTheme("midnight-gold"), W = 480, H = 270, horizon = H * (1 - theme.water.band);
    const bands = reflectionBands(waterMotion(theme, 0.9, H, horizon, 1847), theme.water.squash, 0);
    const paint = (cut: boolean) => {
      const canvas = createCanvas(W, H), ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffd98a";
      bands.forEach((band, i) => {
        for (const [col, offset] of [-7.3, -3.1, -0.4, 0, 0.6].entries()) {
          const x = 40 + col * 60 + i * 4.3, y = horizon + band.start + offset, h = 6.4;
          if (cut) paintPaneSlices(bands, horizon, y, h, (dx, top, height) => ctx.fillRect(x + dx, top, 21.5, height));
          else paintReflectionSlices(ctx as never, bands, horizon, W, y, h, dx => ctx.fillRect(x + dx, y, 21.5, h));
        }
      });
      return pixels(canvas);
    };
    expect(bands.length).toBeGreaterThan(3);
    const cut = paint(true), clipped = paint(false);
    // Software clips round their coverage, so a seam row may differ by up to
    // a quarter. Every other row, and the light as a whole, is the same.
    const light = (d: Uint8ClampedArray) => d.reduce((sum, v, i) => i % 4 === 3 ? sum + v : sum, 0);
    expect(Math.abs(light(cut) / light(clipped) - 1)).toBeLessThan(0.02);
    const seams = new Set(bands.map(band => Math.floor(horizon + band.start)));
    for (let y = 0; y < H; y++) {
      const row = (d: Uint8ClampedArray) => d.subarray(y * W * 4, (y + 1) * W * 4);
      expect(worst(row(cut), row(clipped)), `row ${y}`).toBeLessThanOrEqual(seams.has(y) ? 64 : 2);
    }
    const whole: number[][] = [];
    paintPaneSlices([], horizon, 5, 8, (...a) => whole.push(a));
    expect(whole).toEqual([[0, 5, 8]]);
  });
});
