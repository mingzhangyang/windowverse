// Entry point for scripts/render-frame.mjs — re-exports the engine pieces the
// headless renderer needs. Bundled with esbuild at script runtime.
export { CityLightEngineImpl } from "../src/engine/engine";
export { createDefaultShowConfig } from "../src/engine/config/showConfig";
export { setCanvasFactory } from "../src/engine/renderer/canvasFactory";
// M5: sharing / poster / QR pieces for headless verification renders.
export { buildShareLinks } from "../src/sharing/share";
export { CanvasGlyphSource } from "../src/engine/glyph/glyph";
export { encodeQr, drawQr } from "../src/sharing/qr/qr";
export { POSTER_SIZES, drawPoster, posterHeadline } from "../src/sharing/poster";
export { getTheme, THEMES } from "../src/engine/themes/themes";
export { sampleConfig, themeSampleChoice, sampleStillTime } from "../src/app/creativeSamples";
