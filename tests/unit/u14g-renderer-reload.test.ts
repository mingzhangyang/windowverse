import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { structureCacheKey } from "../../src/engine/renderer/renderer";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));
const W = 270, H = 480;
const makeCanvas = () => createCanvas(W, H);
const pixels = (canvas: ReturnType<typeof makeCanvas>) => new Uint8ClampedArray(canvas.getContext("2d").getImageData(0, 0, W, H).data);
const samePixels = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((value, i) => value === b[i]);

async function freshPixels(cfg: ShowConfig, time: number): Promise<Uint8ClampedArray> {
  const canvas = makeCanvas();
  const engine = new CityLightEngineImpl(canvas as never);
  try {
    await engine.load(cfg);
    engine.renderAt(time);
    return pixels(canvas);
  } finally { engine.destroy(); }
}

describe("U14g renderer reload", () => {
  it("rebuilds colliding portrait geometry and matches a fresh engine on A → B → A", async () => {
    const base = createDefaultShowConfig();
    const scroll: ShowConfig = {
      ...base, seed: 30, aspectRatio: "9:16", city: { layout: "skyline", buildingCount: 18 },
      scenes: [{ text: "HI" }], camera: { mode: "fixed" }, weather: { kind: "clear", intensity: 0 },
      playback: { ...base.playback, mode: "scroll", latinUnits: "letter", loop: false },
    };
    const sky: ShowConfig = {
      ...scroll, scenes: [{ text: "CELEBRATION" }],
      playback: { ...scroll.playback, mode: "per-char", latinUnits: "word" },
    };
    const canvas = makeCanvas();
    const engine = new CityLightEngineImpl(canvas as never);
    try {
      await engine.load(scroll);
      const a = engine.city!;
      const oldKey = structureCacheKey(a, W, H, scroll.theme);
      const timeA = engine.durationMs * 0.5;
      engine.renderAt(timeA);
      const expectedA = await freshPixels(scroll, timeA);
      expect(samePixels(pixels(canvas), expectedA)).toBe(true);
      const initialBuilds = engine.rendererStats!.structureBuilds;
      const initialStaticBuilds = engine.rendererStats!.staticBuilds;

      await engine.load(sky);
      const b = engine.city!;
      // Same old key, but different display heights/positions and window grids.
      expect(structureCacheKey(b, W, H, sky.theme)).toBe(oldKey);
      expect(b.buildings.map(t => [t.x, t.height, t.windowRows])).not.toEqual(a.buildings.map(t => [t.x, t.height, t.windowRows]));
      expect(engine.units.some(u => u.kind === "firework")).toBe(true);
      const timeB = engine.durationMs * 0.5;
      engine.renderAt(timeB);
      expect(engine.rendererStats!.structureBuilds).toBe(initialBuilds + 1);
      expect(samePixels(pixels(canvas), await freshPixels(sky, timeB))).toBe(true);

      await engine.load(scroll);
      engine.renderAt(timeA);
      expect(engine.rendererStats!.structureBuilds).toBe(initialBuilds + 2);
      expect(samePixels(pixels(canvas), expectedA)).toBe(true);

      // An equivalent regenerated city must still reuse the cached structure.
      await engine.load(scroll);
      engine.renderAt(timeA);
      expect(engine.rendererStats!.structureBuilds).toBe(initialBuilds + 2);
      expect(engine.rendererStats!.staticBuilds).toBe(initialStaticBuilds);
      expect(samePixels(pixels(canvas), expectedA)).toBe(true);
    } finally { engine.destroy(); }
  }, 30000);
});
