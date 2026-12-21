import { expect, test } from "@playwright/test";

// Simulate review approval only in this page's module graph. Neither the
// production allow-list nor the request for the world renderer is bypassed
// for any other layout.
test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?renderer=world");
  test.skip(!await page.evaluate(async () => {
    const path = "/src/engine/renderer/world/support.ts";
    const { WORLD_LAYOUTS } = await import(/* @vite-ignore */ path);
    WORLD_LAYOUTS.add("neon-future-v1");
    return !!document.createElement("canvas").getContext("webgl2");
  }));
});

test("neon portrait seeks, exports and recovers from real context loss", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { letterShow, LAYOUTS } = await load("/experiments/u26f-world-city/show.ts");
    const { renderFrameExportCanvas } = await load("/src/app/frameExport.ts");
    const cfg = letterShow("9:16", false, LAYOUTS.neon);
    const canvas = document.createElement("canvas");
    canvas.width = 360; canvas.height = 640;
    const engine = new CityLightEngineImpl(canvas, true);
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElementsInstanced;
    const contexts: WebGL2RenderingContext[] = [];
    try {
      await engine.load(cfg);
      if (!await engine.prepareWorld()) throw Error(engine.worldFallback ?? "world not ready");
      engine.quality.level = 0;
      const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
      // Capture only the world draw, not the production fallback or export.
      proto.drawElementsInstanced = function(...args) { contexts.push(this); draw.apply(this, args); };
      const first = at(12000);
      proto.drawElementsInstanced = draw;
      const backend = engine.rendererBackend;
      const second = at(20000);
      const seek = first === at(12000);
      const paused = first === at(12000);
      const exported = await renderFrameExportCanvas(cfg, 12000, 360, 640, 1,
        { quality: 0, reducedMotion: false, presentation: true });
      const gl = contexts[0]!;
      const ext = gl.getExtension("WEBGL_lose_context")!;
      const event = (name: string) => new Promise<void>(resolve => gl.canvas.addEventListener(name, () => resolve(), { once: true }));
      const lost = event("webglcontextlost");
      ext.loseContext();
      await lost;
      // Finish dispatching the cancelable event before requesting restoration.
      await new Promise(resolve => setTimeout(resolve, 50));
      at(12000);
      const fallback = engine.rendererBackend;
      const restored = event("webglcontextrestored");
      ext.restoreContext();
      await restored;
      const recovered = at(12000) === first;
      const back = engine.rendererBackend;
      await engine.load(letterShow("9:16", false, LAYOUTS.harbor));
      at(12000);
      return { backend, moves: first !== second, seek, paused, same: first === exported.toDataURL(),
        fallback, recovered, back, harbor: engine.rendererBackend };
    } finally {
      proto.drawElementsInstanced = draw;
      engine.destroy();
    }
  });
  expect(result).toEqual({ backend: "world", moves: true, seek: true, paused: true, same: true,
    fallback: expect.not.stringMatching(/^world$/), recovered: true, back: "world", harbor: expect.not.stringMatching(/^world$/) });
});

test("the sky train seeks independently of the pane lights and parks under low motion", async ({ page }) => {
  await page.goto("/experiments/u26f-world-city/?layout=neon&height=360&view=fixed");
  await page.waitForFunction(() => "u26f" in window);
  const result = await page.evaluate(() => {
    const api = (window as any).u26f;
    const renderer = api.world;
    const frame = api.engine.frameAt(4000).frame;
    const capture = (ms: number, reduced = false) => {
      renderer.draw(frame, ms, "fixed", reduced);
      return api.canvas.toDataURL();
    };
    const parked = capture(0, true);
    const base = renderer.stats.draws;
    return {
      draws: renderer.stats.draws - base,
      moves: capture(3000) !== capture(0) && capture(0) === parked,
      seek: capture(3000) === (capture(9000), capture(3000)),
      frozen: capture(4200, true) === parked && capture(8100, true) === parked,
    };
  });
  expect(result).toEqual({ draws: 0, moves: true, seek: true, frozen: true });
});
