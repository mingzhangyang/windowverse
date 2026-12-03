// Headless visual verification (M5): poster (1080x1350) composed from a real
// engine frame + a real play-link QR, a standalone QR PNG (decode-checked
// separately with jsQR), and the OG image (public/og-image.jpg, 1200x630, JPEG q85 — social
// previews should stay well under ~200 KB; the PNG was ~560 KB).
// Usage: node scripts/render-m5.mjs [seed]
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seed = Number(process.argv[2] ?? 42);

const bundlePath = join(root, "scripts", ".render-bundle.mjs");
execFileSync(
  join(root, "node_modules", ".bin", "esbuild"),
  [join(root, "scripts", "render-entry.ts"), "--bundle", "--format=esm", "--platform=node", `--outfile=${bundlePath}`],
  { stdio: "inherit" },
);

const napi = await import("@napi-rs/canvas");
// Hosts without system CJK fonts can supply font files explicitly, e.g.
//   CJK_SANS_FONT=/path/NotoSansSC.ttf CJK_SERIF_FONT=/path/NotoSerifSC.ttf node scripts/render-m5.mjs
// (registered under the family names the engine and the OG band ask for).
for (const [env, family] of [["CJK_SANS_FONT", "Noto Sans CJK SC"], ["CJK_SERIF_FONT", "Noto Serif CJK SC"]]) {
  const file = process.env[env];
  if (file && !napi.GlobalFonts.registerFromPath(file, family)) throw new Error(`could not load ${env}=${file}`);
}
const engine = await import(bundlePath);
engine.setCanvasFactory((w, h) => napi.createCanvas(w, h));

// --- a real play link for the default show (canvas glyph source, like the
// browser editor would produce) ---
const cfg = { ...engine.createDefaultShowConfig(), seed };
const links = await engine.buildShareLinks(cfg, "https://skyletter.orangely.xyz", "/", new engine.CanvasGlyphSource({}));
console.log(`play URL: ${links.playUrl.length} chars, snapshot included: ${links.snapshotIncluded}`);
writeFileSync(join(root, "m5-preview-playurl.txt"), links.playUrl);

// --- engine frame at the hold of 我 ---
const frame = napi.createCanvas(1280, 720);
const eng = new engine.CityLightEngineImpl(frame);
await eng.load(cfg);
eng.renderAt(1600);

// --- poster 1080x1350 ---
const theme = engine.getTheme(cfg.theme);
const size = engine.POSTER_SIZES["4:5"];
const poster = napi.createCanvas(size.width, size.height);
const qr = engine.encodeQr(links.playUrl);
console.log(`QR: version ${qr.version}, ${qr.size}x${qr.size} modules`);
engine.drawPoster(poster.getContext("2d"), {
  frame,
  width: size.width,
  height: size.height,
  text: engine.posterHeadline(cfg.scenes.map((s) => s.text).join("")),
  bgTop: theme.sky.top,
  bgBottom: theme.sky.bottom,
  accent: theme.textColor,
  qr,
});
const posterBuf = poster.toBuffer("image/png");
writeFileSync(join(root, "m5-preview-poster.png"), posterBuf);
console.log(`wrote m5-preview-poster.png (${posterBuf.length} bytes)`);

// --- standalone QR PNG (jsQR decode check runs outside this script) ---
const scale = 5;
const dim = (qr.size + 8) * scale;
const qrCanvas = napi.createCanvas(dim, dim);
engine.drawQr(qrCanvas.getContext("2d"), qr, 0, 0, scale);
const qrBuf = qrCanvas.toBuffer("image/png");
writeFileSync(join(root, "m5-preview-qr.png"), qrBuf);
console.log(`wrote m5-preview-qr.png (${qrBuf.length} bytes, ${dim}x${dim})`);

// --- OG image 1200x630: engine frame + brand band ---
const og = napi.createCanvas(1200, 630);
const ogEng = new engine.CityLightEngineImpl(og);
await ogEng.load({ ...cfg, aspectRatio: "16:9" });
ogEng.renderAt(1600);
const octx = og.getContext("2d");
const grad = octx.createLinearGradient(0, 400, 0, 630);
grad.addColorStop(0, "rgba(4,8,20,0)");
grad.addColorStop(1, "rgba(4,8,20,0.92)");
octx.fillStyle = grad;
octx.fillRect(0, 400, 1200, 230);
octx.fillStyle = "#f5efdd";
octx.font = "600 64px 'Noto Serif CJK SC','Noto Serif SC',serif";
octx.fillText("天际来信 · SkyLetter", 56, 545);
octx.font = "30px 'Noto Sans CJK SC','Noto Sans SC',sans-serif";
octx.fillStyle = "rgba(245,239,221,0.78)";
octx.fillText("有些话，值得点亮一座城", 58, 592);
mkdirSync(join(root, "public"), { recursive: true });
const ogBuf = og.toBuffer("image/jpeg", 85);
writeFileSync(join(root, "public", "og-image.jpg"), ogBuf);
console.log(`wrote public/og-image.jpg (${ogBuf.length} bytes)`);
eng.destroy();
ogEng.destroy();
