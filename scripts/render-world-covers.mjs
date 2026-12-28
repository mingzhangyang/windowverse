// U30b: refresh the six checked-in thumbnails with the real WebGL2 pipeline,
// and the two stills behind the landing page (src/app/composer.css).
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
  const { covers, stills } = await page.evaluate(async () => {
    const { CityLightEngineImpl } = await import("/src/engine/engine.ts");
    const { BLUEPRINT_THEMES } = await import("/src/engine/city/city.ts");
    const { setRendererPreference } = await import("/src/engine/renderer/gl/glSupport.ts");
    const { SAMPLE_WIDTH, SAMPLE_HEIGHT, sampleConfig, themeSampleChoice, sampleStillTime } =
      await import("/src/app/creativeSamples.ts");
    const { starterShowConfig } = await import("/src/app/editorState.ts");
    const { compose } = await import("/src/app/composition.ts");
    setRendererPreference("world");
    const canvas = Object.assign(document.createElement("canvas"), { width: SAMPLE_WIDTH * 3, height: SAMPLE_HEIGHT * 3 });
    const thumb = Object.assign(document.createElement("canvas"), { width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT });
    const ctx = thumb.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const engine = new CityLightEngineImpl(canvas, true);
    const images = new Map(), stills = [];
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
        // A theme with two layouts shows the one its card chooses, the last.
        images.set(theme, thumb.toDataURL("image/jpeg", .91).split(",")[1]);
      }
      // What a blank page draws (previewBlank in composer.ts and
      // previewComposition in main.ts), so the live frame can fade in over it.
      const { cityId, buildingCount, textFit, camera } = compose(undefined, true).letter;
      for (const [name, aspectRatio, width, height] of [["tall", "6:13", 900, 1950], ["wide", "16:9", 1600, 900]]) {
        await engine.load({ ...starterShowConfig("zh"), city: { layout: cityId, buildingCount, textFit }, camera, aspectRatio });
        if (!await engine.prepareWorld()) throw Error("World renderer unavailable: " + name);
        engine.resize(width, height);
        engine.renderAt(engine.openingMs - 900);
        if (engine.rendererBackend !== "world") throw Error("Invalid still: " + name);
        stills.push([name, canvas.toDataURL("image/webp", .7).split(",")[1]]);
      }
    } finally { engine.destroy(); }
    return { covers: [...images], stills };
  });
  const dir = "src/app/world-covers";
  await mkdir(dir, { recursive: true });
  for (const [theme, data] of covers) {
    const bytes = Buffer.from(data, "base64");
    if (bytes.length > 40 * 1024) throw Error("Cover exceeds 40 KiB: " + theme);
    await writeFile(`${dir}/${theme}.jpg`, bytes);
    console.log(theme, bytes.length);
  }
  for (const [name, data] of stills) {
    const bytes = Buffer.from(data, "base64");
    if (bytes.length > 200 * 1024) throw Error("Still exceeds 200 KiB: " + name);
    await writeFile(`src/app/landing-${name}.webp`, bytes);
    console.log(name, bytes.length);
  }
} finally {
  await browser?.close();
  await server.close();
}
