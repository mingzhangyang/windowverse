import { expect, test } from "@playwright/test";

test("the harbour beam sweeps through fog without washing out the letter", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=world&materials=1");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const root = "/src/engine/renderer/world/";
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createRenderer } = await load(root + "renderer.ts");
    const { dress, pixelGlyphs, PIXEL_MATRIX } = await load(root + "port/kit.ts");
    const { letterShow } = await load("/experiments/u26f-world-city/show.ts");
    const cfg = letterShow("16:9", false, "harbor-lights-v1");
    const engine = new CityLightEngineImpl(undefined, true);
    const canvas = document.createElement("canvas");
    const w = canvas.width = 640, h = canvas.height = 360;
    const renderer = createRenderer(canvas), gl = renderer.gl;
    try {
      engine.glyphs = await pixelGlyphs(cfg, () => undefined);
      await engine.load({ ...cfg, typography: { ...cfg.typography, matrixSize: PIXEL_MATRIX } });
      renderer.setCity(engine.city, dress(engine.city, engine.units));
      // Freeze the same light atlas and camera. Only the environmental
      // clock runs, from east to west, first in clear air and then in fog.
      const { frame } = engine.frameAt(17000);
      const centers: number[] = [];
      for (const [key, r] of renderer.paneRects("fixed", 0)) {
        if (frame.lit.get(key)?.isText) centers.push(4 * (w * (h - 1 - Math.floor(r.y + r.h / 2)) + Math.floor(r.x + r.w / 2)));
      }
      const read = (ms: number, kind: string) => {
        renderer.draw(frame, ms, "fixed", false, { kind, intensity: 1 });
        const data = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      // Luma of the displayed 8-bit sRGB samples, in code values.
      const luma = (data: Uint8Array, i: number) => .2126 * data[i]! + .7152 * data[i + 1]! + .0722 * data[i + 2]!;
      return ["clear", "fog"].map(kind => {
        const a = read(2000, kind), b = read(6000, kind);
        let changed = 0;
        for (let i = w * h * 3; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) > 40) changed++;
        return {
          changed, count: centers.length,
          average: centers.reduce((sum, i) => sum + luma(a, i), 0) / centers.length,
          maxDelta: Math.max(...centers.map(i => Math.abs(luma(a, i) - luma(b, i)))),
        };
      });
    } finally { renderer.destroy(); engine.destroy(); }
  });
  console.log(result);
  for (const { changed, count, average, maxDelta } of result) {
    expect(changed).toBeGreaterThan(50);
    expect(count).toBeGreaterThan(100);
    expect(average).toBeGreaterThan(160);
    expect(maxDelta).toBeLessThan(8);
  }
});
