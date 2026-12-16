import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { NOIR_LAYOUT } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));

function noir(aspect: string) {
  const cfg = createDefaultShowConfig();
  cfg.theme = "minimal-noir";
  cfg.city.layout = NOIR_LAYOUT;
  cfg.aspectRatio = aspect;
  cfg.playback.mode = "whole";
  cfg.scenes = [{ text: "想你" }];
  return cfg;
}

it.each([
  ["16:9", "我想你了"], ["1:1", "我想你"], ["9:16", "想你"], ["4:5", "想你"],
] as const)("keeps the %s display centered between windowless silhouettes", (aspect, phrase) => {
  const cfg = noir(aspect);
  const source = new EmbeddedGlyphSource();
  for (const size of [8, 16, 24, 32, 48]) {
    cfg.typography.matrixSize = size;
    const city = cityForShow(cfg);
    const mapped = new FacadeMapper().map(city, Array.from(phrase, ch => source.rasterize(ch, size)), cfg.typography);
    expect(mapped.fallback).toBe("none");
    const displays = city.buildings.filter(b => b.isDisplay);
    expect(displays).toHaveLength(phrase.length);
    expect(mapped.placements.every(p => displays.some(b => b.id === p.buildingId))).toBe(true);
    const solids = city.buildings.filter(b => !b.isDisplay);
    expect(solids.every(b => b.windows.length === 0 && !b.windowRows && !b.windowCols)).toBe(true);
    const towers = solids.filter(b => b.noirVolume === "monolith");
    expect(towers).toHaveLength(1);
    expect(towers[0]!.height).toBeGreaterThan(displays[0]!.height);
    expect(towers[0]!.x + towers[0]!.width).toBeLessThan(displays[0]!.x);
    expect(solids.some(b => b.noirVolume === "plinth" && b.height <= 54)).toBe(true);
    const { composition } = city.blueprint!;
    expect(composition.camera).toEqual({ maxZoom: 1, maxPanX: 0, maxPanY: 0 });
    const last = displays[displays.length - 1]!;
    expect(Math.abs(displays[0]!.x + last.x + last.width - composition.worldWidth)).toBeLessThanOrEqual(6);
  }
});

it("preserves Still Night in replies and leaves other layouts alone", () => {
  const cfg = noir("9:16");
  expect(replyBase(cfg).city.layout).toBe(NOIR_LAYOUT);
  expect(cityForShow({ ...cfg, theme: "winter-letter" }).blueprint).toBeUndefined();
  cfg.city.layout = "skyline";
  expect(cityForShow(cfg).blueprint).toBeUndefined();
});

it("reproduces the still composition after seeking and independent export", async () => {
  const cfg = noir("4:5");
  const canvas = createCanvas(288, 360);
  const engine = new CityLightEngineImpl(canvas);
  try {
    await engine.load(cfg);
    expect(engine.layout).toBe(NOIR_LAYOUT);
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
