import { expect, test } from "@playwright/test";

// U26f stage 3: `?renderer=world` draws the U28b letter in world space and
// hands every other show (and every page without the flag) to the
// production renderer.
async function run(page: import("@playwright/test").Page, aspect: string, size: [number, number], wait = 60000) {
  return page.evaluate(async ({ aspect, size, wait }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "midnight-gold-v1";
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    letter.aspectRatio = aspect;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = size;
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(letterConfig(letter));
      // The chunk and the world show load in the background.
      let waited = 0;
      engine.renderAt(5000);
      while (engine.rendererBackend !== "world" && !engine.worldFallback && waited < wait) {
        await new Promise((r) => setTimeout(r, 250));
        waited += 250;
        engine.renderAt(5000);
      }
      const backend = engine.rendererBackend;
      const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
      const a = at(12000), b = at(20000), again = at(12000);
      const drawn = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let lit = 0;
      for (let i = 0; i < drawn.length; i += 4) if (drawn[i]! + drawn[i + 1]! + drawn[i + 2]! > 60) lit++;
      return { backend, why: engine.worldFallback, back: engine.rendererBackend, stable: a === again, moves: a !== b, lit: lit / (drawn.length / 4) };
    } finally { engine.destroy(); }
  }, { aspect, size, wait });
}

test("the world renderer draws the letter in 16:9 and replays frames exactly", async ({ page }) => {
  await page.goto("/?renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  test.setTimeout(120_000);
  const r = await run(page, "16:9", [640, 360]);
  expect(r.backend).toBe("world");
  expect(r.back).toBe("world");
  expect(r.stable).toBe(true);
  expect(r.moves).toBe(true);
  expect(r.lit).toBeGreaterThan(0.2);
});

test("a frame shape whose letter is paged differently keeps the production renderer", async ({ page }) => {
  await page.goto("/?renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  test.setTimeout(120_000);
  const r = await run(page, "9:16", [360, 640]);
  expect(r.backend).not.toBe("world");
  expect(r.why).toMatch(/timeline differs/);
  expect(r.lit).toBeGreaterThan(0.1);
});

test("without the flag the world renderer is never used", async ({ page }) => {
  await page.goto("/");
  const r = await run(page, "16:9", [640, 360], 0);
  expect(r.backend).not.toBe("world");
});
