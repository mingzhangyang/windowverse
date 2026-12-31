import { expect, test } from "@playwright/test";

// A page of writing fades out in every city, and some fade in. Camera and clock
// stand still here and only the written lamps are turned down, step by step:
// the windows must follow them down, without a step back up on the way. Close
// steps where a formula once changed over, and a small frame: a rasterizer on
// a busy machine takes seconds for each.
const LEVELS = [1, .9, .8, .75, .7, .65, .6, .55, .5, .45, .4, .35, .3, .15, 0];
for (const city of ["midnight-gold-v1", "winter-letter-v1", "harbor-lights-v1", "moonlit-city-v1", "neon-future-v1", "minimal-noir-v1"]) test(`${city}: the writing fades without a flash`, async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const light = await page.evaluate(async ({ city, levels }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { currentGpu } = await load("/src/engine/renderer/world/gpu.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = city; letter.theme = city.replace(/-v1$/, ""); letter.textFit = "1"; letter.camera.track = "2"; letter.sender = "北";
    const [W, H] = [480, 270], canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [W, H];
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load({ ...letterConfig(letter), aspectRatio: "16:9" });
      if (!await engine.prepareWorld()) throw Error(engine.worldFallback);
      engine.renderAt(17000);
      const { renderer, scene, canvas: drawn } = currentGpu();
      type Lamp = { brightness: number; color: string; isText: boolean };
      const frame = scene.engine.frameAt(17000).frame, lit = [...frame.lit as Map<string, Lamp>], keys = lit.filter(([, lamp]) => lamp.isText).map(([key]) => key);
      const ctx = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true })!;
      const rects = [...(renderer.paneRects(scene.track, 17000, keys) as Map<string, { x: number; y: number; w: number; h: number }>).values()];
      const at = (level: number) => {
        renderer.draw({ ...frame, lit: new Map(lit.map(([key, lamp]) => [key, lamp.isText ? { ...lamp, brightness: level } : lamp])) }, 17000, scene.track, false, { kind: "clear", intensity: 0 });
        ctx.drawImage(drawn, 0, 0);
        const px = ctx.getImageData(0, 0, W, H).data;
        let sum = 0, n = 0;
        for (const q of rects) for (let y = Math.floor(q.y); y < q.y + q.h; y++) for (let x = Math.floor(q.x); x < q.x + q.w; x++, n++) {
          const k = 4 * (y * W + x);
          sum += (.2126 * px[k]! ** 2 + .7152 * px[k + 1]! ** 2 + .0722 * px[k + 2]! ** 2) / 65025;
        }
        return sum / n;
      };
      return levels.map(at);
    } finally { engine.destroy(); }
  }, { city, levels: LEVELS });
  const steps = light.slice(1).map((l, i) => (light[i]! - l) / light[0]!);
  expect(light.at(-1)! / light[0]!).toBeLessThan(.25); // out at the end
  // Where the formula changed over at half light, five cities jumped up by .11 to .19.
  expect(Math.min(...steps)).toBeGreaterThan(-.002);
  expect(Math.max(...steps.slice(2, 12))).toBeLessThan(.12); // nor does it drop at once
});
