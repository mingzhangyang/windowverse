// U26f acceptance run. From the repository root:
//   node experiments/u26f-world-city/run.mjs
// LAYOUT=winter|harbor|neon|noir|moon runs another city (stills and report in
// test-results/u26f-<layout>/); a city that is not finished only warns when
// its front contrast is below production, unless STRICT=1.
// Forces SwiftShader unless HARDWARE=1 or GPU=d3d12 (WSL); CHROMIUM picks the executable,
// SHORT the canvas short side (default 720), SAMPLES the sync samples per
// path and aspect (default 24, 0 skips timing). Writes
// test-results/u26f/report.json and the stills next to it.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "vite";
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { acceptanceLayout } from "./layouts.ts";

// LAYOUT=gold|winter|harbor|neon|noir|moon picks the city (default gold).
const layout = acceptanceLayout(process.env.LAYOUT);
const strict = layout === "gold" || process.env.STRICT === "1";
const dir = layout === "gold" ? "test-results/u26f" : `test-results/u26f-${layout}`;
await mkdir(dir, { recursive: true });
const bundle = {};
for (const [name, entry] of [["u26e-golden-quay", "experiments/u26e-golden-quay/renderer.ts"], ["u26f-world-city", "src/engine/renderer/world/renderer.ts"]]) {
  const { outputFiles: [file] } = await build({ entryPoints: [entry],
    bundle: true, format: "esm", target: "es2022", minify: true, write: false });
  bundle[name] = { raw: file.contents.length, gzip: gzipSync(file.contents, { level: 9 }).length };
}
const short = Number(process.env.SHORT || 720);
const samples = Number(process.env.SAMPLES ?? 24);
const server = await createServer({ server: { host: "127.0.0.1", port: 5187, hmr: false }, logLevel: "error" });
await server.listen();
let browser;
try {
  // GPU=d3d12: a window on WSLg, whose Mesa driver reaches the host GPU.
  const wsl = process.env.GPU === "d3d12";
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, headless: !wsl,
    env: wsl ? { ...process.env, GALLIUM_DRIVER: "d3d12", MESA_LOADER_DRIVER_OVERRIDE: "d3d12" } : undefined,
    args: wsl ? ["--use-angle=gl", "--ignore-gpu-blocklist", "--enable-gpu", "--ozone-platform=x11"]
      : process.env.HARDWARE ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  if (process.argv.includes("--u31a")) {
    const { compare } = await import("./u31a-run.mjs");
    await compare(page, server.resolvedUrls.local[0], errors, bundle);
  } else {
    await runAcceptance(page, errors);
  }
} finally {
  await browser?.close();
  await server.close();
}

