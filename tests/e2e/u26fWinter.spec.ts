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
    WORLD_LAYOUTS.add("winter-letter-v1");
    return !!document.createElement("canvas").getContext("webgl2");
  }));
});

test("winter portrait seeks, exports and recovers from real context loss", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { letterShow, LAYOUTS } = await load("/experiments/u26f-world-city/show.ts");
    const { renderFrameExportCanvas } = await load("/src/app/frameExport.ts");
    const cfg = letterShow("9:16", false, LAYOUTS.winter);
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

test("a recorded winter frame decodes closer to the world player than production", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const mimeType = "video/webm;codecs=vp8";
    if (!MediaRecorder.isTypeSupported(mimeType)) return null;
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { letterShow, LAYOUTS } = await load("/experiments/u26f-world-city/show.ts");
    const { disableWorld } = await load("/src/engine/renderer/world/support.ts");
    const cfg = letterShow("16:9", false, LAYOUTS.winter);
    const canvas = document.createElement("canvas");
    canvas.width = 480; canvas.height = 270;
    const ctx = canvas.getContext("2d")!;
    const pixels = () => ctx.getImageData(0, 0, 480, 270).data;
    const engine = new CityLightEngineImpl(canvas, true);
    const stream = canvas.captureStream(15);
    const video = document.createElement("video");
    try {
      await engine.load(cfg);
      if (!await engine.prepareWorld()) throw Error(engine.worldFallback ?? "world not ready");
      engine.renderAt(12000);
      const backend = engine.rendererBackend;
      const world = pixels();
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => chunks.push(e.data);
      const stopped = new Promise<void>(resolve => { recorder.onstop = () => resolve(); });
      recorder.start();
      for (let i = 0; i < 5; i++) {
        engine.renderAt(12000);
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      recorder.stop();
      await stopped;
      disableWorld("production reference");
      await engine.load(cfg);
      engine.renderAt(12000);
      const production = pixels();
      await new Promise<void>((resolve, reject) => {
        video.muted = true;
        video.requestVideoFrameCallback(() => resolve());
        video.onerror = () => reject(video.error);
        video.src = URL.createObjectURL(new Blob(chunks, { type: mimeType }));
        void video.play().catch(reject);
      });
      const decoded = document.createElement("canvas");
      decoded.width = 480; decoded.height = 270;
      const frame = decoded.getContext("2d")!;
      frame.drawImage(video, 0, 0);
      const recorded = frame.getImageData(0, 0, 480, 270).data;
      const error = (ref: Uint8ClampedArray) => recorded.reduce((s, value, i) => s + Math.abs(value - ref[i]!), 0);
      return { backend, reference: engine.rendererBackend, world: error(world), production: error(production) };
    } finally {
      stream.getTracks().forEach(t => t.stop());
      URL.revokeObjectURL(video.src);
      engine.destroy();
    }
  });
  test.skip(!result, "VP8 recording unavailable");
  expect(result!.backend).toBe("world");
  expect(result!.reference).not.toBe("world");
  expect(result!.world).toBeLessThan(result!.production / 2);
});

test("snow and the train seek independently of the pane lights", async ({ page }) => {
  await page.goto("/experiments/u26f-world-city/?layout=winter&height=360&view=fixed");
  await page.waitForFunction(() => "u26f" in window);
  const result = await page.evaluate(() => {
    const api = (window as any).u26f;
    const renderer = api.world;
    const frame = api.engine.frameAt(4000).frame;
    const capture = (ms: number, intensity: number, reduced = false, kind = "snow") => {
      renderer.draw(frame, ms, "fixed", reduced, { kind, intensity });
      return api.canvas.toDataURL();
    };
    const clear = capture(0, 0);
    const base = renderer.stats.draws;
    const snow = capture(0, 1);
    return {
      extraDraws: renderer.stats.draws - base,
      clear: clear === capture(0, 1, false, "clear"),
      weather: snow !== clear,
      moves: capture(3000, 0) !== clear && capture(3000, 1) !== snow,
      seek: capture(0, 1) === snow,
      frozen: capture(4200, 1, true) === snow && capture(8100, 0, true) === clear,
    };
  });
  expect(result).toEqual({ extraDraws: 1, clear: true, weather: true, moves: true, seek: true, frozen: true });
});
