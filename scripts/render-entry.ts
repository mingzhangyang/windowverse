// Entry point for scripts/render-frame.mjs — re-exports the engine pieces the
// headless renderer needs. Bundled with esbuild at script runtime.
export { CityLightEngineImpl } from "../src/engine/engine";
export { createDefaultShowConfig } from "../src/engine/config/showConfig";
export { setCanvasFactory } from "../src/engine/renderer/canvasFactory";
