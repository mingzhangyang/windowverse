// U19b · Light-first prototype — headless comparison.
//
//   node experiments/u19b-light-first/run.mjs [W] [H] [timeMs] [theme,theme,…]
//   node experiments/u19b-light-first/run.mjs --serve [port]
//
// --serve only builds and serves the interactive viewer (theme picker, play,
// time scrubber, wipe between the two renderers) for a real browser + GPU.
//
// Bundles browser-entry.ts with esbuild, serves it (and the bundled Noto
// Sans SC slices, as the app does) on localhost, renders every theme with
// the production Canvas 2D renderer and the light-first WebGL2 renderer from
// ONE engine in headless Chromium, and writes the pairs plus a contact sheet
// to test-results/u19b-light-first/ (git-ignored).
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const out = join(root, "test-results/u19b-light-first");
const site = join(out, "site");
await mkdir(site, { recursive: true });

const serveOnly = process.argv[2] === "--serve";
const [W = 1600, H = 900, T = 4000] = serveOnly ? [] : process.argv.slice(2, 5).map(Number);
const themes = (process.argv[5] ?? "midnight-gold,harbor-lights,neon-future,moonlit-city").split(",");
// optional JSON: {"camera":"push-in","weather":{"kind":"heavy-rain","intensity":0.8},"text":"…"}
const options = process.argv[6] ? JSON.parse(process.argv[6]) : {};

await build({
  entryPoints: [join(here, "browser-entry.ts")],
  bundle: true, format: "esm", platform: "browser", target: "es2022",
  outfile: join(site, "lab.js"), logLevel: "warning",
});
await writeFile(join(site, "index.html"), await readFile(join(here, "index.html"), "utf8"));

const fontDir = join(root, "node_modules/@fontsource/noto-sans-sc/files");
const mime = { ".html": "text/html", ".js": "text/javascript", ".woff2": "font/woff2", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const font = path.match(/^\/fonts\/[^/]+\/([\w.-]+\.woff2)$/);
    const file = font ? join(fontDir, font[1]) : resolve(site, "." + (path === "/" ? "/index.html" : path));
    if (!font && !file.startsWith(site + sep)) throw new Error("outside site");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404); res.end();
  }
});
await new Promise((r) => server.listen(serveOnly ? Number(process.argv[3] ?? 5199) : 0, "127.0.0.1", r));
if (serveOnly) {
  console.log(`viewer: http://127.0.0.1:${server.address().port}/  (Ctrl+C to stop)`);
  await new Promise(() => {});
}
const url = `http://127.0.0.1:${server.address().port}/index.html?headless`;

// Prefer the project's Playwright browser; fall back to a preinstalled
// Chromium (PW_CHROMIUM or /opt/pw-browsers/chromium) when versions differ.
const browser = await chromium.launch().catch(() =>
  chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--headless=new", "--no-sandbox"] }));
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => console.error("pageerror:", e.message));
page.on("console", (m) => { if (m.type() === "error") console.error("console:", m.text()); });
await page.goto(url);
await page.waitForFunction(() => typeof window.renderPair === "function");

const rows = [];
let first = null;
for (const theme of themes) {
  const r = await page.evaluate(([th, t, w, h, o]) => window.renderPair(th, t, w, h, o), [theme, T, W, H, options]);
  for (const [k, v] of [["current", r.current], ["light-first", r.proto]]) {
    await writeFile(join(out, `${theme}-${k}.png`), Buffer.from(v.split(",")[1], "base64"));
  }
  console.log(`${theme}: current ${r.currentMs.toFixed(1)} ms · light-first ${r.protoMs.toFixed(1)} ms (SwiftShader, CPU) · drawn by ${r.backends.join(" / ")}${r.disabled ? ` · GPU off: ${r.disabled}` : ""} · ${JSON.stringify(r.glStats)}`);
  rows.push({ label: theme, current: r.current, proto: r.proto });
  first ??= { theme, current: r.current, proto: r.proto };
}
const cell = { w: 800, h: Math.round(800 * H / W) };
const crops = [];
if (first) crops.push({ ...first, label: `${first.theme}, ${W}×${H}, 1:1`, x: Math.round(W / 2), y: Math.round(H * 0.33), w: cell.w, h: cell.h });
// The same frame at twice the resolution (a 2× screen or a 4K export),
// cropped 1:1: where an analytic, per-pixel renderer should pull ahead.
if (first) {
  const r2 = await page.evaluate(([th, t, w, h, o]) => window.renderPair(th, t, w, h, o), [first.theme, T, W * 2, H * 2, options]);
  for (const [k, v] of [["current", r2.current], ["light-first", r2.proto]]) {
    await writeFile(join(out, `${first.theme}-2x-${k}.png`), Buffer.from(v.split(",")[1], "base64"));
  }
  crops.push({ label: `${first.theme}, ${W * 2}×${H * 2}, 1:1`, current: r2.current, proto: r2.proto, x: Math.round(W * 1.12), y: Math.round(H * 0.62), w: cell.w, h: cell.h });
}
const sheet = await page.evaluate(([rs, c, ce]) => window.composeSheet(rs, c, ce), [rows, crops, cell]);
await writeFile(join(out, "comparison.jpg"), Buffer.from(sheet.split(",")[1], "base64"));
console.log("wrote", join(out, "comparison.jpg"));
await browser.close();
server.close();
