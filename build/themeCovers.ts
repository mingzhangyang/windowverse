// U2: build-time engine-rendered JPEG covers. Only the resulting asset
// URLs reach the client; @napi-rs/canvas remains a dev/build dependency.
import { createCanvas } from "@napi-rs/canvas";
import type { Plugin } from "vite";
import { CityLightEngineImpl } from "../src/engine/engine";
import { getCanvasFactory, setCanvasFactory } from "../src/engine/renderer/canvasFactory";
import type { ThemeId } from "../src/engine/config/showConfig";
import { THEMES } from "../src/engine/themes/themes";
import { SAMPLE_WIDTH, SAMPLE_HEIGHT, sampleConfig, sampleStillTime, themeSampleChoice } from "../src/app/creativeSamples";

const VIRTUAL = "virtual:skyletter-theme-covers";
const RESOLVED = "\0" + VIRTUAL;
const DEV_PREFIX = "/__skyletter_theme_covers/";
export const MAX_THEME_COVER_BYTES = 40 * 1024;

export async function renderThemeCovers(): Promise<Map<ThemeId, Uint8Array>> {
  const previous = getCanvasFactory();
  const covers = new Map<ThemeId, Uint8Array>();
  setCanvasFactory((w, h) => createCanvas(w, h));
  try {
    for (const theme of THEMES) {
      const canvas = createCanvas(SAMPLE_WIDTH, SAMPLE_HEIGHT);
      const engine = new CityLightEngineImpl(canvas);
      try {
        const cfg = sampleConfig(themeSampleChoice(theme.id));
        await engine.load(cfg);
        engine.renderAt(sampleStillTime(cfg));
        if (!engine.lastFrame?.textCount) throw new Error("Theme cover has no lit text: " + theme.id);
        // Prefer the highest quality that stays within the explicit budget.
        let jpeg = canvas.toBuffer("image/jpeg", 84);
        for (const q of [76, 68, 60]) {
          if (jpeg.length <= MAX_THEME_COVER_BYTES) break;
          jpeg = canvas.toBuffer("image/jpeg", q);
        }
        if (jpeg.length > MAX_THEME_COVER_BYTES) throw new Error("Theme cover exceeds budget: " + theme.id);
        covers.set(theme.id, new Uint8Array(jpeg));
      } finally { engine.destroy(); }
    }
    return covers;
  } finally { setCanvasFactory(previous); }
}

export function themeCovers(): Plugin {
  let building = false;
  let pending: Promise<Map<ThemeId, Uint8Array>> | undefined;
  // One render job per Vite instance, including parallel dev image requests.
  const getCovers = () => pending ??= renderThemeCovers();
  return {
    name: "skyletter-theme-covers",
    configResolved(config) { building = config.command === "build"; },
    resolveId(id) { return id === VIRTUAL ? RESOLVED : null; },
    async load(id) {
      if (id !== RESOLVED) return null;
      if (!building) {
        return "export default " + JSON.stringify(Object.fromEntries(THEMES.map((t) => [t.id, DEV_PREFIX + t.id + ".jpg"])));
      }
      const covers = await getCovers();
      const entries: string[] = [];
      for (const [theme, source] of covers) {
        // Rollup emits a fingerprinted assets/ URL. The existing offline
        // build plugin automatically precaches every emitted assets/ file.
        const ref = this.emitFile({ type: "asset", name: "skyletter-theme-" + theme + ".jpg", source });
        entries.push(JSON.stringify(theme) + ":import.meta.ROLLUP_FILE_URL_" + ref);
      }
      return "export default {" + entries.join(",") + "}";
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = ((req as { url?: string }).url ?? "").split("?")[0];
        const theme = THEMES.find((t) => path === DEV_PREFIX + t.id + ".jpg");
        if (!theme) return next();
        void getCovers().then((covers) => {
          const bytes = covers.get(theme.id);
          if (!bytes) throw new Error("Missing theme cover: " + theme.id);
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "no-cache");
          res.end(bytes);
        }).catch(next);
      });
    },
  };
}
