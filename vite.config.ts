import { defineConfig, loadEnv } from "vite";

/**
 * Social crawlers want absolute og:image / og:url values, but the
 * production origin is a deploy setting, not a repo constant. With
 * SITE_URL set at build time (e.g. https://windowverse.pages.dev) the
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
  plugins: [{
    name: "windowverse-social-meta",
    transformIndexHtml: (html) => absolutizeSocialMeta(html, loadEnv(mode, ".", "SITE_").SITE_URL),
  }, {
    name: "windowverse-offline-build",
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
        source: `self.WINDOWVERSE_BUILD_ID=${JSON.stringify((hash >>> 0).toString(16))};\nself.WINDOWVERSE_BUILD_ASSETS=${JSON.stringify(assets)};\n`,
      });
    } },
  }],
}));
