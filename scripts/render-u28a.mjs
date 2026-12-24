// Run against npm run dev. Each row reads left to right.
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--disable-webgl"] });
try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173/");
  for (const portrait of [false, true]) {
    for (const example of ["zh", "en", "reduced"]) {
      const { data, times, kinds, checked, frames } = await page.evaluate(async ({ portrait, example, verify, animate }) => {
        const { createLetter } = await import("/src/letter/document.ts");
        const { directLetter } = await import("/src/letter/director.ts");
        const { CityLightEngineImpl } = await import("/src/engine/engine.ts");
        // The U28a samples are paged letters (director "1").
        const letter = { ...createLetter([example === "en" ? "Through the lights, I miss you." : "萬家燈火想念你"], 20261129), directorVersion: "1" };
        letter.cityId = "midnight-gold-v1";
        letter.textFit = "1";
        letter.camera.track = "1";
        letter.aspectRatio = portrait ? "9:16" : "16:9";
        letter.lowMotion = example === "reduced";
        const canvas = document.createElement("canvas");
        const w = canvas.width = portrait ? 405 : 720;
        const h = canvas.height = portrait ? 720 : 405;
        const engine = new CityLightEngineImpl(canvas, true);
        await engine.load(directLetter(letter).config);
        const total = engine.schedule.totalMs;
        const times = [0, 960, 2100, ...[.2, .4, .6, .83, .96].map(p => Math.round(engine.openingMs + p * total))];
        const sheet = document.createElement("canvas");
        const cols = portrait ? 4 : 2;
        sheet.width = cols * w;
        sheet.height = times.length / cols * h;
        const ctx = sheet.getContext("2d");
        times.forEach((t, i) => {
          engine.renderAt(t);
          ctx.drawImage(canvas, i % cols * w, Math.floor(i / cols) * h);
        });
        const kinds = engine.units.map(u => u.kind);
        let checked = 0;
        if (verify) {
          const { PARALLAX } = await import("/src/engine/renderer/renderer.ts");
          const { layerTransform, transformBounds } = await import("/src/engine/renderer/camera.ts");
          const { compactShoreTransform } = await import("/src/engine/renderer/composition.ts");
          const city = engine.city;
          const renderer = engine.renderer;
          const horizon = h * (1 - engine.theme.water.band);
          const shore = renderer.foregroundPlan(city);
          for (let i = 0; i * 1000 / 30 < engine.durationMs; i++) {
            const t = i * 1000 / 30;
            engine.renderAt(t);
            if (engine.city !== city || engine.stats.cityGenerations !== 1) throw Error("City changed");
            const cam = renderer.lastCameraClamp.effective;
            if (letter.lowMotion && (cam.zoom !== 1 || cam.panX || cam.panY)) throw Error("Reduced camera moved");
            const bounds = renderer.textBounds(engine.lastFrame);
            if (!bounds) continue;
            const b = transformBounds(bounds, layerTransform(cam, PARALLAX.display, w, h), w / 2, horizon);
            const fg = portrait ? compactShoreTransform(cam, w) : layerTransform(cam, PARALLAX.foreground, w, h);
            const anchor = portrait ? h : horizon;
            const top = anchor + (shore.top - anchor) * fg.s + fg.ty;
            if (b.minX < 0 || b.maxX > w || b.minY < 0 || b.maxY > Math.min(h, top))
              throw Error(JSON.stringify({ t, b, top }));
            checked++;
          }
          if (!checked) throw Error("No visible text");
        }
        const frames = [];
        if (animate && example === "zh") {
          const small = document.createElement("canvas");
          small.width = portrait ? 180 : 320;
          small.height = portrait ? 320 : 180;
          const brush = small.getContext("2d");
          for (let i = 0; i < engine.durationMs / 100; i++) {
            engine.renderAt(i * 100);
            brush.drawImage(canvas, 0, 0, small.width, small.height);
            frames.push(small.toDataURL().split(",")[1]);
          }
        }
        engine.destroy();
        return { data: sheet.toDataURL("image/jpeg", .9), times, kinds, checked, frames };
      }, { portrait, example, verify: process.argv.includes("--verify"), animate: process.argv.includes("--animate") });
      if (frames.length) {
        const output = "docs/assets/u28a/zh-" + (portrait ? "portrait" : "wide") + ".webp";
        const result = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", "10",
          "-i", "-", "-c:v", "libwebp_anim", "-quality", "65", "-loop", "0", output],
          { input: Buffer.concat(frames.map(frame => Buffer.from(frame, "base64"))) });
        if (result.status !== 0) throw result.error ?? Error(result.stderr.toString());
      }
      console.log(portrait, example, times, kinds, checked);
      writeFileSync("docs/assets/u28a/" + example + (portrait ? "-portrait" : "-wide") + ".jpg",
        Buffer.from(data.split(",")[1], "base64"));
    }
  }
} finally { await browser.close(); }
