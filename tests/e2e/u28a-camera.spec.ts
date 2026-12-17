import { expect, test } from "@playwright/test";

test("WebGL2 opening follows the neon palette and replays after seeking", async ({ page }) => {
  await page.goto("/?renderer=webgl");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter } = await load("/src/letter/document.ts");
    const { directLetter } = await load("/src/letter/director.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "neon-future-v1";
    letter.theme = "neon-future";
    letter.textFit = "1";
    letter.camera.track = "1";
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(directLetter(letter).config);
      engine.renderAt(0);
      const first = canvas.toDataURL();
      const key = engine.openingPane;
      const pane = engine.renderer.geom.winGeom.get(key);
      const pixel = canvas.getContext("2d")!.getImageData(
        pane.x + pane.w / 2 - pane.w * 4, pane.y + pane.h / 2, 1, 1).data;
      engine.seek(engine.openingMs);
      const revealed = first !== canvas.toDataURL();
      engine.seek(0);
      return { backend: engine.rendererBackend, cyan: pixel[2]! > pixel[0]!, revealed, replay: first === canvas.toDataURL() };
    } finally { engine.destroy(); }
  });
  expect(result).toEqual({ backend: "webgl2", cyan: true, revealed: true, replay: true });
});
