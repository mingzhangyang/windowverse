import { defineConfig, loadEnv, type Plugin } from "vite";
import { firstPaint } from "./build/firstPaint";
import { minifyShaders } from "./build/minifyGlsl";
import { themeCovers } from "./build/themeCovers";
import { readFileSync, existsSync } from "node:fs";
import { BUNDLED_FONT_DIR, BUNDLED_FONT_FILE, BUNDLED_FONT_SLICES } from "./src/engine/glyph/bundledFontData";
import { LETTER_FONT_DIR, LETTER_FONT_FILE, LETTER_FONT_SLICES } from "./src/app/letterFontData";
import { PIXEL_FONT_DIR, PIXEL_FONT_FILE, PIXEL_FONT_SLICES } from "./src/engine/renderer/world/strokes/pixelFontData";

/**
 * Ships the bundled fonts: the Noto Sans SC Bold slices listed in
 * bundledFontData.ts (stage glyphs) and the Noto Serif SC 500 slices listed
 * in letterFontData.ts (the letter title, U10) and the Fusion Pixel 12px
 * slices in pixelFontData.ts (one-window strokes, cut into
 * assets/fonts/pixel), copied to fonts/<dir>/ with the OFL license.
 * Outside /assets/ on purpose: the service worker precaches /assets/ at
 * install, while font slices are fetched (and runtime-cached) only when a
 * show's text needs them.
 */
function bundledFonts(): Plugin {
  const fonts = [
    { pkg: "noto-sans-sc", dir: BUNDLED_FONT_DIR, file: BUNDLED_FONT_FILE, slices: BUNDLED_FONT_SLICES },
    { pkg: "noto-serif-sc", dir: LETTER_FONT_DIR, file: LETTER_FONT_FILE, slices: LETTER_FONT_SLICES },
    { pkg: "fusion-pixel-12px-monospaced-sc", cut: "assets/fonts/pixel", dir: PIXEL_FONT_DIR, file: PIXEL_FONT_FILE, slices: PIXEL_FONT_SLICES },
  ].map((f) => ({
    src: `node_modules/@fontsource/${f.pkg}`,
    // Slices cut by scripts/slice-pixel-font.py live in this repository.
    from: f.cut ?? `node_modules/@fontsource/${f.pkg}/files`,
    pkg: f.pkg,
    dir: f.dir,
    prefix: `/fonts/${f.dir}/`,
    version: /-(\d+\.\d+\.\d+)(?:-[0-9a-f]{8})?$/.exec(f.dir)![1],
    files: f.slices.split(";").map((e) => f.file(e.slice(0, e.indexOf(":")))),
  }));
  const check = () => {
    for (const f of fonts) {
      const pkg = JSON.parse(readFileSync(`${f.src}/package.json`, "utf8")) as { version: string };
      if (pkg.version !== f.version) throw new Error(`@fontsource/${f.pkg} is ${pkg.version}, the font table expects ${f.version}: run node scripts/gen-bundled-font.mjs`);
      for (const file of f.files) if (!existsSync(`${f.from}/${file}`)) throw new Error(`missing font slice ${file}`);
    }
  };
  return {
    name: "skyletter-bundled-font",
    configureServer(server) {
      check();
      server.middlewares.use((req, res, next) => {
        const path = ((req as { url?: string }).url ?? "").split("?")[0]!;
        for (const f of fonts) {
          const file = path.startsWith(f.prefix) ? path.slice(f.prefix.length) : "";
          if (!f.files.includes(file)) continue;
          res.setHeader("Content-Type", "font/woff2");
          res.end(readFileSync(`${f.from}/${file}`));
          return;
        }
        next();
      });
    },
    generateBundle() {
      check();
      for (const f of fonts) {
        for (const file of f.files) this.emitFile({ type: "asset", fileName: `fonts/${f.dir}/${file}`, source: readFileSync(`${f.from}/${file}`) });
        this.emitFile({ type: "asset", fileName: `fonts/${f.dir}/LICENSE.txt`, source: readFileSync(`${f.src}/LICENSE`) });
      }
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
  // Scan only the app for dependencies. Experiments under experiments/ may
  // keep their own node_modules (U26d installs three.js there); without them
  // the default scan of every .html file prints an error on each dev start.
  optimizeDeps: { entries: ["index.html"] },
  build: {
    target: "es2022",
    // Shader sources are needed only by the lazy WebGL backend. Let Vite
    // preload them alongside the driver and cache them independently.
    rollupOptions: { output: { manualChunks(id) {
      if (id.endsWith("/engine/renderer/gl/glShaders.ts")) return "glShaders";
      // Fireworks, snow and rain of the 3D cities: beside the stage chunk, to
      // keep each lazy chunk inside its budget.
      if (/\/renderer\/world\/(sparks|snow|rain)\.ts$/.test(id)) return "particles";
    } } },
  },
  plugins: [firstPaint(), bundledFonts(), themeCovers(), minifyShaders(), {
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
      // The landing stills are left out: one device needs only one of them,
      // and a recipient neither. The worker keeps the one a page asked for.
      const assets = Object.keys(bundle).filter((name) => name.startsWith("assets/") && !name.startsWith("assets/landing-")).sort().map((name) => `/${name}`);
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
