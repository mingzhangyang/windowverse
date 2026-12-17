import { expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { BLUEPRINT_THEMES, GOLD_LAYOUT, roofEnvelope } from "../../src/engine/city/city";
import { displayFacades } from "../../src/engine/city/displayFacade";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { SCROLL_DIRECTIONS } from "../../src/engine/mapping/scroll";
import { createLetter, letterConfig, readLetter } from "../../src/letter/document";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";

function config() {
  const cfg = createDefaultShowConfig();
  cfg.city = { ...cfg.city, layout: GOLD_LAYOUT, textFit: "1" };
  cfg.playback.loop = false;
  return cfg;
}
function authored(cfg: ShowConfig) {
  return { ...cfg, city: { layout: cfg.city.layout, buildingCount: cfg.city.buildingCount } };
}

it("fits a later paragraph without repaginating the first or altering a historical show", async () => {
  const cfg = config();
  cfg.aspectRatio = "9:16";
  cfg.typography.matrixSize = 16;
  cfg.playback.mode = "whole";
  cfg.scenes = [{ text: "我" }, { text: "繁鬱" }];
  const history = authored(cfg);
  expect(planSchedule(history).segments.map(s => s.text)).toEqual(["我", "繁", "鬱"]);
  expect(planSchedule(cfg).segments.map(s => s.text)).toEqual(["我", "繁鬱"]);
  expect(cityForShow({ ...cfg, scenes: [cfg.scenes[0]!] }).blueprint!.composition.skyline)
    .not.toEqual(cityForShow(cfg).blueprint!.composition.skyline);

  const engine = new CityLightEngineImpl();
  try {
    await engine.load(cfg);
    const city = engine.city;
    const second = engine.schedule!.segments[1]!;
    const frame = engine.frameAt(second.startMs + second.enterMs).frame;
    expect(frame.textCount).toBeGreaterThan(0);
    expect(engine.units[1]!.map.fallback).toBe("none");
    engine.frameAt(engine.schedule!.segments[0]!.enterMs);
    expect(engine.frameAt(second.startMs + second.enterMs).frame).toEqual(frame);
    expect(engine.city).toBe(city);
    expect(engine.stats.cityGenerations).toBe(1);
  } finally { engine.destroy(); }
});

it("raises aligned display rows within the roof budget for a tall glyph", async () => {
  const cfg = config();
  cfg.aspectRatio = "9:16";
  cfg.typography.matrixSize = 16;
  cfg.playback.mode = "whole";
  cfg.scenes = [{ text: "A" }];
  cfg.glyphSnapshots = [{
    char: "A", size: 16, width: 12, height: 32, fontId: "test", glyphVersion: cfg.glyphVersion,
    data: Array(12 * 32).fill(1),
  }];
  const original = displayFacades(cityForShow(authored(cfg)));
  const engine = new CityLightEngineImpl();
  try {
    await engine.load(cfg);
    const city = engine.city!;
    expect(displayFacades(city).map(b => b.height)).toEqual(original.map(b => b.height + 28));
    expect(engine.units[0]!.map.placements).toHaveLength(12 * 32);
    expect(city.buildings.every(b => roofEnvelope(b) <= city.worldHeight)).toBe(true);
  } finally { engine.destroy(); }
});

it.each(SCROLL_DIRECTIONS)("agrees on the complete %s scroll with rectangular snapshots", async (direction) => {
  const cfg = config();
  cfg.aspectRatio = "4:5";
  cfg.playback.scrollDirection = direction;
  cfg.scenes = [{ text: "A♡" }, { text: "我想你了" }];
  cfg.glyphSnapshots = [{
    char: "A", size: 24, width: 28, height: 36, fontId: "test", glyphVersion: cfg.glyphVersion,
    data: Array(28 * 36).fill(1),
  }];
  const engine = new CityLightEngineImpl();
  try {
    await engine.load(cfg);
    expect(engine.schedule).toEqual(planSchedule(cfg));
    expect(engine.units.every(unit => unit.kind === "scroll")).toBe(true);
    const bounds = engine.textExtent(true)!;
    expect(Math.min(bounds.top, bounds.left)).toBeGreaterThan(0);
    expect(Math.max(bounds.bottom, bounds.right)).toBeLessThan(1);
    for (const segment of engine.schedule!.segments) {
      expect(engine.frameAt(segment.startMs).frame.textCount).toBe(0);
      expect(engine.frameAt(segment.startMs + segment.holdMs / 2).frame.textCount).toBeGreaterThan(0);
    }
    expect(engine.frameAt(engine.schedule!.totalMs).frame.textCount).toBe(0);
  } finally { engine.destroy(); }
});

it.each(["16:9", "1:1", "9:16", "4:5"])("keeps the %s skyline and reduces horizontal seam stretch", (aspect) => {
  for (const [layout, theme] of Object.entries(BLUEPRINT_THEMES)) {
    const cfg = config();
    cfg.city.layout = layout;
    cfg.theme = theme;
    cfg.aspectRatio = aspect;
    cfg.playback.latinUnits = "word";
    cfg.scenes = [{ text: "繁鬱龍♡" }, { text: "Hello, the city is still awake tonight!" }];
    const original = cityForShow(authored(cfg));
    const fitted = cityForShow(cfg);
    const seam = (city: typeof fitted) => displayFacades(city).slice(1).reduce((total, b, i) => {
      const left = displayFacades(city)[i]!;
      return total + b.windows[0]!.x + b.x - left.x - left.windows[left.windowCols - 1]!.x;
    }, 0);
    expect(seam(fitted)).toBeLessThan(seam(original));
    expect(fitted.buildings.filter(b => !b.isDisplay)).toEqual(original.buildings.filter(b => !b.isDisplay));
    expect(fitted.blueprint!.composition.camera).toEqual(original.blueprint!.composition.camera);
    expect(fitted.blueprint!.composition.horizon).toBe(original.blueprint!.composition.horizon);
    expect(fitted.buildings.every(b => roofEnvelope(b) <= fitted.worldHeight)).toBe(true);
    expect(cityForShow({ ...cfg, seed: 7 }).blueprint!.composition).toEqual(fitted.blueprint!.composition);
  }
});

it("keeps the sky-word path and carries the fit revision through share links", async () => {
  const cfg = config();
  cfg.playback.mode = "per-word";
  cfg.playback.latinUnits = "word";
  cfg.scenes = [{ text: "LOVE YOU" }, { text: "CELEBRATION" }];
  const engine = new CityLightEngineImpl();
  try {
    await engine.load(cfg);
    expect(engine.units.at(-1)).toMatchObject({ kind: "firework", text: "CELEBRATION" });
    expect(engine.units.at(-1)!.firework!.bounds.minY).toBeGreaterThan(0);
  } finally { engine.destroy(); }
  const letter = createLetter(["Hello, you!", "The city never sleeps."], cfg.seed);
  letter.cityId = GOLD_LAYOUT;
  letter.textFit = "1";
  const wire = await encodeShowConfig(letterConfig(letter));
  expect(readLetter(await decodeShowConfig(wire))).toMatchObject({ cityId: GOLD_LAYOUT, textFit: "1" });
  const oldWire = await encodeShowConfig(authored(cfg));
  expect((await decodeShowConfig(oldWire)).city.textFit).toBeUndefined();
});

it("rebuilds the Canvas 2D structure when switching between fits and matches a fresh export", async () => {
  setCanvasFactory((w, h) => createCanvas(w, h));
  const cfg = config();
  cfg.aspectRatio = "4:5";
  cfg.scenes = [{ text: "繁鬱龍♡" }, { text: "HI 520, the city is awake." }];
  const original = authored(cfg);
  const canvas = createCanvas(256, 320);
  const engine = new CityLightEngineImpl(canvas);
  try {
    for (const current of [original, cfg, original]) {
      await engine.load(current);
      const time = engine.schedule!.segments[0]!.holdMs / 2;
      engine.renderAt(time);
      expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
      const exported = await renderFrameExportCanvas(current, time, canvas.width, canvas.height, 1);
      const stagePixels = canvas.getContext("2d").getImageData(0, 0, 256, 320).data;
      const exportPixels = exported.getContext("2d").getImageData(0, 0, 256, 320).data;
      expect(stagePixels.every((value, i) => value === exportPixels[i])).toBe(true);
    }
    expect(engine.rendererStats!.structureBuilds).toBe(3);
  } finally { engine.destroy(); }
});
