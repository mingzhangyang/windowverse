// From the repo root. Playwright supplies Chromium. --video also needs ffmpeg.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createServer } from "vite";

const out = "test-results/u30c";
const video = process.argv.includes("--video");
const fps = 6;
const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error" });
let browser;
try {
  await mkdir(out, { recursive: true });
  await server.listen();
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  const url = server.resolvedUrls.local[0];
  await page.route(url, r => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto(url);
  const report = await page.evaluate(async () => {
    const lab = await import("/experiments/u30c-portrait/study.ts");
    const { createRenderer } = await import("/src/engine/renderer/world/renderer.ts");
    const { messagePanePairs, paneContrast } = await import("/tests/e2e/paneContrast.ts");
    const { scrollOffsetAt, scrollPlacements } = await import("/src/engine/mapping/scroll.ts");
    const studies = [];
    for (const c of lab.choices) studies.push(await lab.prepare(c));
    const rows = studies.map(study => lab.measure(study));
    const canvas = Object.assign(document.createElement("canvas"), { width: 540, height: 960 });
    const renderer = createRenderer(canvas);
    const sheet = Object.assign(document.createElement("canvas"), { width: canvas.width * 3, height: canvas.height });
    const ctx = sheet.getContext("2d");
    let current;
    function draw(i, ms, w, h) {
      const s = studies[i];
      if (current !== s) {
        renderer.setCity(s.engine.city, s.world);
        current = s;
      }
      renderer.resize(w, h);
      const t = Math.min(ms, s.duration);
      const frame = s.frame(t);
      renderer.draw(frame, s.engine.openingMs + t, s.track, false, s.engine.effectiveWeather, s.engine.config.lighting.glow);
      if (renderer.gl.isContextLost()) throw Error("Lost WebGL context");
      return frame;
    }
    // Check real post-bloom pixels at the same time as the comparison.
    // Pin the sample to the glyphs, including the moving strip's offset.
    const holdMs = 6000;
    const probe = document.createElement("canvas");
    const surface = probe.getContext("2d", { willReadFrequently: true });
    for (const [i, s] of studies.entries()) {
      const unit = s.engine.units[0];
      let map = unit.map;
      if (unit.strip) {
        const offset = scrollOffsetAt(holdMs / s.duration, "rtl", unit.strip.cols, unit.scrollFacadeLen);
        map = scrollPlacements(s.engine.city, unit.strip, offset, "rtl");
      }
      const keys = map.placements.map(p => [p.buildingId, p.row, p.col].join(":"));
      for (const m of rows[i].metrics) {
        const { width: w, height: h } = m;
        draw(i, holdMs, w, h);
        probe.width = w;
        probe.height = h;
        surface.drawImage(canvas, 0, 0);
        const rects = renderer.paneRects(s.track, s.engine.openingMs + holdMs, keys);
        const pairs = messagePanePairs(map.placements, rects);
        if (!pairs.length) throw Error("Missing adjacent text panes");
        m.contrast = paneContrast({ w, h, d: surface.getImageData(0, 0, w, h).data }, pairs);
      }
    }
    window.render = (i, ms, movie) => {
      const frame = draw(i, ms, movie ? 288 : 540, movie ? 512 : 960);
      if (!movie) {
        if (!frame.textCount) throw Error("Missing sample text");
        ctx.drawImage(canvas, i * canvas.width, 0);
        if (i !== 2) return;
      }
      return (movie ? canvas : sheet).toDataURL("image/jpeg", .94).split(",")[1];
    };
    const schedules = {};
    for (const [name, s] of Object.entries(lab.capacity())) {
      schedules[name] = { totalMs: s.totalMs, pages: s.segments.map(p => p.text.length) };
    }
    return { seed: 20261129, contrastAtBodyMs: holdMs, schedules, rows };
  });
  const json = JSON.stringify(report, (_, n) => typeof n === "number" ? Number(n.toFixed(3)) : n, 2);
  await writeFile(out + "/report.json", json + "\n");
  console.log("Measured", report.rows.map(r => [r.choice, r.samples, r.visible]));
  async function render(i, ms, movie) {
    return page.evaluate(args => window.render(...args), [i, ms, movie]);
  }
  for (let i = 0; i < 3; i++) {
    const data = await render(i, report.contrastAtBodyMs, false);
    if (data) await writeFile(out + "/portrait.jpg", Buffer.from(data, "base64"));
  }
  if (video) {
    const duration = Math.max(...report.rows.map(r => r.duration));
    for (const [i, row] of report.rows.entries()) {
      const dir = out + "/" + row.choice;
      await mkdir(dir, { recursive: true });
      for (let n = 0; n < duration * fps / 1000; n++) {
        const data = await render(i, n * 1000 / fps, true);
        await writeFile(dir + "/" + n + ".jpg", Buffer.from(data, "base64"));
      }
      console.log("Rendered", row.choice);
    }
    execFileSync("ffmpeg", ["-v", "error", "-y",
      ...report.rows.flatMap(r => ["-framerate", String(fps), "-i", out + "/" + r.choice + "/%d.jpg"]),
      "-filter_complex", "hstack=inputs=3", "-t", String(duration / 1000),
      "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "13", "-movflags", "+faststart", out + "/portrait.mp4"]);
  }
} finally {
  await browser?.close();
  await server.close();
}
