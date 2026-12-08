import { describe, expect, it, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CanvasRenderer, makeGlowSprite, type FrameResult, type FrameWindow } from "../../src/engine/renderer/renderer";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { layerTransform, type CameraTransform } from "../../src/engine/renderer/camera";
import type { ScreenWin } from "../../src/engine/renderer/sceneGeometry";
import { paintReflectionSlices, reflectionBands, waterMotion } from "../../src/engine/renderer/water";
import { THEMES, type Theme } from "../../src/engine/themes/themes";
import { weatherWaveForce, type WeatherField } from "../../src/engine/renderer/weather";

setCanvasFactory((w, h) => createCanvas(w, h));
const seed = 172;
const seedPhase = (seed % 7) * .9;
const weather: WeatherField = { kind: "heavy-rain", intensity: .65, particles: [], fogBands: [] };
const targets = THEMES.filter(t => t.id === "midnight-gold" || t.id === "harbor-lights");

function fixture(theme: Theme, W: number, H: number, quality: 0 | 1, time: number) {
  const horizon = H * (1 - theme.water.band);
  const bands = reflectionBands(waterMotion(theme, seedPhase, H, horizon, time, weatherWaveForce(weather)), theme.water.squash, quality);
  const winGeom = new Map<string, ScreenWin>();
  const lit: FrameResult["lit"] = new Map();
  for (let i = 1; i < bands.length; i++) {
    const edge = horizon + bands[i]!.start;
    for (const [col, offset] of [-13, -9, -4, -1, 0, 1, 4, 9, 13].entries()) {
      const h = 9, w = 19, x = W * .15 + col * w * 1.7 + .37;
      const y = horizon - (edge + offset - horizon) / theme.water.squash - h;
      const key = `b0:${i}:${col}`;
      const color = ["#ffffff", "#e7fff0", "#c83b65"][col % 3]!;
      winGeom.set(key, { x, y, w, h, fade: .87 });
      lit.set(key, { color, brightness: .35 + col * .07, isText: true });
    }
  }
  // Ambient panes and missing geometry must not become text emissions.
  winGeom.set("b1:0:0", { x: W * .8, y: horizon - 40, w: 12, h: 8, fade: .62 });
  lit.set("b1:0:0", { color: "#ffd98a", brightness: .5, isText: false });
  lit.set("missing:0:0", { color: "#ffffff", brightness: .7, isText: false });
  const frame: FrameResult = { lit, textCount: lit.size - 2, ambientCount: 2, totalWindows: lit.size, maxTextBrightness: .91, maxAmbientBrightness: .7 };
  return { geom: { horizon, winGeom }, frame };
}

function renderReflection(theme: Theme, W: number, H: number, quality: 0 | 1, time: number, cam: CameraTransform, cull: boolean) {
  const { geom, frame } = fixture(theme, W, H, quality, time);
  const canvas = createCanvas(W, H), ctx = canvas.getContext("2d");
  ctx.fillStyle = "#13273b"; ctx.fillRect(0, 0, W, H);
  let fills = 0, clips = 0, sprites = 0;
  const proxy = new Proxy(ctx, {
    get(t, p) {
      const v = Reflect.get(t, p, t);
      if (typeof v !== "function") return v;
      return (...a: any[]) => {
        if (p === "fillRect") fills++;
        if (p === "clip") clips++;
        if (p === "drawImage") sprites++;
        return v.apply(t, a);
      };
    }, set(t, p, v) { return Reflect.set(t, p, v, t); },
  });
  const cache = new Map<string, ReturnType<typeof makeGlowSprite>>();
  // Test-only receiver: hold the actual raster transform fixed. The
  // nonfinite zoom exercises the no-cull safety fallback in the same
  // method, isolating the effect of skipping fully clipped rectangles.
  const receiver = {
    canvas, weatherField: weather, structureCache: null, reflectionFadeCache: null,
    applyLayer(c: any, _camera: CameraTransform, factor: number, w: number, h: number) {
      const t = layerTransform(cam, factor, W, H);
      c.translate(w / 2 + t.tx, h + t.ty); c.scale(t.s, t.s); c.translate(-w / 2, -h);
    },
    glowFor(color: string) {
      let sprite = cache.get(color);
      if (!sprite) { sprite = makeGlowSprite(64, color); cache.set(color, sprite); }
      return sprite;
    },
  };
  (CanvasRenderer.prototype as any).drawReflection.call(receiver, proxy, { seed }, frame, geom,
    theme, quality, theme.post.bloom, cull ? cam : { ...cam, zoom: NaN }, time, weather);
  return { pixels: ctx.getImageData(0, 0, W, H).data, fills, clips, sprites };
}

