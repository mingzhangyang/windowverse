import { readFileSync } from "node:fs";
import { transformWithEsbuild, type Plugin } from "vite";

const BOOT = "/src/app/boot.js";
/** The stills boot.js may ask for: the built file and the source. */
const STILLS = [
  ["tall", /^assets\/landing-tall-/, "/src/app/landing-tall.webp"],
  ["wide", /^assets\/landing-wide-/, "/src/app/landing-wide.webp"],
] as const;

/**
 * What the page needs before its first paint: src/app/boot.js as a classic
 * script in the head, and the inline style without its comments and layout.
 * Vite bundles only module scripts, and those run after the first paint; an
 * inline one would need an exception in the CSP (public/_headers).
 */
export function firstPaint(): Plugin {
  let building = false;
  return {
    name: "skyletter-first-paint",
    configResolved(config) { building = config.command === "build"; },
    async buildStart() {
      if (!building) return;
      const { code } = await transformWithEsbuild(readFileSync("." + BOOT, "utf8"), "boot.js", { minify: true });
      this.emitFile({ type: "asset", name: "boot.js", source: code });
    },
    transformIndexHtml: {
      order: "post",
      async handler(html, { bundle }) {
        const files = (test: RegExp) => Object.keys(bundle ?? {}).filter((n) => test.test(n));
        const built = (test: RegExp, source: string) => {
          if (!building) return source;
          const [name, other] = files(test);
          if (!name || other) throw new Error(`first paint: expected one file for ${test}`);
          return "/" + name;
        };
        const src = built(/^assets\/boot-/, BOOT);
        if (building) {
          const [all, css] = /<style>([\s\S]*?)<\/style>/.exec(html) ?? [];
          if (!all) throw new Error("index.html has lost its inline style");
          const { code } = await transformWithEsbuild(css!, "inline.css", { loader: "css", minifyWhitespace: true, target: "esnext" });
          html = html.replace(all, () => `<style>${code.trim()}</style>`);
        }
        const stills = STILLS.map(([key, test, source]) => `data-${key}="${built(test, source)}"`);
        // Ahead of the stylesheet, which would hold it up.
        return html.replace("<style>", () => `<script src="${src}" ${stills.join(" ")}></script>\n<style>`);
      },
    },
  };
}
