// Static build of the bench page for a Cloudflare Pages preview, so phones
// can open it. Run from the repository root:
//   npx vite build --config experiments/u26c-bench/vite.config.ts
// It reuses the app's plugins (bundled glyph fonts, headers) and writes only
// this page to test-results/u26c-site; the app's own build is unchanged.
// The page moves to the site root without its <base> tag: glyph fonts load
// from fonts/ against the document base, and the site CSP sets
// base-uri 'none'.
import { defineConfig, mergeConfig, type Plugin, type UserConfig } from "vite";
import app from "../../vite.config";

const PAGE = "experiments/u26c-bench/index.html";

function benchAtRoot(): Plugin {
  return {
    name: "u26c-bench-at-root",
    apply: "build",
    enforce: "post",
    transformIndexHtml: (html) => html.replace(/<!-- Glyph fonts[\s\S]*?-->\n<base href="\/">\n/, ""),
    // Vite emits the HTML in its own generateBundle; move it afterwards.
    generateBundle: { order: "post", handler(_options, bundle) {
      const page = bundle[PAGE];
      if (page?.type !== "asset") throw new Error(`missing ${PAGE}`);
      delete bundle[PAGE];
      this.emitFile({ type: "asset", fileName: "index.html", source: page.source });
    } },
  };
}

export default defineConfig((env) => mergeConfig(
  (typeof app === "function" ? app(env) : app) as UserConfig,
  {
    plugins: [benchAtRoot()],
    build: { outDir: "test-results/u26c-site", emptyOutDir: true, rollupOptions: { input: PAGE } },
  },
));
