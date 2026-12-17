import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeSharedShow } from "../../src/sharing/letter";
import { createCanvas } from "@napi-rs/canvas";
import { expect, it, vi } from "vitest";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { BLUEPRINT_THEMES, GOLD_LAYOUT, NOIR_LAYOUT } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { IDENTITY_CAMERA, letterCameraAt, openingZoom } from "../../src/engine/renderer/camera";
import { setCanvasFactory, type CanvasLike } from "../../src/engine/renderer/canvasFactory";
import { directLetter } from "../../src/letter/director";
import { createLetter, letterConfig } from "../../src/letter/document";

function letterFor(text: string) {
  const letter = createLetter([text], 20261129);
  letter.cityId = GOLD_LAYOUT;
  letter.textFit = "1";
  letter.camera.track = "1";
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

it.each([["我想你了", "1"], ["I miss you.", "1"], ["我想你了", "2"], ["I miss you.", "2"]] as const)(
  "reproduces the same pixels after seek, skip, replay and export for %s track %s", async (text, track) => {
  setCanvasFactory((w, h) => createCanvas(w, h));
  const canvas = createCanvas(256, 144);
  const pixels = (c: CanvasLike) => c.getContext("2d").getImageData(0, 0, 256, 144).data as Uint8ClampedArray;
  const engine = new CityLightEngineImpl(canvas, true);
  try {
    const letter = letterFor(text);
    letter.camera.track = track;
    letter.sender = "北";
    const config = directLetter(letter).config;
    await engine.load(config);
    const city = engine.city;
    const body = engine.openingMs + engine.schedule!.totalMs * .5;
    engine.seekInCycle(body);
    expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
    for (const t of [0, 880, engine.openingMs, body, engine.durationMs - 500]) {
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

it("keeps pre-track U27d links on the mood camera and round-trips the new opt-in", async () => {
  const letter = letterFor("我想你了");
  const share = async () => decodeSharedShow(await encodeShowConfig(letterConfig(letter)));
  expect((await share()).config.camera).toEqual({ mode: "auto", track: "1" });
  delete letter.camera.track;
  expect((await share()).config.camera).toEqual({ mode: "push-in" });
});

it.each(Object.entries(BLUEPRINT_THEMES))("respects the opening policy for %s", async (layout, theme) => {
  setCanvasFactory((w, h) => createCanvas(w, h));
  const letter = letterFor("我想你了");
  letter.cityId = layout;
  letter.theme = theme;
  const engine = new CityLightEngineImpl(createCanvas(320, 180), true);
  try {
    await engine.load(directLetter(letter).config);
    const renderer = engine["renderer"]!;
    const crop = vi.spyOn(renderer, "cropOpening");
    engine.renderAt(0);
    expect(crop).toHaveBeenCalledTimes(layout === NOIR_LAYOUT ? 0 : 1);
    engine.lowMotion = true;
    crop.mockClear();
    const render = vi.spyOn(renderer, "renderFrame");
    engine.renderAt(0);
    expect(crop).not.toHaveBeenCalled();
    expect(render.mock.calls[0]![2]?.guardShore).toBe(false);
  } finally { engine.destroy(); setCanvasFactory(null); }
});

it("caches an empty pane search until a new show loads", async () => {
  setCanvasFactory((w, h) => createCanvas(w, h));
  const engine = new CityLightEngineImpl(createCanvas(240, 135), true);
  try {
    const config = directLetter(letterFor("我")).config;
    await engine.load(config);
    const search = vi.spyOn(engine as unknown as { focusPane(): string | undefined }, "focusPane")
      .mockReturnValue(undefined);
    engine.renderAt(0);
    engine.renderAt(200);
    expect(search).toHaveBeenCalledTimes(1);
    await engine.load(config);
    engine.renderAt(300);
    expect(search).toHaveBeenCalledTimes(2);
  } finally { engine.destroy(); setCanvasFactory(null); }
});

it("centres the sash on the corrected display pane after a safety clamp", async () => {
  setCanvasFactory((w, h) => createCanvas(w, h));
  const canvas = createCanvas(400, 225);
  const engine = new CityLightEngineImpl(canvas, true);
  try {
    await engine.load(directLetter(letterFor("我")).config);
    engine.renderAt(0);
    const renderer = engine["renderer"]!;
    const key = engine["openingPane"]!;
    const geom = renderer["geom"]!;
    const r = geom.winGeom.get(key)!;
    renderer.lastCameraClamp!.effective = { zoom: .8, panX: .1, panY: -.1 };
    const draw = vi.spyOn(canvas.getContext("2d"), "drawImage");
    renderer.cropOpening(key, 2);
    const [, x, y] = draw.mock.calls[0]!;
    expect(x).toBeCloseTo((200 + (r.x + r.w / 2 - 200) * .88 + 24) / 2);
    expect(y).toBeCloseTo((geom.horizon + (r.y + r.h / 2 - geom.horizon) * .88 - 13.5) / 2);
  } finally { engine.destroy(); setCanvasFactory(null); }
});
