import { expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { renderFrameExportCanvas } from "../../src/app/frameExport";

setCanvasFactory((w, h) => createCanvas(w, h));

for (const settings of [{ quality: 2 as const, reducedMotion: false }, { quality: 0 as const, reducedMotion: true }]) {
  it(`current frame export preserves quality=${settings.quality} reducedMotion=${settings.reducedMotion}`, async () => {
    const cfg = { ...createDefaultShowConfig(), seed: 42 };
    const direct = createCanvas(480, 270);
    const engine = new CityLightEngineImpl(direct as never);
    await engine.load(cfg);
    engine.quality.level = settings.quality;
    engine.lowMotion = settings.reducedMotion;
    engine.renderAt(1600);
    const expected = Array.from(direct.getContext("2d").getImageData(0, 0, 480, 270).data);
    engine.destroy();
    const exported = await renderFrameExportCanvas(cfg, 1600, 480, 270, 1, settings);
    const actual = Array.from(exported.getContext("2d")!.getImageData(0, 0, 480, 270).data);
    expect(actual).toEqual(expected);
  });
}
