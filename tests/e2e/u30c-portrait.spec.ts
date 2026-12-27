import { expect, test } from "@playwright/test";

test("U30c keeps the portrait clock through resolution changes, rotation and renderer handoff", async ({ page }) => {
  test.setTimeout(120000);
  await page.route("**/u30c-test", r => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("/u30c-test");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const frames = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { letter } = await load("/experiments/u30c-portrait/study.ts");
    const { currentGpu } = await load("/src/engine/renderer/world/gpu.ts");
    const { setRendererPreference } = await load("/src/engine/renderer/gl/glSupport.ts");
    const { disableWorld, setWorldExplicit } = await load("/src/engine/renderer/world/support.ts");
    setRendererPreference("world");
    const canvas = Object.assign(document.createElement("canvas"), { width: 720, height: 1280 });
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      const show = letter("9:16");
      await engine.load(show.config);
      if (!await engine.prepareWorld()) throw Error("World unavailable");
      const schedule = engine.schedule;
      const gl = currentGpu().renderer.gl;
      const read = () => ({
        backend: engine.rendererBackend, buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        same: engine.schedule === schedule && JSON.stringify(schedule) === JSON.stringify(show.schedule),
        duration: engine.durationMs, position: engine.elapsedMs,
        content: engine.transportAt(engine.elapsedMs).unit.text === show.schedule.segments[0].text,
        lit: engine.lastFrame.textCount > 0,
      });
      engine.seek(16000);
      const full = read();
      setWorldExplicit(false);
      engine.qualityPin = 2;
      engine.renderAt(engine.elapsedMs);
      const smaller = read();
      engine.resize(1280, 720);
      const rotated = read();
      engine.resize(320, 568);
      setRendererPreference("2d");
      disableWorld("U30c handoff");
      engine.renderAt(engine.elapsedMs);
      return [full, smaller, rotated, read()];
    } finally { engine.destroy(); }
  });
  expect(frames.map(f => f.backend)).toEqual(["world", "world", "world", "canvas2d"]);
  expect(frames.slice(0, 3).map(f => f.buffer)).toEqual([[720, 1280], [540, 960], [960, 540]]);
  for (const f of frames) expect(f).toMatchObject({ same: true, duration: 24852, position: 16000, content: true, lit: true });
});
