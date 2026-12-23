import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { NEON_LAYOUT } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));

function neon(aspect: string) {
  const cfg = createDefaultShowConfig();
  cfg.theme = "neon-future";
  cfg.city.layout = NEON_LAYOUT;
  cfg.aspectRatio = aspect;
  cfg.playback.mode = "whole";
  cfg.scenes = [{ text: "想你" }];
  return cfg;
}

it.each([
  ["16:9", 1280, "我想你了"], ["1:1", 720, "我想你"], ["9:16", 405, "想你"], ["4:5", 576, "想你"],
] as const)("maps every %s phrase onto display towers with two flanking landmarks", (aspect, width, phrase) => {
  const cfg = neon(aspect);
  const source = new EmbeddedGlyphSource();
  for (const size of [8, 16, 24, 32, 48]) {
    cfg.typography.matrixSize = size;
    const city = cityForShow(cfg);
    const mapped = new FacadeMapper().map(city, Array.from(phrase, ch => source.rasterize(ch, size)), cfg.typography);
    expect(mapped.fallback).toBe("none");
    const displays = city.buildings.filter(b => b.isDisplay);
    expect(displays).toHaveLength(phrase.length);
    expect(mapped.placements.every(p => displays.some(b => b.id === p.buildingId))).toBe(true);
    if (size !== 16) continue;
    const { composition, theme } = city.blueprint!;
    const geom = computeSceneGeometry(city, width, 720, theme);
    expect(composition.skyline.filter(p => p.role === "landmark")).toHaveLength(2);
    expect("rail" in composition).toBe(false);
    for (const b of displays) expect(geom.buildingRects.get(b.id)).toBeDefined();
  }
});

it("keeps the neon blueprint exclusive to this layout", () => {
  const cfg = neon("9:16");
  expect(replyBase(cfg).city.layout).toBe(NEON_LAYOUT);
  expect(cityForShow({ ...cfg, theme: "winter-letter" }).blueprint).toBeUndefined();
  cfg.city.layout = "skyline";
  expect(cityForShow(cfg).blueprint).toBeUndefined();
});

it("stays in sync after seeking and independent export", async () => {
  const cfg = neon("4:5");
  const canvas = createCanvas(288, 360);
  const engine = new CityLightEngineImpl(canvas);
  try {
    await engine.load(cfg);
    expect(engine.layout).toBe(NEON_LAYOUT);
    expect(engine.schedule!.totalMs).toBe(planSchedule(cfg).totalMs);
    const pixels = () => canvas.getContext("2d").getImageData(0, 0, 288, 360).data;
    engine.renderAt(1500);
    expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
    const first = pixels();
    engine.renderAt(300);
    engine.renderAt(1500);
    expect(pixels().every((v, i) => v === first[i])).toBe(true);
    const frame = await renderFrameExportCanvas(cfg, 1500, 288, 360, 1);
    const exported = frame.getContext("2d").getImageData(0, 0, 288, 360).data;
    expect(first.every((v, i) => v === exported[i])).toBe(true);
  } finally { engine.destroy(); }
});
