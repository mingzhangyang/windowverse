import { defineConfig, loadEnv } from "vite";

/** Where the production site lives (Cloudflare Pages custom domain). */
export const PRODUCTION_ORIGIN = "https://skyletter.orangely.xyz";

/**
 * The origin baked into social/canonical meta. SITE_URL overrides it (e.g.
 * a staging host); unset or empty means production. Builds never depend on
 * a dashboard variable being present.
 */
export function resolveSiteUrl(env: Record<string, string | undefined>): string {
  const v = (env.SITE_URL ?? "").trim();
  return v || PRODUCTION_ORIGIN;
}

/**
 * Social crawlers want absolute og:image / og:url values, and search engines
 * should index one host only (not *.pages.dev or a preview). Make the image
 * paths absolute and add og:url and <link rel="canonical"> for `siteUrl`.
 * An invalid origin leaves the HTML untouched.
 */
export function absolutizeSocialMeta(html: string, siteUrl: string | undefined): string {
  const site = (siteUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s"]+$/i.test(site)) return html;
  return html
    .replace(/(<meta (?:property="og:image"|name="twitter:image") content=")(\/[^"]*)"/g, `$1${site}$2"`)
    .replace(/(<meta property="og:type"[^>]*\/>)/, `$1\n<meta property="og:url" content="${site}/"/>`)
    .replace(/(<link rel="manifest"[^>]*\/>)/, `<link rel="canonical" href="${site}/"/>\n$1`);
}

export default defineConfig(({ mode }) => ({
  build: { target: "es2022" },
  plugins: [{
    name: "skyletter-social-meta",
    transformIndexHtml: (html) => absolutizeSocialMeta(html, resolveSiteUrl(loadEnv(mode, ".", "SITE_"))),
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
