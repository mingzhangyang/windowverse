// Headless visual verification (M4): portrait 9:16 engine frames at 540x960 —
// midnight-gold and winter-letter at the fully-lit hold moment of 「我」
// (t=1600ms), default show, seed 42. The DOM editor itself cannot be rendered
// headless in this environment; these frames verify the portrait stage the
// editor produces (city reflow, hero tower placement, text inside frame).
// Usage: node scripts/render-m4.mjs [seed]
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seed = Number(process.argv[2] ?? 42);

const bundlePath = join(root, "scripts", ".render-bundle.mjs");
execFileSync(
  join(root, "node_modules", ".bin", "esbuild"),
  [
    join(root, "scripts", "render-entry.ts"),
    "--bundle",
    "--format=esm",
    "--platform=node",
    `--outfile=${bundlePath}`,
  ],
  { stdio: "inherit" },
);

const napi = await import("@napi-rs/canvas");
const engine = await import(bundlePath);
engine.setCanvasFactory((w, h) => napi.createCanvas(w, h));

async function renderPortrait(theme, file, label) {
  const canvas = napi.createCanvas(540, 960);
  const eng = new engine.CityLightEngineImpl(canvas);
  const base = engine.createDefaultShowConfig();
  const cfg = { ...base, seed, theme, aspectRatio: "9:16", camera: { mode: "auto" }, weather: { kind: "auto", intensity: 0 } };
  await eng.load(cfg);
  eng.renderAt(1600);
  const buf = canvas.toBuffer("image/png");
  writeFileSync(join(root, file), buf);
  console.log(`wrote ${file} (${buf.length} bytes) — ${label}: theme=${theme} text=${eng.lastFrame?.textCount} font=${eng.fontStatus.status}`);
  eng.destroy();
}

await renderPortrait("midnight-gold", "m4-preview-portrait-midnight-gold.png", "portrait hold of 我");
await renderPortrait("winter-letter", "m4-preview-portrait-winter-letter.png", "portrait hold of 我");
