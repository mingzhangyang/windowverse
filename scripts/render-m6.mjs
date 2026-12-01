// Headless asset generation (M6): PWA icon PNGs drawn with the same
// design as public/icon.svg (midnight-gold sky, tower whose lit windows
// form a heart). The PNGs are binary assets — they are committed locally
// and uploaded to the repo by hand (the snapshot push channel is
// text-only), exactly like public/og-image.png.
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

function drawIcon(S, { maskable = false } = {}) {
  const canvas = napi.createCanvas(S, S);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, "#04081a");
  grad.addColorStop(0.55, "#0a1834");
  grad.addColorStop(0.78, "#12244a");
  grad.addColorStop(1, "#050d1e");
  ctx.fillStyle = grad;
  if (maskable) {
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
]) {
  const buf = drawIcon(size, opts).toBuffer("image/png");
  writeFileSync(join(root, "public", file), buf);
  console.log(`wrote public/${file} (${buf.length} bytes, ${size}x${size})`);
}
// preview copy for visual inspection
const preview = drawIcon(512, {}).toBuffer("image/png");
writeFileSync(join(root, "m6-preview-icon.png"), preview);
console.log("wrote m6-preview-icon.png");
