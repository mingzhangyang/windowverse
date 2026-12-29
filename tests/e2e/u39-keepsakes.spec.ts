import { expect, test } from "@playwright/test";
import { decodeSharedShow } from "../../src/sharing/letter";
import { blankLetter, sealLetter } from "./composer";

// Words the writer hides in a room by the first window (docs/KEEPSAKES.md).

test("hidden words are written with the letter and travel in its link", async ({ page }) => {
  const input = await blankLetter(page);
  await input.fill("想你了");
  await page.locator("#lightCity").click();
  const hidden = page.locator("#keepsake");
  await expect(hidden).toHaveValue("");
  await expect(page.locator("#keepsakeNote")).not.toBeEmpty();
  await hidden.fill("老地方见");
  const { encoded } = await sealLetter(page);
  const { config, letter } = await decodeSharedShow(encoded);
  expect(config.keepsake).toBe("老地方见");
  expect(letter?.keepsake).toBe("老地方见");
});

test("they are seen as the camera pulls away, and nowhere else", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const shots = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter } = await load("/src/letter/document.ts");
    const { directLetter } = await load("/src/letter/director.ts");
    const out = [];
    for (const keepsake of [undefined, "老地方见", "7.11"]) {
      const letter = createLetter(["我想你了"], 20261129);
      Object.assign(letter, { cityId: "winter-letter-v1", theme: "winter-letter", textFit: "1", keepsake });
      letter.camera.track = "2";
      const canvas = Object.assign(document.createElement("canvas"), { width: 960, height: 540 });
      const engine = new CityLightEngineImpl(canvas, true);
      try {
        await engine.load(directLetter(letter).config);
        for (let waited = 0; engine.rendererBackend !== "world" && !engine.worldFallback && waited < 60000; waited += 100) {
          engine.renderAt(17000);
          await new Promise((r) => setTimeout(r, 100));
        }
        const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
        out.push({ why: engine.worldFallback, near: at(4600), writing: at(17000), durationMs: engine.durationMs });
      } finally { engine.destroy(); }
    }
    return out;
  });
  expect(shots.map((s) => s.why)).toEqual([null, null, null]);
  expect(new Set(shots.map((s) => s.near)).size).toBe(3);
  expect(new Set(shots.map((s) => s.writing)).size).toBe(1);
  expect(new Set(shots.map((s) => s.durationMs)).size).toBe(1);
});
