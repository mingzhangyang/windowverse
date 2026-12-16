import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { MOON_LAYOUT, roofEnvelope } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { layerTransform } from "../../src/engine/renderer/camera";
import { sceneProjection } from "../../src/engine/renderer/composition";
import { PARALLAX } from "../../src/engine/renderer/renderer";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { getTheme } from "../../src/engine/themes/themes";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));

function moonlit(aspect: string) {
  const cfg = createDefaultShowConfig();
  cfg.theme = "moonlit-city";
  cfg.city.layout = MOON_LAYOUT;
  cfg.aspectRatio = aspect;
  cfg.playback.mode = "whole";
  cfg.scenes = [{ text: "想你" }];
  return cfg;
}

it.each([
  ["16:9", 1280, 4], ["1:1", 720, 3], ["9:16", 405, 2], ["4:5", 576, 2],
] as const)("keeps the moon above the descending %s terraces at full camera travel", (aspect, w, count) => {
  const cfg = moonlit(aspect);
  const h = 720;
  for (const size of [8, 16, 24, 32, 48]) {
    cfg.typography.matrixSize = size;
    const city = cityForShow(cfg);
    const { theme, composition } = city.blueprint!;
    const g = sceneProjection(city, w, h, theme.water.band);
    const { maxZoom, maxPanX, maxPanY } = composition.camera;
    const t = layerTransform({ zoom: maxZoom, panX: maxPanX, panY: -maxPanY }, PARALLAX.display, w, h);
    const { x, y, radius } = theme.moon;
    const r = 0.03 * h * radius;
    const steps = city.buildings.filter(b => b.isDisplay);
    expect(steps).toHaveLength(count);
    if (size === 16) {
      const phrase = count === 4 ? "我想你了" : count === 3 ? "我想你" : "想你";
      const source = new EmbeddedGlyphSource();
      const mapped = new FacadeMapper().map(city, Array.from(phrase, g => source.rasterize(g)), cfg.typography);
      expect(mapped.fallback).toBe("none");
      expect(new Set(mapped.placements.map(p => p.buildingId)).size).toBe(count);
    }
    for (const [i, b] of steps.entries()) {
      expect(b.windowCols).toBeGreaterThanOrEqual(size);
      expect(b.windowRows).toBeGreaterThanOrEqual(size);
      if (i) expect(b.height).toBeLessThan(steps[i - 1]!.height);
    }
    for (const b of city.buildings) {
      expect(roofEnvelope(b)).toBe(b.height + b.moonlitRoof!.rise);
      const top = g.horizon + t.ty - roofEnvelope(b) * g.scaleY * t.s;
      const travel = t.tx + (t.s - 1) * w / 2;
      const left = g.offsetX + b.x * g.scaleX - travel;
      const right = g.offsetX + (b.x + b.width) * g.scaleX + travel;
      const dx = Math.max(0, left - x * w, x * w - right);
      expect(Math.hypot(dx, Math.max(0, top - y * h))).toBeGreaterThan(r + 8);
    }
  }
});

it("preserves the old moon and rejects cross-theme layouts", () => {
  const cfg = moonlit("9:16");
  const original = { ...getTheme(cfg.theme).moon };
  expect(cityForShow(cfg).blueprint!.theme.moon.radius).toBeGreaterThan(original.radius);
  expect(replyBase(cfg).city.layout).toBe(MOON_LAYOUT);
  expect(cityForShow({ ...cfg, theme: "winter-letter" }).blueprint).toBeUndefined();
  cfg.city.layout = "skyline";
  expect(cityForShow(cfg).blueprint).toBeUndefined();
  expect(getTheme(cfg.theme).moon).toEqual(original);
});

it("replays the same moonlight after seeking and exporting a portrait", async () => {
  const cfg = moonlit("9:16");
  const canvas = createCanvas(270, 480);
  const engine = new CityLightEngineImpl(canvas);
  try {
    await engine.load(cfg);
    expect(engine.units).toHaveLength(1);
    expect(engine.layout).toBe(MOON_LAYOUT);
    expect(engine.schedule!.totalMs).toBe(planSchedule(cfg).totalMs);
    engine.renderAt(1500);
    expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
    const pixels = () => canvas.getContext("2d").getImageData(0, 0, 270, 480).data;
    const first = pixels();
    engine.renderAt(350);
    engine.renderAt(1500);
    expect(pixels().every((v, i) => v === first[i])).toBe(true);
    const frame = await renderFrameExportCanvas(cfg, 1500, 270, 480, 1);
    const exported = frame.getContext("2d").getImageData(0, 0, 270, 480).data;
    expect(first.every((v, i) => v === exported[i])).toBe(true);
  } finally { engine.destroy(); }
});
