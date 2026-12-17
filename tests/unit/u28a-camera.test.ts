import { createCanvas } from "@napi-rs/canvas";
import { expect, it } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { IDENTITY_CAMERA, letterCameraAt, openingZoom } from "../../src/engine/renderer/camera";
import { setCanvasFactory, type CanvasLike } from "../../src/engine/renderer/canvasFactory";
import { directLetter } from "../../src/letter/director";
import { createLetter } from "../../src/letter/document";

function letterFor(text: string) {
  const letter = createLetter([text], 20261129);
  letter.cityId = GOLD_LAYOUT;
  letter.textFit = "1";
  return letter;
}

it("reveals the skyline before text, then pans, pushes, rises and holds", () => {
  expect(openingZoom(0)).toBeGreaterThan(openingZoom(.5));
  expect(openingZoom(.9)).toBe(1);
  const limits = { maxZoom: 1.06, maxPanX: .02, maxPanY: .025 };
  const at = (p: number) => letterCameraAt(p, limits, false);
  expect(at(0)).toEqual(IDENTITY_CAMERA);
  expect(at(.4).panX).toBeGreaterThan(at(.1).panX);
  expect(at(.7).zoom).toBeGreaterThan(at(.4).zoom);
  expect(at(.9).panY).toBeGreaterThan(at(.7).panY);
  expect(at(.9)).toEqual(at(1));
  expect(letterCameraAt(.98, limits, true)).toEqual(IDENTITY_CAMERA);
});

it("respects manual lenses, historical letters and the runtime motion switch", async () => {
  const letter = letterFor("我想你了");
  expect(directLetter({ ...letter, textFit: undefined }).config.camera.mode).toBe("push-in");
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    await engine.load(directLetter(letter).config);
    const t = engine.durationMs - 100;
    expect(engine.cameraAtTime(t).zoom).toBeGreaterThan(1);
    engine.lowMotion = true;
    expect(engine.cameraAtTime(t)).toEqual(IDENTITY_CAMERA);
    expect(engine.momentAt(900).ambientMix).toBeGreaterThan(0);
    engine.lowMotion = false;
    letter.camera.mode = "fixed";
    await engine.load(directLetter(letter).config);
    expect(engine.cameraAtTime(t)).toEqual(IDENTITY_CAMERA);
  } finally { engine.destroy(); }
});

it.each(["我想你了", "I miss you."])("reproduces the same pixels after seek, skip, replay and export for %s", async text => {
  setCanvasFactory((w, h) => createCanvas(w, h));
  const canvas = createCanvas(256, 144);
  const pixels = (c: CanvasLike) => c.getContext("2d").getImageData(0, 0, 256, 144).data as Uint8ClampedArray;
  const engine = new CityLightEngineImpl(canvas, true);
  try {
    const config = directLetter(letterFor(text)).config;
    await engine.load(config);
    const city = engine.city;
    const body = engine.openingMs + engine.schedule!.totalMs * .5;
    engine.seekInCycle(body);
    expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
    for (const t of [0, 880, engine.openingMs, body]) {
      engine.seekInCycle(t);
      const expected = pixels(canvas);
      engine.seek(engine.durationMs);
      if (t === 0) { engine.replay(); engine.pause(); }
      else engine.seek(t);
      expect(pixels(canvas).every((x, i) => x === expected[i])).toBe(true);
      const exported = await renderFrameExportCanvas(config, t, 256, 144, 1,
        { presentation: true, quality: engine.quality.level, reducedMotion: false });
      expect(pixels(exported).every((x, i) => x === expected[i])).toBe(true);
    }
    expect(engine.city).toBe(city);
    expect(engine.stats.cityGenerations).toBe(1);
  } finally { engine.destroy(); setCanvasFactory(null); }
}, 20000);
