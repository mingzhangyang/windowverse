// Headless visual verification (M3): runs the REAL engine + themed renderer
// on @napi-rs/canvas and exports frames of the default show (seed 42,
// 1280x720) at the fully-lit hold moment of 「我」 (t=1600ms) for EACH of
// the eight themes, plus weather showcases:
//   m3-preview-<theme>.png        — hold of 我 under the theme (its own
//                                   default weather/camera/preset apply)
//   m3-preview-winter-snow.png    — winter-letter mid-enter with snowfall
//   m3-preview-neon-rain.png      — neon-future with heavy rain forced
// Usage: node scripts/render-m3.mjs [seed]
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

async function renderFrame(cfgPatch, t, file, label) {
  const canvas = napi.createCanvas(1280, 720);
  const eng = new engine.CityLightEngineImpl(canvas);
  const base = engine.createDefaultShowConfig();
  const cfg = { ...base, seed, ...cfgPatch };
  if (cfgPatch.playback) cfg.playback = { ...base.playback, ...cfgPatch.playback };
  if (cfgPatch.weather) cfg.weather = { ...base.weather, ...cfgPatch.weather };
  if (cfgPatch.camera) cfg.camera = { ...base.camera, ...cfgPatch.camera };
  await eng.load(cfg);
  eng.renderAt(t);
  const buf = canvas.toBuffer("image/png");
  writeFileSync(join(root, file), buf);
  const rs = eng.rendererStats;
  console.log(
    `wrote ${file} (${buf.length} bytes) — ${label}: theme=${cfg.theme} weather=${eng.effectiveWeather.kind}/${eng.effectiveWeather.intensity} text=${eng.lastFrame?.textCount} clamps=${rs ? "" : ""}${eng.rendererStats ? "" : ""} font=${eng.fontStatus.status}`,
  );
  eng.destroy();
}

const THEMES = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night"];
for (const theme of THEMES) {
  // camera "auto" + weather "auto": the theme's own defaults drive the look
  await renderFrame({ theme, camera: { mode: "auto" }, weather: { kind: "auto", intensity: 0 } }, 1600, `m3-preview-${theme}.png`, `hold of 我`);
}
await renderFrame(
  { theme: "winter-letter", camera: { mode: "auto" }, weather: { kind: "auto", intensity: 0 } },
  3000 + 1600, // hold of 想 with snow falling (different glyph + flake field)
  "m3-preview-winter-snow.png",
  "winter snowfall",
);
await renderFrame(
  { theme: "neon-future", camera: { mode: "auto" }, weather: { kind: "heavy-rain", intensity: 1 } },
  1600,
  "m3-preview-neon-rain.png",
  "neon heavy rain",
);
