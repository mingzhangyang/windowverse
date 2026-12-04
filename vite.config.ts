import { defineConfig, loadEnv, type Plugin } from "vite";
import { themeCovers } from "./build/themeCovers";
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

/** Where the production site lives (Cloudflare Pages custom domain). */
export const PRODUCTION_ORIGIN = "https://skyletter.orangely.xyz";

/**
 * `value` as a bare http(s) origin ("https://host[:port]"), or null when it
 * carries anything else: credentials, a path, a query or a fragment, an
 * invalid port, another scheme. A trailing "/" is fine.
 */
export function parseOrigin(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
  // `new URL` drops a bare "?" or "#"; reject those spellings too.
  if (/[?#]/.test(value)) return null;
  return url.origin;
}

/**
 * The origin baked into social/canonical meta. SITE_URL overrides it (e.g.
 * a staging host); unset or empty means production, so builds never depend
 * on a dashboard variable. An invalid explicit override fails the build
 * rather than silently shipping broken URLs.
 */
export function resolveSiteUrl(env: Record<string, string | undefined>): string {
  const raw = (env.SITE_URL ?? "").trim();
  if (!raw) return PRODUCTION_ORIGIN;
  const origin = parseOrigin(raw);
  if (!origin) throw new Error(`SITE_URL must be a bare http(s) origin such as ${PRODUCTION_ORIGIN}, got ${JSON.stringify(raw)}`);
  return origin;
}

/**
 * Social crawlers want absolute og:image / og:url values. Make the image
 * paths absolute and add og:url and <link rel="canonical"> for `siteUrl`.
 * Canonical is a preference signal for search engines, not an exclusion:
 * the pages.dev host is kept out by public/_headers (noindex) and a
 * redirect (docs/DEPLOY.md). An invalid origin leaves the HTML untouched.
 */
export function absolutizeSocialMeta(html: string, siteUrl: string | undefined): string {
  const site = siteUrl === undefined ? null : parseOrigin(siteUrl);
  if (!site) return html;
  return html
    .replace(/(<meta (?:property="og:image"|name="twitter:image") content=")(\/[^"]*)"/g, `$1${site}$2"`)
    .replace(/(<meta property="og:type"[^>]*\/>)/, `$1\n<meta property="og:url" content="${site}/"/>`)
    .replace(/(<link rel="manifest"[^>]*\/>)/, `<link rel="canonical" href="${site}/"/>\n$1`);
}

/** robots.txt for `origin` (a value from resolveSiteUrl). */
export function robotsTxt(origin: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

/** The one-URL sitemap for `origin` (a value from resolveSiteUrl). */
export function sitemapXml(origin: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n</urlset>\n`;
}

export default defineConfig(({ mode }) => {
  // One origin for canonical, og:url/og:image, robots.txt and sitemap.xml.
  const site = resolveSiteUrl(loadEnv(mode, ".", "SITE_"));
  return {
  build: { target: "es2022" },
  plugins: [bundledFont(), themeCovers(), {
    name: "skyletter-social-meta",
    transformIndexHtml: (html: string) => absolutizeSocialMeta(html, site),
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt(site) });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(site) });
    },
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
};
});
