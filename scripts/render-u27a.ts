// Offline review of the opt-in compositions. No changes to the player,
// shared theme registry, or renderer caches between shots.
import { writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { cityFromBlueprint } from "../src/engine/city/cityFromBlueprint";
import { MINIMAL_NOIR_V1 } from "../src/engine/city/minimalNoirBlueprint";
import { NEON_FUTURE_V1 } from "../src/engine/city/neonFutureBlueprint";
import { HARBOR_LIGHTS_V1 } from "../src/engine/city/harborLightsBlueprint";
import { MOONLIT_CITY_V1 } from "../src/engine/city/moonlitCityBlueprint";
import { WINTER_LETTER_V1 } from "../src/engine/city/winterLetterBlueprint";
import { MIDNIGHT_GOLD_V1 } from "../src/engine/city/midnightGoldBlueprint";
import { CanvasGlyphSource, EmbeddedGlyphSource } from "../src/engine/glyph/glyph";
import { FacadeMapper } from "../src/engine/mapping/mapper";
import { setCanvasFactory } from "../src/engine/renderer/canvasFactory";
import { CanvasRenderer, computeFrame } from "../src/engine/renderer/renderer";

setCanvasFactory((w, h) => createCanvas(w, h));
const [blueprint, name] = process.argv.includes("--noir") ? [MINIMAL_NOIR_V1, "u27c-noir"] as const
  : process.argv.includes("--neon") ? [NEON_FUTURE_V1, "u27c-neon"] as const
  : process.argv.includes("--harbor") ? [HARBOR_LIGHTS_V1, "u27c-harbor"] as const
  : process.argv.includes("--moon") ? [MOONLIT_CITY_V1, "u27c-moon"] as const
  : process.argv.includes("--winter") ? [WINTER_LETTER_V1, "u27c"] as const
  : [MIDNIGHT_GOLD_V1, "u27a"] as const;
const time = blueprint === NEON_FUTURE_V1 ? 8000 : blueprint === HARBOR_LIGHTS_V1 ? 6000 : 4000;
const silhouette = process.argv.includes("--silhouette");
const words = process.argv.includes("--words");
const glyphs = words ? new CanvasGlyphSource() : new EmbeddedGlyphSource();
const matrixSize = words ? 24 : 16;
const height = 720;
const widths = [1280, 720, 405, 576];
const gap = 16;
const sheet = createCanvas(widths.reduce((a, b) => a + b + gap, gap), height + 2 * gap);
const ctx = sheet.getContext("2d");
ctx.fillStyle = "#080c16";
ctx.fillRect(0, 0, sheet.width, sheet.height);
if (silhouette) ctx.filter = "grayscale(100%)";
let x = gap;
for (const width of widths) {
  const { city, theme } = cityFromBlueprint(blueprint, {
    seed: 20261129, aspect: width / height, matrixSize,
  });
  const count = city.buildings.filter(b => b.isDisplay).length;
  const phrase = count === 4 ? "我想你了" : count === 3 ? "我想你" : "想你";
  const text = Array.from(words ? phrase : "♡", g => glyphs.rasterize(g, matrixSize));
  const mapped = new FacadeMapper().map(city, text, { letterSpacing: 3 });
  if (mapped.fallback !== "none") throw new Error(mapped.reason);
  const canvas = createCanvas(width, height);
  const renderer = new CanvasRenderer(canvas);
  if (silhouette) {
    renderer.renderFrame(city, computeFrame(city, mapped, 0, time), { timeMs: time, weather: null });
  } else if (blueprint === NEON_FUTURE_V1 || blueprint === MINIMAL_NOIR_V1) {
    const frame = computeFrame(city, mapped, 1, time, { textColor: theme.textColor, ambientPalette: theme.ambientPalette, ambientScale: blueprint === MINIMAL_NOIR_V1 ? theme.ambientScale : undefined });
    renderer.renderFrame(city, frame, { timeMs: time });
  } else {
    renderer.render(city, mapped, 1, time);
  }
  ctx.drawImage(canvas, x, gap);
  renderer.destroy();
  x += width + gap;
}
writeFileSync(`test-results/${name}${silhouette ? "-silhouette" : words ? "-words" : ""}.png`, sheet.toBuffer("image/png"));
