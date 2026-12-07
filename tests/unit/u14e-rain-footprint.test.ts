import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import type { City } from "../../src/engine/city/city";
import { layerTransform, transformBounds } from "../../src/engine/renderer/camera";
import { CanvasRenderer, PARALLAX } from "../../src/engine/renderer/renderer";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import { DISPLAY_WEATHER_ALPHA, WEATHER_STYLES, type ParticleScreen, type WeatherField } from "../../src/engine/renderer/weather";

describe("U14e rain facade footprint", () => {
  it.each([1, 2] as const)("caps the complete near-rain stroke at %sx export dimensions", scale => {
    const W = 608 * scale, H = 1080 * scale;
    const canvas = createCanvas(W, H);
    const renderer = new CanvasRenderer(canvas as never);
    const city = { buildings: [{ id: "display", isDisplay: true }] } as unknown as City;
    const rect = { x: W * .4, top: H * .3, w: W * .2, h: H * .4 };
    const geom = { horizon: H * .78, buildingRects: new Map([["display", rect]]) } as unknown as SceneGeom;
    const cam = { zoom: 1.07, panX: .04, panY: -.02 };
    const bounds = transformBounds({ minX: rect.x, minY: rect.top, maxX: rect.x + rect.w, maxY: rect.top + rect.h },
      layerTransform(cam, PARALLAX.display, W, H), W / 2, geom.horizon);
    const near = (x: number, y: number): ParticleScreen => ({ depth: 2, x, y, len: 20 * scale, radius: 0, alpha: .34 });
    const y = bounds.minY + 30 * scale;
    const edge = bounds.minX - .75 * scale; // at 2x: centerline misses by 1.5px, half-width is 2px
    const particles = [near(edge, y), near(edge, y + 40 * scale), near(bounds.minX - 20 * scale, y),
      { ...near(bounds.minX - 20 * scale, y + 40 * scale), depth: undefined }];
    const field: WeatherField = { kind: "heavy-rain", intensity: 1, fogBands: [], particles: [] };
    const strokes: { width: number; alpha: number; starts: number[][] }[] = [];
    let starts: number[][] = [];
    const ctx = {
      lineWidth: 0, strokeStyle: "", beginPath() { starts = []; },
      moveTo(x: number, y: number) { starts.push([x, y]); }, lineTo() {},
      stroke() { strokes.push({ width: this.lineWidth, alpha: Number(this.strokeStyle.split(",").at(-1)!.slice(0, -1)), starts }); },
    };
    renderer["drawWeather"](ctx, city, field, geom, W, H, 0, cam, "front", particles);
    const opacity = WEATHER_STYLES["midnight-gold"].opacity;
    expect(strokes).toHaveLength(3);
    expect(strokes).toContainEqual({ width: 2 * scale, alpha: .30 * opacity, starts: [[particles[2]!.x, y]] });
    expect(strokes).toContainEqual({ width: 2 * scale, alpha: .22 * DISPLAY_WEATHER_ALPHA * opacity, starts: [[edge, y + 40 * scale]] });
    expect(strokes).toContainEqual({ width: 1, alpha: .30, starts: [[particles[3]!.x, particles[3]!.y]] });
    // A real transparent canvas must leave the skipped streak unpainted,
    // retain the capped odd streak, and render the uncapped control brighter.
    const real = canvas.getContext("2d");
    renderer["drawWeather"](real, city, field, geom, W, H, 0, cam, "front", particles);
    const peakAlpha = (x: number, top: number) => {
      const data = real.getImageData(Math.floor(x - 8 * scale), Math.floor(top - 3 * scale), 12 * scale, 26 * scale).data;
      let max = 0;
      for (let i = 3; i < data.length; i += 4) max = Math.max(max, data[i]!);
      return max;
    };
    expect(peakAlpha(edge, y)).toBe(0);
    const capped = peakAlpha(edge, y + 40 * scale);
    expect(capped).toBeGreaterThan(0);
    expect(capped).toBeLessThanOrEqual(Math.ceil(.22 * DISPLAY_WEATHER_ALPHA * opacity * 255) + 1);
    expect(peakAlpha(particles[2]!.x, y)).toBeGreaterThan(capped);
  });
});
