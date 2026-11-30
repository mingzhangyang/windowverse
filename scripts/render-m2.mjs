// Headless visual verification (M2): runs the REAL engine + animator +
// renderer on @napi-rs/canvas and exports three frames (1280x720, seed 42):
//   (a) m2-preview-ripple.png — 「想」 mid-enter with the ripple effect
//       (progress ~0.5: a partial radial lit pattern must be visible)
//   (b) m2-preview-scroll.png — scroll mode mid-frame: the sentence
//       今晚，整座城市为你而亮 distributed across multiple buildings
//   (c) m2-preview-morph.png — morph mid-transition between 我 and 想
//       (shared windows stay lit, only the difference animates)
// Usage: node scripts/render-m2.mjs [seed]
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

async function renderFrame(cfgPatch, timeOf, file, label) {
  const canvas = napi.createCanvas(1280, 720);
  const eng = new engine.CityLightEngineImpl(canvas);
  const cfg = { ...engine.createDefaultShowConfig(), seed, ...cfgPatch };
  if (cfgPatch.playback) cfg.playback = { ...engine.createDefaultShowConfig().playback, ...cfgPatch.playback };
  if (cfgPatch.city) cfg.city = { ...engine.createDefaultShowConfig().city, ...cfgPatch.city };
  await eng.load(cfg);
  const t = typeof timeOf === "function" ? timeOf(eng) : timeOf;
  eng.renderAt(t);
  const buf = canvas.toBuffer("image/png");
  writeFileSync(join(root, file), buf);
  const at = eng.transportAt(t);
  console.log(
    `wrote ${file} (${buf.length} bytes) — ${label}: t=${Math.round(t)}ms segment=${at?.segment.index} phase=${at?.phase} progress=${at?.progress.toFixed(2)} unit="${at?.unit?.text ?? ""}" font=${eng.fontStatus.status} textWindows=${eng.lastFrame?.textCount}`,
  );
  eng.destroy();
}

// (a) ripple mid-enter of 想 (segment 1): enter 900ms * preset scale 1
await renderFrame(
  { playback: { mode: "per-char", enter: "ripple", hold: "static", exit: "fade", loop: false } },
  3000 + 450,
  "m2-preview-ripple.png",
  "ripple mid-enter 想",
);

// (b) scroll mid-frame of a longer sentence across the skyline
await renderFrame(
  {
    title: "今晚，整座城市为你而亮",
    scenes: [{ text: "今晚，整座城市为你而亮" }],
    playback: { mode: "scroll", scrollDirection: "rtl", loop: false },
  },
  (eng) => eng.durationMs * 0.45,
  "m2-preview-scroll.png",
  "scroll mid-frame",
);

// (c) morph mid-transition between 我 (segment 0) and 想 (segment 1):
// exit phase midpoint of segment 0 = 900 + 1400 + 350
await renderFrame(
  { playback: { mode: "per-char", enter: "fade-in", hold: "static", exit: "morph", loop: true } },
  900 + 1400 + 350,
  "m2-preview-morph.png",
  "morph mid-transition 我->想",
);
