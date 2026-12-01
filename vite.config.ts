import { defineConfig } from "vite";

export default defineConfig({
  build: { target: "es2022" },
  plugins: [{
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
});
