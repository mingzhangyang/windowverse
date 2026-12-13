// Run from the repository root. Keep evidence outside the app build.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const dir = "test-results/u26";
const server = await createServer({ server: { host:"127.0.0.1", port: 5196 }, logLevel:"error" });
let browser;
try {
  await server.listen();
  await mkdir(dir, { recursive: true });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: process.env.SWIFTSHADER ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") console.error(m.text()); });
  const url = server.resolvedUrls.local[0] + "experiments/u26-cinematic-city/";
  if (process.env.FILM) {
    await page.goto(url + "?hd=1");
    await page.waitForFunction(() => window.u26);
    for (let i = 0; i < 168; i++) {
      const jpeg = await page.evaluate(ms => {
        const { render, backends, font } = window.u26;
        render(ms, "film");
        if (font.status !== "loaded" || backends[2] !== "webgl2") throw Error("Fallback in film");
        return document.querySelectorAll("canvas")[2].toDataURL("image/jpeg", .97);
      }, i * 1000 / 24);
      await writeFile(dir + "/film-" + i + ".jpg", Buffer.from(jpeg.split(",")[1], "base64"));
      if (i%24===0) console.log("Film frame",i);
    }
    assert.deepEqual(errors, []);
  } else {
    await compare(page, url, errors);
  }
} finally {
  await browser?.close();
  await server.close();
}

async function compare(page, url, errors) {
  const { decodeDataUrl, letterSaturation, laplacianRms, skyCloudContrast, waterEdgeCoherence } =
    await server.ssrLoadModule("/tests/e2e/glMetrics.ts");
  const { paneContrast } = await server.ssrLoadModule("/tests/e2e/paneContrast.ts");
  await page.goto(url);
  await page.waitForFunction(() => window.u26);
  const report = await page.evaluate(() => {
    const { gpu, config, stats, font, sample, backends } = window.u26;
    const { pairs, images } = sample();
    return { gpu, config, stats: stats(), font, pairs, images, backends };
  });
  assert.equal(report.font.status, "loaded");
  assert.deepEqual(report.backends, ["canvas2d", "webgl2", "webgl2"]);
  assert.equal(report.stats.error, 0);
  const names = ["canvas", "production", "u26"];
  const { images, pairs, ...data } = report;
  data.browser = browser.version();
  data.metrics = {};
  for (const [i, name] of names.entries()) {
    const image = await decodeDataUrl(images[i]);
    const horizon = image.h * .78;
    data.metrics[name] = {
      ...paneContrast(image, pairs),
      saturation: letterSaturation(image, horizon),
      sharpness: laplacianRms(image, horizon),
      clouds: skyCloudContrast(image),
      water: waterEdgeCoherence(image, horizon),
    };
    await writeFile(dir + "/" + name + ".png", Buffer.from(images[i].split(",")[1], "base64"));
  }
  console.log(data.gpu, data.stats, data.metrics);
  const m = data.metrics.u26;
  assert(m.clouds > 9, "Cloud structure in open sky");
  assert(m.coverage >= data.metrics.production.coverage, "Lost pane separation relative to WebGL2");
  assert(m.count >= 20 && m.mean > .28 && m.coverage >= .8, "U19e pane contrast");
  assert(m.saturation > .72 * (255-176)/255 && m.sharpness > 7 && m.water < .64, "U19e colour, sharpness and water");

  // Disable one effect at a time. Compare pixels at the same timestamp,
  // and verify that re-enabling all effects leaves no frame history.
  const changes = await page.evaluate(() => {
    const { render, fx } = window.u26;
    const canvas = document.querySelectorAll("canvas")[2];
    const gl = canvas.getContext("webgl2");
    function pixels() {
      render(4000, "2");
      const bytes = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      return bytes;
    }
    const reference = pixels();
    const diff = () => pixels().reduce((n, v, i) => n + Number(v !== reference[i]), 0);
    const result = {};
    for (const key of Object.keys(fx)) {
      fx[key] = false;
      result[key] = diff();
      fx[key] = true;
    }
    render(900, "2");
    if (diff()) throw Error("Non-deterministic seek");
    return result;
  });
  assert(Object.values(changes).every(n => n > 0), "Every switch must affect pixels");
  data.changedChannels = changes;

  // Recreate the GPU resources on the same context, then exercise an
  // actual lost/restored event before comparing the exported frame.
  data.switches = await page.evaluate(() => window.u26.switchScenes());
  for (const sizes of data.switches) assert.deepEqual(sizes, data.switches[0]);
  assert.deepEqual(await page.evaluate(() => window.u26.stats()), data.stats);
  const restored = await page.evaluate(async () => {
    const c = document.querySelectorAll("canvas")[2];
    const ext = c.getContext("webgl2").getExtension("WEBGL_lose_context");
    if (!ext) return null;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Context restore timeout")), 10000);
      c.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 100), { once:true });
      c.addEventListener("webglcontextrestored", () => {
        clearTimeout(timeout);
        window.u26.render(4000, "2");
        resolve(c.toDataURL());
      }, { once:true });
      ext.loseContext();
    });
  });
  data.restored = restored === null ? null : restored === images[2];
  assert.notEqual(data.restored, false, "Restored PNG differs");
  if (process.env.BENCH) {
    data.samples = await page.evaluate(async () => {
      const { fx, render, backends } = window.u26;
      const stages = document.querySelectorAll("canvas");
      const samples = {};
      const pixel = new Uint8Array(4);
      const sync = i => {
        if (i !== 2) stages[i].getContext("2d").getImageData(0,0,1,1);
        else {
          const gl = stages[i].getContext("webgl2");
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        }
      };
      for (const key of ["canvas","production","u26", ...Object.keys(fx)]) {
        const i = key === "canvas" ? 0 : key === "production" ? 1 : 2;
        if (key in fx) fx[key] = false;
        const raw = [];
        for (let j = -5; j < 30; j++) {
          await new Promise(requestAnimationFrame);
          const start = performance.now();
          render(4000 + j*16, String(i));
          sync(i);
          if (j >= 0) raw.push(performance.now()-start);
        }
        const sorted = raw.slice().sort((a,b) => a-b);
        samples[key] = { backend:backends[i], p50:sorted[14], p95:sorted[28], raw };
        if (key in fx) fx[key] = true;
      }
      return samples;
    });
    console.table(Object.entries(data.samples).map(([key,{ backend,p50,p95 }]) => ({ key, backend,p50,p95 })));
    assert.equal(data.samples.production.backend, "webgl2");
  }
  if (process.env.CLIP) {
    // A deterministic contact strip per frame. Encode separately so the
    // measurements do not include compression or disk I/O.
    await page.goto(url + "?camera=pan");
    await page.waitForFunction(() => window.u26);
    for (let i = 0; i < 30; i++) {
      const jpeg = await page.evaluate(ms => {
        const { render, backends, font } = window.u26;
        render(ms, "all");
        if (font.status !== "loaded" || backends.join() !== "canvas2d,webgl2,webgl2") throw Error("Fallback in clip");
        const strip = Object.assign(document.createElement("canvas"), { width:1920, height:360 });
        const ctx = strip.getContext("2d");
        document.querySelectorAll("canvas").forEach((c,j) => ctx.drawImage(c,j*640,0,640,360));
        return strip.toDataURL("image/jpeg", .94);
      }, 2500 + 100*i);
      await writeFile(dir + "/pan-" + i + ".jpg", Buffer.from(jpeg.split(",")[1], "base64"));
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(dir + "/report.json", JSON.stringify(data, null, 2));
  console.log(dir, "context restored:", data.restored);
}
