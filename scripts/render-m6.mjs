// Headless asset generation (M6): PWA icon PNGs drawn with the same
// design as public/icon.svg (midnight-gold sky, tower whose lit windows
// form a heart). The PNGs are committed under public/, like
// public/og-image.jpg (scripts/render-m5.mjs). Also the apple-touch-icon
// (180×180, full-bleed: iOS rounds the corners itself and would paint
// transparent corners black) and the small-size favicon: at 16–48 px the
// full scene is mush, so the favicon keeps only the lit heart of windows
// (same geometry as public/favicon.svg), packed into favicon.ico.
// Usage: node scripts/render-m6.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const napi = await import("@napi-rs/canvas");

const HEART = {
  "1,1": 1, "3,1": 1,
  "0,2": 1, "1,2": 1, "2,2": 1, "3,2": 1, "4,2": 1,
  "0,3": 1, "1,3": 1, "2,3": 1, "3,3": 1, "4,3": 1,
  "1,4": 1, "2,4": 1, "3,4": 1,
  "2,5": 1,
};

// Favicon: 5×5 window grid on a rounded night square, heart lit gold.
const FAVICON_HEART = [".x.x.", "xxxxx", "xxxxx", ".xxx.", "..x.."];
function drawFavicon(S) {
  const canvas = napi.createCanvas(S, S);
  const ctx = canvas.getContext("2d");
  const u = S / 32; // public/favicon.svg uses a 32-unit viewBox
  ctx.fillStyle = "#0a1834";
  ctx.beginPath();
  ctx.roundRect(0, 0, S, S, 6 * u);
  ctx.fill();
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      ctx.fillStyle = FAVICON_HEART[r][c] === "x" ? "#ffd98a" : "rgba(150,180,230,0.22)";
      ctx.fillRect((3 + c * 5.4) * u, (3 + r * 5.4) * u, 4.2 * u, 4.2 * u);
    }
  }
  return canvas;
}

function drawIcon(S, { maskable = false, fullBleed = false } = {}) {
  const canvas = napi.createCanvas(S, S);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, "#04081a");
  grad.addColorStop(0.55, "#0a1834");
  grad.addColorStop(0.78, "#12244a");
  grad.addColorStop(1, "#050d1e");
  ctx.fillStyle = grad;
  if (maskable || fullBleed) {
    ctx.fillRect(0, 0, S, S);
  } else {
    const r = S * 0.1875;
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, r);
    ctx.fill();
    // clip the scene to the rounded square
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, r);
    ctx.clip();
  }
  // maskable safe zone: keep the tower inside the central 80%
  const inset = maskable ? 0.1 : 0;
  const ox = S * inset;
  const scale = 1 - inset * 2;
  const X = (v) => ox + v * S * scale;
  const W = (v) => v * S * scale;
  // moon
  ctx.fillStyle = "#f5eeda";
  ctx.beginPath();
  ctx.arc(X(0.8125), X(0.168), W(0.05), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(10,24,52,0.28)";
  ctx.beginPath();
  ctx.arc(X(0.789), X(0.156), W(0.043), 0, Math.PI * 2);
  ctx.fill();
  // side towers
  ctx.fillStyle = "#0a1425";
  ctx.fillRect(X(0.07), X(0.586), W(0.18), W(0.28));
  ctx.fillRect(X(0.758), X(0.523), W(0.172), W(0.344));
  // main tower
  const tx = 0.305, tw = 0.39, ty = 0.172, th = 0.695;
  ctx.fillStyle = "#101d33";
  ctx.fillRect(X(tx), X(ty), W(tw), W(th));
  ctx.fillStyle = "#1b2f4d";
  ctx.fillRect(X(tx), X(ty), W(tw), W(0.012));
  // window grid 5x8, heart lit gold
  const cols = 5, rows = 8, gx = 0.035, gy = 0.031;
  const cw = (tw - gx * (cols + 1)) / cols;
  const ch = (th - gy * (rows + 1)) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = X(tx + gx + (cw + gx) * c);
      const y = X(ty + gy + (ch + gy) * r);
      const w = W(cw), h = W(ch);
      if (HEART[`${c},${r - 1}`]) {
        ctx.fillStyle = "#ffd98a";
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = "#fff6dd";
        ctx.fillRect(x + w * 0.28, y + h * 0.28, w * 0.44, h * 0.44);
      } else {
        ctx.fillStyle = "rgba(150,180,230,0.16)";
        ctx.fillRect(x, y, w, h);
      }
    }
  }
  // water sheen at the bottom
  ctx.fillStyle = "rgba(5,13,30,0.55)";
  ctx.fillRect(0, S * 0.867, S, S * 0.133);
  return canvas;
}

mkdirSync(join(root, "public"), { recursive: true });
for (const [file, size, opts] of [
  ["icon-192.png", 192, {}],
  ["icon-512.png", 512, {}],
  ["icon-maskable-512.png", 512, { maskable: true }],
  ["apple-touch-icon.png", 180, { fullBleed: true }],
]) {
  const buf = drawIcon(size, opts).toBuffer("image/png");
  writeFileSync(join(root, "public", file), buf);
  console.log(`wrote public/${file} (${buf.length} bytes, ${size}x${size})`);
}
// favicon.ico: 16/32/48 PNG frames in one ICO container.
const frames = [16, 32, 48].map((size) => ({ size, png: drawFavicon(size).toBuffer("image/png") }));
const header = Buffer.alloc(6 + 16 * frames.length);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(frames.length, 4);
let offset = header.length;
frames.forEach(({ size, png }, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size, e); header.writeUInt8(size, e + 1);
  header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(png.length, e + 8); header.writeUInt32LE(offset, e + 12);
  offset += png.length;
});
const ico = Buffer.concat([header, ...frames.map((f) => f.png)]);
writeFileSync(join(root, "public", "favicon.ico"), ico);
console.log(`wrote public/favicon.ico (${ico.length} bytes, 16/32/48)`);
// preview copy for visual inspection
const preview = drawIcon(512, {}).toBuffer("image/png");
writeFileSync(join(root, "m6-preview-icon.png"), preview);
console.log("wrote m6-preview-icon.png");
