import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer } from "../../src/engine/renderer/renderer";
import { CityGenerator } from "../../src/engine/city/city";
import { paintGlassBody } from "../../src/engine/renderer/glassPainter";
import { getTheme } from "../../src/engine/themes/themes";
import { FACADE_DIRECTION } from "../../src/engine/themes/facadeDirection";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

const alphaBelow = (data: Uint8ClampedArray, W: number, H: number, fromY: number) => {
  let max = 0;
  for (let y = fromY; y < H; y++) for (let x = 0; x < W; x++) max = Math.max(max, data[(y * W + x) * 4 + 3]!);
  return max;
};

describe("facade clarity · night glass", () => {
  it("keeps every glass detail inside the shaft when the floor pitch does not divide its height", () => {
    // Display heights are rows·14 + 6 world units: the last floor is partial.
    const theme = getTheme("midnight-gold");
    const W = 160, H = 400, horizon = 320, top = 6;
    for (let idx = 0; idx < 24; idx++) {
      const c = createCanvas(W, H), ctx = c.getContext("2d");
      paintGlassBody(ctx as unknown as CanvasRenderingContext2D, theme, { ...FACADE_DIRECTION["midnight-gold"].glass, streak: 0.4 }, {
        x: 20, top, w: 120, horizon, pitchY: 14, gapY: 4, unit: 1, idx, W: 200, lightRight: idx % 2 === 0, display: idx % 3 === 0,
      });
      const d = ctx.getImageData(0, 0, W, H).data;
      expect(alphaBelow(d, W, H, horizon)).toBe(0);
      for (let y = 0; y < H; y++) for (const x of [0, 19, 140, W - 1]) expect(d[(y * W + x) * 4 + 3]).toBe(0);
    }
  });

  it("leaves the water clear below the ground line in the cached structure (every glass theme)", () => {
    for (const id of ["midnight-gold", "neon-future", "moonlit-city", "harbor-lights"] as const) {
      const W = 960, H = 540;
      const city = new CityGenerator().generate(7, 18, "skyline", 16, W / H);
      const r = new CanvasRenderer(createCanvas(W, H) as never);
      r.setScene(city, id);
      const s = r as unknown as { structureCache: ReturnType<typeof createCanvas>; geom: { horizon: number } };
      // The cache may be supersampled: read it in its own pixels.
      const cw = s.structureCache.width, ch = s.structureCache.height, k = cw / W;
      const d = s.structureCache.getContext("2d").getImageData(0, 0, cw, ch).data;
      // the ground shadow line reaches one hairline below the horizon
      expect(alphaBelow(d, cw, ch, Math.ceil((s.geom.horizon + 2) * k))).toBe(0);
      r.destroy?.();
    }
  });
});
