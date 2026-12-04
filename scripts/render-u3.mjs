// Real engine visual QA: landscape and portrait frames for every theme,
// plus a contact sheet. Same standard heart as U2's theme covers.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas } from "@napi-rs/canvas";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "test-results", "u3-art-direction");
mkdirSync(output, { recursive: true });
const bundle = join(root, "scripts", ".render-bundle.mjs");
execFileSync(join(root, "node_modules", ".bin", "esbuild"), [
  join(root, "scripts", "render-entry.ts"), "--bundle", "--format=esm", "--platform=node", "--outfile=" + bundle,
], { stdio: "inherit" });
const runtime = await import(bundle);
runtime.setCanvasFactory((w, h) => createCanvas(w, h));
const sheet = createCanvas(1800, 1272);
const ctx = sheet.getContext("2d");
ctx.fillStyle = "#080b12";
ctx.fillRect(0, 0, sheet.width, sheet.height);
const results = [];
for (const [i, theme] of runtime.THEMES.entries()) {
  const choice = runtime.themeSampleChoice(theme.id);
  const sample = runtime.sampleConfig(choice);
  for (const [width, height, aspect] of [[960, 540, "16:9"], [540, 960, "9:16"]]) {
    const canvas = createCanvas(width, height);
    const engine = new runtime.CityLightEngineImpl(canvas);
    try {
      const cfg = { ...sample, aspectRatio: aspect };
      await engine.load(cfg);
      const time = runtime.sampleStillTime(cfg);
      engine.quality.level = 0;
      engine.renderAt(time);
      if (!engine.lastFrame?.textCount) throw new Error("No text windows for " + theme.id);
      const label = aspect === "16:9" ? "landscape" : "portrait";
      const name = "u3-" + theme.id + "-" + label + ".png";
      writeFileSync(join(output, name), canvas.toBuffer("image/png"));
      results.push({ theme: theme.id, aspect, textWindows: engine.lastFrame.textCount, ...engine.rendererStats });
      if (aspect === "16:9") {
        const x = 24 + (i % 3) * 592;
        const y = 24 + Math.floor(i / 3) * 624;
        ctx.drawImage(canvas, x, y, 564, 317);
        ctx.fillStyle = "#f1e9da";
        ctx.font = "22px sans-serif";
        ctx.fillText(theme.nameEn, x, y + 347);
      } else {
        const x = 24 + (i % 3) * 592 + 179;
        const y = 24 + Math.floor(i / 3) * 624 + 365;
        ctx.drawImage(canvas, x, y, 126, 224);
      }
    } finally { engine.destroy(); }
  }
}
writeFileSync(join(output, "u3-contact-sheet.png"), sheet.toBuffer("image/png"));
writeFileSync(join(output, "render-report.json"), JSON.stringify(results, null, 2) + "\n");
console.log("Rendered " + results.length + " actual engine frames and contact sheet into " + output);
