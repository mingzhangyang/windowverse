import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { NEON_LAYOUT, roofEnvelope } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { neonRail, stationFronts } from "../../src/engine/renderer/neonRail";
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
] as const)("keeps the %s train, track and stations clear of the message", (aspect, width, phrase) => {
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
    const stations = stationFronts(composition, geom, width, 720);
    expect(stations.length).toBeGreaterThan(0);
    expect(composition.skyline.filter(p => p.district === "interchange")).toHaveLength(2);
    for (let ms = 0; ms <= 8000; ms += 250) {
      const strokes = neonRail(composition.rail!, ms, width, 720).concat(stations);
      for (const b of displays) {
        const rect = geom.buildingRects.get(b.id)!;
        const roof = geom.horizon - roofEnvelope(b) * geom.scaleY;
        expect(strokes.every(([x, y, x2, y2, r]) =>
          x2 + r < rect.x || x - r > rect.x + rect.w || Math.max(y, y2) + r < roof)).toBe(true);
      }
    }
  }
});

it("repeats after eight seconds and keeps the rail exclusive to this layout", () => {
  const cfg = neon("9:16");
  const rail = cityForShow(cfg).blueprint!.composition.rail!;
  const at = (ms: number) => neonRail(rail, ms, 405, 720);
  expect(at(1000)).not.toEqual(at(0));
  expect(at(9000)).toEqual(at(1000));
  expect(replyBase(cfg).city.layout).toBe(NEON_LAYOUT);
  expect(cityForShow({ ...cfg, theme: "winter-letter" }).blueprint).toBeUndefined();
  cfg.city.layout = "skyline";
  expect(cityForShow(cfg).blueprint).toBeUndefined();
});

it("keeps the train in sync after seeking and independent export", async () => {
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
