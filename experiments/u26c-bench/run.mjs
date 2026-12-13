// Run the U26c bench in a local Chromium and save its report. From the
// repository root, after `npm ci --prefix experiments/u26d-city-3d`:
//   GPU=d3d12 LABEL=wsl-radeon node experiments/u26c-bench/run.mjs
//   SWIFTSHADER=1 LABEL=swiftshader node experiments/u26c-bench/run.mjs
// GPU=d3d12 opens a headed window and reaches the host GPU through WSLg's
// D3D12 driver (Mesa, ANGLE on OpenGL). Headless Chromium always falls
// back to SwiftShader. CHROMIUM picks the executable, VIEWPORT the CSS size
// (default 1920x1080), QUERY extra page parameters such as paths=three.
// The run fails, with the page's errors and last status, when the bench has
// not started after INIT_S seconds (default 30) or not finished after
// TIMEOUT_MIN minutes (default 40).
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const dir = "test-results/u26c";
const label = process.env.LABEL || (process.env.GPU ? `gpu-${process.env.GPU}` : process.env.SWIFTSHADER ? "swiftshader" : "default");
const [width, height] = (process.env.VIEWPORT || "1920x1080").split("x").map(Number);
const d3d12 = process.env.GPU === "d3d12";
const initMs = Number(process.env.INIT_S || 30) * 1000;
const timeoutMs = Number(process.env.TIMEOUT_MIN || 40) * 60000;
const launch = d3d12
  ? {
    headless: false,
    args: ["--js-flags=--expose-gc", "--use-angle=gl", "--ignore-gpu-blocklist", "--enable-gpu", "--ozone-platform=x11", `--window-size=${width},${height + 120}`],
    env: { ...process.env, GALLIUM_DRIVER: "d3d12", MESA_LOADER_DRIVER_OVERRIDE: "d3d12" },
  }
  : { headless: true, args: ["--js-flags=--expose-gc", ...(process.env.SWIFTSHADER ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [])] };

const server = await createServer({ server: { host: "127.0.0.1", port: 5198, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  await mkdir(dir, { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM, ...launch });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const query = new URLSearchParams(process.env.QUERY || "");
  query.set("auto", "1");
  await page.goto(`${server.resolvedUrls.local[0]}experiments/u26c-bench/?${query}`);
  const started = Date.now();
  const fail = (why, status) => Error(`${why} (last status: ${status || "none"})${errors.length ? `\npage errors:\n  ${errors.join("\n  ")}` : ""}`);
  let lastStatus = "";
  for (;;) {
    const state = await page.evaluate(() => ({ started: !!window.__u26c, ...window.__u26c, status: document.querySelector("[role=status]")?.textContent }));
    if (state.error) throw fail(`bench failed: ${state.error}`, state.status);
    const waited = Date.now() - started;
    if (!state.started && waited > initMs) throw fail(`bench did not start within ${initMs / 1000} s`, state.status);
    if (!state.done && waited > timeoutMs) throw fail(`bench did not finish within ${timeoutMs / 60000} min`, state.status);
    if (state.done) {
      if (state.report.font !== "loaded") throw Error(`bundled font not loaded: ${state.report.font}`);
      const report = { ...state.report, label, browser: browser.version(), consoleErrors: errors };
      await writeFile(`${dir}/${label}.json`, JSON.stringify(report, null, 2) + "\n");
      const stills = await page.evaluate(() => Promise.all(Object.entries(window.__u26c.stills).map(async ([path, blob]) =>
        [path, [...new Uint8Array(await blob.arrayBuffer())].map((b) => String.fromCharCode(b)).join("")])));
      for (const [path, bytes] of stills) await writeFile(`${dir}/${label}-${path}.png`, Buffer.from(bytes, "latin1"));
      console.log(await page.locator("pre").evaluate((pre) => pre.textContent.split("\n\n{")[0]));
      console.log(`${dir}/${label}.json`);
      break;
    }
    if (state.status !== lastStatus) console.log(state.status);
    lastStatus = state.status;
    await new Promise((r) => setTimeout(r, 1000));
  }
} finally {
  await browser?.close();
  await server.close();
}
