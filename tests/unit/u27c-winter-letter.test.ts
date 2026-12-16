import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { WINTER_LAYOUT, roofEnvelope } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { winterTrain } from "../../src/engine/renderer/winterTrain";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));

function winter(aspect: string) {
  const cfg = createDefaultShowConfig();
  cfg.theme = "winter-letter";
  cfg.city.layout = WINTER_LAYOUT;
  cfg.aspectRatio = aspect;
  cfg.scenes = [{ text: "想你" }];
  cfg.playback.mode = "whole";
  return cfg;
}

it.each([["16:9", 4], ["1:1", 3], ["9:16", 2], ["4:5", 2]] as const)(
  "keeps the %s winter skyline clear of text and reserves pitched roofs", (aspect, count) => {
    const cfg = winter(aspect);
    for (const size of [8, 16, 24, 32, 48]) {
      cfg.typography.matrixSize = size;
      const city = cityForShow(cfg);
      const displays = city.buildings.filter(b => b.isDisplay);
      expect(displays).toHaveLength(count);
      for (const b of city.buildings) {
        expect(b.winterRoof?.kind).toBe(b.isDisplay ? "hip" : "gable");
        expect(roofEnvelope(b)).toBe(b.height + b.winterRoof!.rise);
      }
      for (const b of displays) {
        expect(b.windowCols).toBeGreaterThanOrEqual(size);
        expect(b.windowRows).toBeGreaterThanOrEqual(size);
      }
    }
    expect(replyBase(cfg).city.layout).toBe(WINTER_LAYOUT);
    expect(cityForShow({ ...cfg, theme: "midnight-gold" }).blueprint).toBeUndefined();
  },
);

it("keeps the train on the near shore and replays a seek exactly", () => {
  const at = (ms: number) => winterTrain(ms, 405, 720, 690);
  const first = at(1500);
  expect(first.every(([, y]) => y > 720 * 0.785)).toBe(true);
  expect(at(4000)).not.toEqual(first);
  expect(at(1500)).toEqual(first);
});

it("wraps outside the portrait frame even with camera overscan", () => {
  const width = 405;
  const s = width * 1.35 / 720;
  const wrap = (width * 0.76 + 132 * s) * 13500 / width;
  // First two boxes are the continuous rails.
  const cars = (ms: number) => winterTrain(ms, width, 720, 690).slice(2);
  expect(cars(wrap - 1).every(([x]) => x > width * 1.1)).toBe(true);
  expect(cars(wrap + 1).every(([, , right]) => right < -width * 0.1)).toBe(true);
});

it("matches winter playback and independent poster export at the same time", async () => {
  const cfg = winter("4:5");
  const canvas = createCanvas(288, 360);
  const engine = new CityLightEngineImpl(canvas);
  try {
    await engine.load(cfg);
    expect(engine.layout).toBe(WINTER_LAYOUT);
    expect(engine.schedule!.totalMs).toBe(planSchedule(cfg).totalMs);
    engine.renderAt(1500);
    expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
    const frame = await renderFrameExportCanvas(cfg, 1500, 288, 360, 1);
    const reference = frame.getContext("2d").getImageData(0, 0, 288, 360).data;
    const actual = canvas.getContext("2d").getImageData(0, 0, 288, 360).data;
    expect(actual.every((v, i) => v === reference[i])).toBe(true);
  } finally { engine.destroy(); }
});
