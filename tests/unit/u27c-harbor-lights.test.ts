import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { HARBOR_LAYOUT, roofEnvelope } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { sceneProjection } from "../../src/engine/renderer/composition";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { roofCode } from "../../src/engine/renderer/gl/glBackend";
import { harborBeam, harborBeamAnchor } from "../../src/engine/renderer/harborBeam";
import { getTheme } from "../../src/engine/themes/themes";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));

function harbor(aspect: string) {
  const cfg = createDefaultShowConfig();
  cfg.theme = "harbor-lights";
  cfg.city.layout = HARBOR_LAYOUT;
  cfg.aspectRatio = aspect;
  cfg.playback.mode = "whole";
  cfg.scenes = [{ text: "想你" }];
  return cfg;
}

it.each([
  ["16:9", 1280, "我想你了"], ["1:1", 720, "我想你"], ["9:16", 405, "想你"], ["4:5", 576, "想你"],
] as const)("keeps the %s beacon above the terminal and the word intact", (aspect, width, phrase) => {
  const cfg = harbor(aspect);
  const source = new EmbeddedGlyphSource();
  for (const size of [8, 16, 24, 32, 48]) {
    cfg.typography.matrixSize = size;
    const city = cityForShow(cfg);
    const { theme } = city.blueprint!;
    const height = 720;
    const g = sceneProjection(city, width, height, theme.water.band);
    const towers = city.buildings.filter(b => b.harborRoof?.kind === "lighthouse");
    expect(towers).toHaveLength(1);
    const tower = towers[0]!;
    expect(roofCode(tower, g.scaleY).kind).toBe(19);
    expect(tower.isDisplay).toBe(false);
    const beam = harborBeam(6000, width, height);
    const beamBottom = (tower.height + tower.harborRoof!.rise * 0.78) * g.scaleY - 1 - 1.8 * beam.halfWidth;
    const terminals = city.buildings.filter(b => b.isDisplay);
    expect(terminals).toHaveLength(phrase.length);
    for (const b of terminals) {
      expect(b.harborRoof?.kind).toBe("warehouse");
      expect(b.x + b.width).toBeLessThan(tower.x);
      expect(roofEnvelope(b)).toBe(b.height + b.harborRoof!.rise);
      expect(roofEnvelope(b) * g.scaleY).toBeLessThan(beamBottom);
    }
    const glyphs = Array.from(phrase, ch => source.rasterize(ch, size));
    const mapped = new FacadeMapper().map(city, glyphs, cfg.typography);
    expect(mapped.fallback).toBe("none");
    expect(mapped.placements.some(p => p.buildingId === tower.id)).toBe(false);
  }
});

it("projects one steady eight-second revolution from absolute time", () => {
  const at = (ms: number) => harborBeam(ms, 1280, 720);
  expect(at(0).facing).toBe(1);
  expect(at(2000).direction).toBe(1);
  expect(at(6000).direction).toBe(-1);
  expect(at(6000).length).toBeCloseTo(at(2000).length);
  expect(at(14000).length).toBeCloseTo(at(6000).length);
  expect(at(4000).facing).toBe(0);
});

it("keeps the legacy waterfront unchanged and inherits the new layout in replies", () => {
  const cfg = harbor("1:1");
  const old = getTheme(cfg.theme).water.reflectionAlpha;
  expect(cityForShow(cfg).blueprint!.theme.water.reflectionAlpha).toBeLessThan(old);
  expect(replyBase(cfg).city.layout).toBe(HARBOR_LAYOUT);
  expect(cityForShow({ ...cfg, theme: "winter-letter" }).blueprint).toBeUndefined();
  cfg.city.layout = "skyline";
  expect(cityForShow(cfg).blueprint).toBeUndefined();
  expect(getTheme(cfg.theme).water.reflectionAlpha).toBe(old);
});

it("reproduces the same lighthouse frame after seeking and in poster export", async () => {
  const cfg = harbor("4:5");
  const canvas = createCanvas(288, 360);
  const engine = new CityLightEngineImpl(canvas);
  try {
    await engine.load(cfg);
    expect(engine.units).toHaveLength(1);
    expect(engine.layout).toBe(HARBOR_LAYOUT);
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

it("places the beam on the lighthouse lens and skips it when the tower has no rectangle", () => {
  const city = cityForShow(harbor("16:9"));
  const geom = computeSceneGeometry(city, 1280, 720, city.blueprint!.theme);
  const tower = city.buildings.find(b => b.harborRoof?.kind === "lighthouse")!;
  const rect = geom.buildingRects.get(tower.id)!;
  const lens = harborBeamAnchor(city.buildings, geom)!;
  expect(lens.x).toBe(rect.x + rect.w / 2);
  expect(lens.y).toBeLessThan(rect.top);
  const missing = { ...geom, buildingRects: new Map([...geom.buildingRects].filter(([id]) => id !== tower.id)) };
  expect(harborBeamAnchor(city.buildings, missing)).toBeNull();
  expect(harborBeamAnchor(city.buildings.filter(b => b !== tower), geom)).toBeNull();
});
