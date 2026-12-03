import { defineConfig, loadEnv, type Plugin } from "vite";
import { readFileSync, existsSync } from "node:fs";
import { BUNDLED_FONT_DIR, BUNDLED_FONT_FILE, BUNDLED_FONT_SLICES } from "./src/engine/glyph/bundledFontData";

/**
 * Ships the bundled glyph font (src/engine/glyph/bundledFont.ts): the
 * Noto Sans SC Bold slices listed in bundledFontData.ts, copied from
 * node_modules/@fontsource/noto-sans-sc to fonts/<dir>/ with the OFL
 * license. Outside /assets/ on purpose: the service worker precaches
 * /assets/ at install, while font slices are fetched (and runtime-cached)
 * only when a show's text needs them.
 */
function bundledFont(): Plugin {
  const src = "node_modules/@fontsource/noto-sans-sc";
  const files = BUNDLED_FONT_SLICES.split(";").map((e) => BUNDLED_FONT_FILE(e.slice(0, e.indexOf(":"))));
  const prefix = `/fonts/${BUNDLED_FONT_DIR}/`;
  const version = BUNDLED_FONT_DIR.slice(BUNDLED_FONT_DIR.lastIndexOf("-") + 1);
  const check = () => {
    const pkg = JSON.parse(readFileSync(`${src}/package.json`, "utf8")) as { version: string };
    if (pkg.version !== version) throw new Error(`@fontsource/noto-sans-sc is ${pkg.version}, bundledFontData.ts expects ${version}: run node scripts/gen-bundled-font.mjs`);
    for (const f of files) if (!existsSync(`${src}/files/${f}`)) throw new Error(`missing font slice ${f}`);
  };
  return {
    name: "skyletter-bundled-font",
    configureServer(server) {
      check();
      server.middlewares.use((req, res, next) => {
        const path = ((req as { url?: string }).url ?? "").split("?")[0]!;
        const file = path.startsWith(prefix) ? path.slice(prefix.length) : "";
        if (!files.includes(file)) return next();
        res.setHeader("Content-Type", "font/woff2");
        res.end(readFileSync(`${src}/files/${file}`));
      });
    },
    generateBundle() {
      check();
      for (const f of files) this.emitFile({ type: "asset", fileName: `fonts/${BUNDLED_FONT_DIR}/${f}`, source: readFileSync(`${src}/files/${f}`) });
      this.emitFile({ type: "asset", fileName: `fonts/${BUNDLED_FONT_DIR}/LICENSE.txt`, source: readFileSync(`${src}/LICENSE`) });
    },
  };
}

/**
 * Social crawlers want absolute og:image / og:url values, but the
 * production origin is a deploy setting, not a repo constant. With
 * SITE_URL set at build time (e.g. https://skyletter.orangely.xyz) the
 * root-relative image paths become absolute and og:url is added; without
 * it the build keeps root-relative paths (fine for previews and tests).
 */
export function absolutizeSocialMeta(html: string, siteUrl: string | undefined): string {
  const site = (siteUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s"]+$/i.test(site)) return html;
  return html
    .replace(/(<meta (?:property="og:image"|name="twitter:image") content=")(\/[^"]*)"/g, `$1${site}$2"`)
    .replace(/(<meta property="og:type"[^>]*\/>)/, `$1\n<meta property="og:url" content="${site}/"/>`);
}

export default defineConfig(({ mode }) => ({
  build: { target: "es2022" },
  plugins: [bundledFont(), {
    name: "skyletter-social-meta",
    transformIndexHtml: (html) => absolutizeSocialMeta(html, loadEnv(mode, ".", "SITE_").SITE_URL),
  }, {
    name: "skyletter-offline-build",
    apply: "build",
    enforce: "post",
    generateBundle: { order: "post", handler(_options, bundle) {
      // Includes entry, dynamic chunks, CSS and other emitted Vite assets.
      const assets = Object.keys(bundle).filter((name) => name.startsWith("assets/")).sort().map((name) => `/${name}`);
      if (!assets.length) throw new Error("No build assets available for offline precache");
      // Fingerprinted asset names identify this build. Separate caches keep
      // a waiting worker from overwriting the active worker's offline shell.
      let hash = 2166136261;
      const html = bundle["index.html"];
      const fingerprint = assets.join("\n") + (html?.type === "asset" ? String(html.source) : "");
      for (const ch of fingerprint) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
      this.emitFile({
        type: "asset",
        fileName: "sw-build.js",
        source: `self.SKYLETTER_BUILD_ID=${JSON.stringify((hash >>> 0).toString(16))};\nself.SKYLETTER_BUILD_ASSETS=${JSON.stringify(assets)};\n`,
      });
    } },
  }],
}));
