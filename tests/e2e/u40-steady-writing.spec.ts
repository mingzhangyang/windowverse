import { expect, test } from "@playwright/test";

// The camera drifts all through the letter, by less than a pixel a frame.
// Every lamp stays as it is here and only the camera moves, so each written
// window must keep sending out the same light, wherever its edges and its
// glazing bars fall on the pixels. 静夜留白 has no drift.
// The limits are percent of its light a window gains or loses in a quarter of a
// second. While the edges of the lit glass were cut at the pixel, the five
// cities stood at 7.1, 3.1, 4.9, 2.2 and 4.0; now at 1.4, .5, .5, 1.3 and .9.
for (const [city, limit] of [["midnight-gold-v1", 2], ["winter-letter-v1", 1], ["harbor-lights-v1", 1], ["moonlit-city-v1", 1.7], ["neon-future-v1", 1.4]] as const) test(`${city}: the writing burns steadily while the camera drifts`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const r = await page.evaluate(async (city) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { currentGpu } = await load("/src/engine/renderer/world/gpu.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = city; letter.theme = city.replace(/-v1$/, ""); letter.textFit = "1"; letter.camera.track = "2"; letter.sender = "北";
    const [W, H] = [960, 540], canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [W, H];
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load({ ...letterConfig(letter), aspectRatio: "16:9" });
      if (!await engine.prepareWorld()) throw Error(engine.worldFallback);
      engine.renderAt(17000);
      const { renderer, scene, canvas: drawn } = currentGpu();
      const frame = scene.engine.frameAt(17000).frame;
      const keys = [...frame.lit as Map<string, { isText: boolean }>].filter(([, lamp]) => lamp.isText).map(([key]) => key);
      const ctx = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true })!;
      type Rect = { x: number; y: number; w: number; h: number };
      // Half the wall between two windows, so that a cell holds all of one's light.
      const gap = (rects: Rect[], at: "x" | "y", size: "w" | "h") => {
        const v = rects.map((q) => q[at]).sort((a, b) => a - b), least = rects[0]![size];
        return (Math.min(...v.slice(1).map((p, i) => p - v[i]!).filter((d) => d > least * .9)) - least) / 2;
      };
      const light: number[][] = [];
      let area = 0;
      for (let t = 14000; t <= 15750; t += 250) {
        renderer.draw(frame, t, scene.track, false, { kind: "clear", intensity: 0 });
        ctx.drawImage(drawn, 0, 0);
        const px = ctx.getImageData(0, 0, W, H).data, at: Map<string, Rect> = renderer.paneRects(scene.track, t, keys);
        const rects = [...at.values()], gx = gap(rects, "x", "w"), gy = gap(rects, "y", "h");
        area = rects[0]!.w * rects[0]!.h;
        keys.forEach((key, n) => {
          const q = at.get(key)!, [a, b, c, d] = [q.x - gx, q.y - gy, q.x + q.w + gx, q.y + q.h + gy];
          let sum = 0;
          for (let y = Math.floor(b); y < d; y++) for (let x = Math.floor(a); x < c; x++) {
            const k = 4 * (y * W + x), part = (Math.min(c, x + 1) - Math.max(a, x)) * (Math.min(d, y + 1) - Math.max(b, y));
            sum += part * (.2126 * px[k]! ** 2 + .7152 * px[k + 1]! ** 2 + .0722 * px[k + 2]! ** 2) / 65025;
          }
          (light[n] ??= []).push(sum);
        });
      }
      const steps = light.flatMap((v) => { const mean = v.reduce((a, b) => a + b) / v.length; return v.slice(1).map((l, i) => 100 * Math.abs(l - v[i]!) / mean); });
      return { panes: keys.length, light: light.flat().reduce((a, b) => a + b) / light.flat().length / area, mean: steps.reduce((a, b) => a + b) / steps.length };
    } finally { engine.destroy(); }
  }, city);
  expect(r.panes).toBeGreaterThan(50);
  expect(r.light).toBeGreaterThan(.2); // the writing is there, and bright
  expect(r.mean).toBeLessThan(limit);
});