async function runAcceptance(page, errors) {
  // GL handles created on the world canvas only, across renderer rebuilds,
  // scene swaps, context restoration and final disposal.
  await page.addInitScript(() => {
    const tracked = new Map();
    const proto = WebGL2RenderingContext.prototype;
    for (const type of ["Buffer", "Shader", "Program", "Texture", "Framebuffer", "Renderbuffer", "VertexArray"]) {
      const fn = proto["create" + type];
      proto["create" + type] = function (...args) {
        const handle = fn.apply(this, args);
        if (this.canvas.id === "city" && handle) tracked.set(handle, type);
        return handle;
      };
    }
    window.liveGL = () => {
      const gl = document.querySelector("#city").getContext("webgl2");
      const live = {};
      for (const [handle, type] of tracked) if (gl["is" + type](handle)) live[type] = (live[type] ?? 0) + 1;
      return live;
    };
  });
  await page.goto(`${server.resolvedUrls.local[0]}experiments/u26f-world-city/?height=${short}&layout=${layout}`);
  await page.waitForFunction(() => window.u26f || /Error/.test(document.querySelector("p").textContent), null, { timeout: 90000 });
  if (!await page.evaluate(() => !!window.u26f)) throw Error(await page.locator("p").textContent());
  assert.equal(await page.evaluate(() => window.u26f.layoutKey), layout, "Page loaded the wrong city");

  const report = { short, aspects: {}, bundle };
  for (const aspect of ["16:9", "1:1", "9:16", "4:5"]) {
    const result = await page.evaluate(async ({ aspect }) => {
      const api = window.u26f;
      const { messagePanePairs, paneContrast } = await import("/tests/e2e/paneContrast.ts");
      const { computeSceneGeometry } = await import("/src/engine/renderer/sceneGeometry.ts");
      await api.show(aspect, "reference");
      const ref = await api.reference(aspect);
      await api.show(aspect, "fixed");
      const { canvas, engine } = api;
      const w = canvas.width, h = canvas.height;
      const ctx = Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext("2d", { willReadFrequently: true });
      const read = (src) => { ctx.drawImage(src, 0, 0); return { w, h, d: ctx.getImageData(0, 0, w, h).data }; };
      const hash = (url) => { let x = 2166136261; for (let i = 0; i < url.length; i++) x = Math.imul(x ^ url.charCodeAt(i), 16777619); return (x >>> 0).toString(16); };
      const views = {}, images = {};
      // Production on its own blueprint shot for this frame shape.
      {
        const { unit } = api.draw(4000, "reference");
        const city = ref.engine.city;
        const geom = computeSceneGeometry(city, w, h, ref.engine.theme);
        images["reference4000"] = ref.canvas.toDataURL();
        views["reference4000"] = paneContrast(read(ref.canvas), messagePanePairs(unit.map.placements, geom.winGeom));
        views["reference4000"].backend = ref.engine.rendererBackend;
      }
      for (const [view, ms] of [["fixed", 4000], ["film", 4200], ["film", 12000]]) {
        const { unit } = api.draw(ms, view);
        if (unit?.kind !== "unit") throw Error("Missing message");
        images[view + ms] = canvas.toDataURL();
        const rects = api.world.paneRects(view, ms);
        views[view + ms] = paneContrast(read(canvas), messagePanePairs(unit.map.placements, rects));
      }
      // Pane size on screen for the fixed shot (message towers only).
      const rects = [...api.world.paneRects("fixed", 4000).entries()]
        .filter(([k]) => api.city.buildings.find((b) => k.startsWith(b.id + ":"))?.isDisplay).map(([, r]) => r);
      const paneW = rects.reduce((s, r) => s + r.w, 0) / rects.length, paneH = rects.reduce((s, r) => s + r.h, 0) / rects.length;
      const inside = rects.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h);
      // Seeking matches continuous playback, in both views.
      const seek = {};
      for (const view of ["fixed", "film"]) {
        for (let t = 0; t <= 4000; t += 40) api.draw(t, view);
        const played = canvas.toDataURL();
        api.draw(9000, view);
        api.draw(4000, view);
        seek[view] = played === canvas.toDataURL() && (view !== "fixed" || played === images.fixed4000);
      }
      // The same frame after rebuilding the renderer from scratch.
      await api.show(aspect === "16:9" ? "1:1" : "16:9", "fixed");
      await api.show(aspect, "fixed");
      api.draw(4000, "fixed");
      const rebuilt = canvas.toDataURL() === images.fixed4000;
      return { size: [w, h], views, paneW, paneH, inside, seek, rebuilt, hashes: Object.fromEntries(Object.entries(images).map(([k, v]) => [k, hash(v)])),
        images, stats: { ...api.world.stats } };
    }, { aspect });
    const { images, ...data } = result;
    for (const [key, url] of Object.entries(images)) await writeFile(`${dir}/${aspect.replace(":", "x")}-${key}.png`, Buffer.from(url.split(",")[1], "base64"));
    report.aspects[aspect] = data;
    console.log(aspect, JSON.stringify(data.views), "pane", data.paneW.toFixed(2), data.paneH.toFixed(2), "seek", data.seek, "rebuilt", data.rebuilt);
  }

  if (samples > 0) {
    report.timings = {};
    for (const aspect of ["16:9", "1:1", "9:16", "4:5"]) {
      report.timings[aspect] = await page.evaluate(async ({ aspect, n }) => {
        const api = window.u26f;
        await api.show(aspect, "reference");
        const ref = await api.reference(aspect);
        await api.show(aspect, "fixed");
        const paths = ["production", "u26f"];
        let quay = null;
        if (aspect === "16:9") {
          // U26e at the same canvas size, on its own 2D-derived district.
          const { createRenderer } = await import("/experiments/u26e-golden-quay/renderer.ts");
          const { computeSceneGeometry } = await import("/src/engine/renderer/sceneGeometry.ts");
          const c = Object.assign(document.createElement("canvas"), { width: api.canvas.width, height: api.canvas.height });
          try {
            const q = createRenderer(c);
            try {
              q.setCity(ref.engine.city, computeSceneGeometry(ref.engine.city, c.width, c.height, ref.engine.theme));
              quay = q; paths.push("u26e");
            } catch (error) { q.destroy(); throw error; }
          } catch (error) {
            // U26e models only the golden districts (its district builder
            // reads their roofs); other cities are timed without it.
            console.warn(`${aspect}: u26e comparison skipped (${error.message})`);
          }
        }
        const pixel = new Uint8Array(4);
        const out = Object.fromEntries(paths.map((p) => [p, []]));
        const sample = (path, ms) => {
          const start = performance.now();
          if (path === "production") api.draw(ms, "reference");
          else if (path === "u26f") api.draw(ms, "fixed");
          else quay.draw(ref.engine.frameAt(ms).frame, ms, "fixed");
          const submitted = performance.now();
          if (path === "production") ref.canvas.getContext("2d")?.getImageData(0, 0, 1, 1) ?? ref.canvas.getContext("webgl2");
          else {
            const gl = path === "u26f" ? api.world.gl : quay.gl;
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          }
          return [submitted - start, performance.now() - start].map((x) => Math.round(x * 100) / 100);
        };
        for (const p of paths) for (let i = 0; i < 3; i++) sample(p, 3800 + 16 * i);
        for (let i = 0; i < n; i++) for (let j = 0; j < paths.length; j++) {
          const p = paths[(i + j) % paths.length];
          out[p].push(sample(p, 4000 + 16 * i));
        }
        quay?.destroy();
        const result = {};
        for (const p of paths) {
          const stat = (k) => {
            const s = out[p].map((r) => r[k]).sort((a, b) => a - b);
            return { p50: s[Math.ceil(0.5 * n) - 1], p95: s[Math.ceil(0.95 * n) - 1] };
          };
          result[p] = { submit: stat(0), sync: stat(1), raw: out[p] };
        }
        return result;
      }, { aspect, n: samples });
      const t = report.timings[aspect];
      console.log(aspect, Object.entries(t).map(([p, v]) => `${p} ${v.submit.p50}/${v.sync.p50}`).join("  "));
    }
  }

  report.lifecycle = await page.evaluate(async () => {
    const api = window.u26f;
    await api.show("16:9", "fixed");
    const { canvas, city } = api;
    const { cityForShow } = await import("/src/engine/animation/schedule.ts");
    const { quayShow } = await import("/experiments/u26f-world-city/show.ts");
    const { layout } = api;
    const { worldConfig } = await import("/src/engine/renderer/world/world.ts");
    const world = api.world, gl = world.gl;
    const frame = api.engine.frameAt(4000).frame;
    const live = [];
    for (let i = 1; i <= 10; i++) {
      world.setCity(cityForShow(worldConfig(quayShow("16:9", i, layout))));
      world.draw(frame, 4000, "fixed");
      live.push(window.liveGL());
    }
    world.setCity(city);
    api.draw(4000, "fixed");
    const before = canvas.toDataURL();
    const ext = gl.getExtension("WEBGL_lose_context");
    const error = gl.getError();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("context restore timeout")), 15000);
      canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 120), { once: true });
      canvas.addEventListener("webglcontextrestored", () => { clearTimeout(timer); setTimeout(resolve, 0); }, { once: true });
      ext.loseContext();
    });
    api.draw(4000, "fixed");
    const same = before === canvas.toDataURL();
    const after = window.liveGL();
    const stable = live.every((l) => JSON.stringify(l) === JSON.stringify(live[0]));
    api.world.destroy();
    return { switches: live.length, live: live[0], stable, sameAfterRestore: same, restoredLive: after, error, after: gl.getError(), remaining: window.liveGL() };
  });
  console.log(report.lifecycle, bundle);
  report.browser = browser.version();
  report.gpu = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  report.layout = layout;
  report.errors = errors;
  await writeFile(`${dir}/report.json`, JSON.stringify(report, null, 2) + "\n");

  assert.deepEqual(errors, []);
  for (const [aspect, a] of Object.entries(report.aspects)) {
    assert.equal(a.views.reference4000.backend, "webgl2", aspect);
    assert(a.inside, `${aspect}: message panes leave the frame`);
    assert(a.seek.fixed && a.seek.film && a.rebuilt, `${aspect}: frames are not reproducible`);
    for (const m of Object.values(a.views)) assert(m.count >= 20 && m.coverage >= 0.8, `${aspect}: ${JSON.stringify(m)}`);
    const ref = a.views.reference4000, fix = a.views.fixed4000;
    if (fix.mean < ref.mean || fix.coverage < ref.coverage) {
      const gap = `${aspect}: front contrast below production ${JSON.stringify([fix, ref])}`;
      // A city still being built records the gap; 鎏金 and STRICT=1 fail on it.
      if (strict) assert.fail(gap);
      console.warn("GAP", gap);
      (report.gaps ??= []).push(gap);
    }
  }
  await writeFile(`${dir}/report.json`, JSON.stringify(report, null, 2) + "\n");
  const l = report.lifecycle;
  assert(l.stable && l.sameAfterRestore && JSON.stringify(l.restoredLive) === JSON.stringify(l.live));
  assert.equal(l.error + l.after, 0);
  assert.deepEqual(l.remaining, {});
  assert(bundle["u26f-world-city"].gzip <= 32768);
}
