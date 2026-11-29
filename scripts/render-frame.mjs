// Headless visual verification (M1): runs the REAL engine + renderer code on
// @napi-rs/canvas (no DOM, no Chromium) and exports PNG frames of the default
// show at the fully-lit hold moment of 我 (scene 0) and ♡ (scene 4).
// Usage: node scripts/render-frame.mjs [seed]
// Output: m1-preview-wo.png, m1-preview-heart.png (1280x720, seed 42 default)
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seed = Number(process.argv[2] ?? 42);

// Bundle the TS engine with the esbuild binary that ships with Vite.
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
const canvas = napi.createCanvas(1280, 720);
const eng = new engine.CityLightEngineImpl(canvas);
const cfg = { ...engine.createDefaultShowConfig(), seed };
await eng.load(cfg);
console.log(
  `loaded: layout=${eng.layout} units=${eng.units.map((u) => u.text).join("/")} font=${eng.fontStatus.status} cityGenerations=${eng.stats.cityGenerations} glyphRasterizations=${eng.stats.glyphRasterizations}`,
);

// Default show timing: enter 900 + hold 1400 + exit 700 = 3000 ms per scene.
// Hold midpoint of scene i = i*3000 + 900 + 700.
const frames = [
  { t: 1600, file: "m1-preview-wo.png", label: "我 (scene 0, hold)" },
  { t: 4 * 3000 + 1600, file: "m1-preview-heart.png", label: "♡ (scene 4, hold)" },
];
for (const f of frames) {
  eng.renderAt(f.t);
  const buf = canvas.toBuffer("image/png");
  writeFileSync(join(root, f.file), buf);
  console.log(`wrote ${f.file} (${buf.length} bytes) — t=${f.t}ms ${f.label}`);
}
console.log(`renderer stats: ${JSON.stringify(eng.rendererStats)}`);
