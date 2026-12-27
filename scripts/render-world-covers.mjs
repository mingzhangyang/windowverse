// U30b: refresh the six checked-in thumbnails with the real WebGL2 pipeline.
// Run from the repository root. Production builds do not need a browser.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  // Load the engine modules on an empty origin, without mounting an editor.
  const url = server.resolvedUrls.local[0];
  await page.route(url, route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto(url);
  const covers = await page.evaluate(async () => {
    const { CityLightEngineImpl } = await import("/src/engine/engine.ts");
    const { BLUEPRINT_THEMES } = await import("/src/engine/city/city.ts");
    const { setRendererPreference } = await import("/src/engine/renderer/gl/glSupport.ts");
    const { SAMPLE_WIDTH, SAMPLE_HEIGHT, sampleConfig, themeSampleChoice, sampleStillTime } =
      await import("/src/app/creativeSamples.ts");
    setRendererPreference("world");
    const canvas = Object.assign(document.createElement("canvas"), { width: SAMPLE_WIDTH * 3, height: SAMPLE_HEIGHT * 3 });
    const thumb = Object.assign(document.createElement("canvas"), { width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT });
    const ctx = thumb.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const engine = new CityLightEngineImpl(canvas, true);
    const images = [];
    try {
      for (const [layout, theme] of Object.entries(BLUEPRINT_THEMES)) {
        const cfg = sampleConfig(themeSampleChoice(theme));
        cfg.city = { ...cfg.city, layout, textFit: "1" };
        cfg.camera.track = "2";
        await engine.load(cfg);
        if (!await engine.prepareWorld()) throw Error("World renderer unavailable: " + theme);
        engine.renderAt(engine.openingMs + sampleStillTime(cfg));
        if (engine.rendererBackend !== "world" || !engine.lastFrame?.textCount) throw Error("Invalid frame: " + theme);
        ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
        images.push([theme, thumb.toDataURL("image/jpeg", .91).split(",")[1]]);
      }
    } finally { engine.destroy(); }
    return images;
  });
  const dir = "src/app/world-covers";
  await mkdir(dir, { recursive: true });
  for (const [theme, data] of covers) {
    const bytes = Buffer.from(data, "base64");
    if (bytes.length > 40 * 1024) throw Error("Cover exceeds 40 KiB: " + theme);
    await writeFile(`${dir}/${theme}.jpg`, bytes);
    console.log(theme, bytes.length);
  }
} finally {
  await browser?.close();
  await server.close();
}
