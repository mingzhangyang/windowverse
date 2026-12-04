// U8 visual QA: the city holding its breath. For every theme, renders the
// default show before the first letter (t=0, city at rest) and at the hold
// of 我, plus the English starter at the hold of "Miss", as a contact sheet.
// Usage: node scripts/render-u8.mjs [outputDir]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas } from "@napi-rs/canvas";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = process.argv[2] ?? join(root, "test-results", "u8-letter-prominence");
mkdirSync(output, { recursive: true });
const bundle = join(root, "scripts", ".render-bundle.mjs");
execFileSync(join(root, "node_modules", ".bin", "esbuild"), [
  join(root, "scripts", "render-entry.ts"), "--bundle", "--format=esm", "--platform=node", "--outfile=" + bundle,
], { stdio: "inherit" });
const runtime = await import(bundle);
runtime.setCanvasFactory((w, h) => createCanvas(w, h));

const W = 640, H = 360, cols = 3;
const themes = runtime.THEMES;
const sheet = createCanvas(W * cols, H * themes.length);
const sctx = sheet.getContext("2d");
const base = runtime.createDefaultShowConfig();
const shows = [
  ["rest", base, (s) => 0],
  ["hold-wo", base, (s) => s.segments[0].startMs + s.segments[0].enterMs + s.segments[0].holdMs * 0.5],
  ["hold-miss", { ...base, scenes: [{ text: "Miss you ♡" }], playback: { ...base.playback, latinUnits: "word" } },
    (s) => s.segments[0].startMs + s.segments[0].enterMs + s.segments[0].holdMs * 0.5],
];
for (const [row, theme] of themes.entries()) {
  for (const [col, [label, cfg, at]] of shows.entries()) {
    const canvas = createCanvas(W, H);
    const engine = new runtime.CityLightEngineImpl(canvas);
    await engine.load({ ...cfg, theme: theme.id, camera: { mode: "fixed" } });
    engine.quality.level = 0;
    engine.renderAt(at(engine.schedule));
    writeFileSync(join(output, `u8-${theme.id}-${label}.png`), canvas.toBuffer("image/png"));
    sctx.drawImage(canvas, col * W, row * H);
    sctx.fillStyle = "rgba(0,0,0,.6)";
    sctx.fillRect(col * W, row * H, 240, 22);
    sctx.fillStyle = "#fff";
    sctx.font = "14px sans-serif";
    sctx.fillText(`${theme.id} · ${label}`, col * W + 6, row * H + 16);
    engine.destroy();
  }
}
writeFileSync(join(output, "u8-contact-sheet.png"), sheet.toBuffer("image/png"));
console.log("wrote", output);