describe("U14 cumulative scroll performance: registered reflections and crest reuse", () => {
  it("provides clip limits only when a slice is actually clipped", () => {
    const ctx = { save() {}, restore() {}, beginPath() {}, rect() {}, clip() {} };
    const bands = [{ start: 0, end: 20, dx: -3, alpha: .3 }, { start: 20, end: 40, dx: 8, alpha: .2 }];
    const seen: [number, number | undefined, number | undefined][] = [];
    const paint = (dx: number, lo?: number, hi?: number) => seen.push([dx, lo, hi]);
    paintReflectionSlices(ctx, bands, 100, 200, 110, 4, paint);
    paintReflectionSlices(ctx, [], 100, 200, 110, 4, paint);
    paintReflectionSlices(ctx, bands, 100, 200, 118, 4, paint);
    expect(seen).toEqual([[-3, undefined, undefined], [0, undefined, undefined], [-3, 100, 120], [8, 120, 140]]);
  });

  it("skips only fully clipped live rectangles, retaining exact pixels, clip and sprite counts", () => {
    let saved = 0;
    for (const theme of targets) {
      const [W, H] = theme.id === "midnight-gold" ? [960, 540] : [540, 960];
      for (const quality of [0, 1] as const) for (const [time, zoom] of [[1847.5, 1.12], [3999.2, .68]]) {
        const cam = { zoom: zoom!, panX: .022, panY: -.017 };
        const a = renderReflection(theme, W!, H!, quality, time!, cam, false);
        const b = renderReflection(theme, W!, H!, quality, time!, cam, true);
        expect(b.pixels.every((v, i) => v === a.pixels[i])).toBe(true);
        expect(b.clips).toBe(a.clips);
        expect(b.sprites).toBe(a.sprites);
        expect(b.fills).toBeLessThanOrEqual(a.fills);
        saved += a.fills - b.fills;
      }
    }
    expect(saved).toBeGreaterThan(0);
  });

  it("records and replays exactly the crest rectangles of one deterministic pillar traversal", () => {
    for (const theme of targets) {
      const W = 540, H = 960, time = 1847.5;
      const { geom, frame } = fixture(theme, W, H, 0, time);
      const r = new CanvasRenderer(createCanvas(W, H) as never) as any;
      r.weatherField = weather;
      const cam = { zoom: 1.08, panX: .012, panY: -.02 };
      const strength = theme.water.reflectionAlpha / .5;
      const expected: number[][] = [];
      r.forEachPillarDash(frame, geom, theme, time, seedPhase,
        (_g: ScreenWin, fw: FrameWindow, x: number, y: number, w: number, h: number, depth: number, _glint: number, crest: number) => {
          if (crest < .82) return;
          const gw = w * .6 * (crest - .6) * 2.5;
          const alpha = Math.min(1, Math.min(1, fw.brightness) * Math.min(1.2, strength) * .6 * (1 - depth));
          expected.push([x + w / 2 - gw / 2, y + h * .3, gw, Math.max(.6, h * .4), alpha]);
        });
      expect(expected.length).toBeGreaterThan(0);
      const spy = vi.spyOn(r, "forEachPillarDash");
      const lb = r.buildLightBloom(frame, geom, theme, 0, theme.post.bloom, cam, time, seedPhase);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(lb.waterGlints).toEqual(expected);
      const drawn: number[][] = [];
      const ctx = { globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: "",
        save() {}, restore() {}, translate() {}, scale() {},
        fillRect(x: number, y: number, w: number, h: number) { drawn.push([x, y, w, h, this.globalAlpha]); } };
      r.drawWaterGlints(ctx, lb, geom, theme, cam);
      expect(drawn).toEqual(expected);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(r.buildLightBloom(frame, geom, theme, 1, theme.post.bloom, cam, time, seedPhase).waterGlints).toEqual([]);
      spy.mockRestore(); r.destroy();
    }
  });
});
