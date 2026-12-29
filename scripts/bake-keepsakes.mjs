// Draws the words that hang in a few rooms (docs/KEEPSAKES.md) into one small
// sheet of distances to their outline, so that no font travels with a letter.
// Fonts (SIL OFL 1.1) are read from a folder of their own:
//   npm i --prefix /tmp/keepsakes @fontsource/{ma-shan-zheng,zcool-kuaile,pacifico,anton}
//   node scripts/bake-keepsakes.mjs /tmp/keepsakes
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

/** [name, width, height, lines of [text, family, size, baseline]], in texels. */
const CUTS = [
  ["birthday", 168, 100, [["7.11", "ZCOOL KuaiLe", 58, 49], ["生日快乐", "ZCOOL KuaiLe", 40, 91]]],
  ["katie", 136, 72, [["Katie", "Pacifico", 48, 50]]],
  ["shan", 132, 68, [["姗姗", "Ma Shan Zheng", 62, 54]]],
  ["yi", 72, 72, [["亦", "Ma Shan Zheng", 66, 59]]],
  ["fan", 68, 68, [["凡", "Ma Shan Zheng", 66, 56]]],
  ["year", 112, 60, [["1984", "Anton", 50, 50]]],
];
const WIDTH = 204, SPREAD = 6, FINE = 8;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const fonts = resolve(process.argv[2] ?? "", "node_modules/@fontsource");
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
let masks;
try {
  const page = await browser.newPage(), origin = "http://keepsakes.local/";
  await page.route(origin + "**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: ["ma-shan-zheng", "zcool-kuaile", "pacifico", "anton"].map((f) => `<link rel="stylesheet" href="/${f}/index.css">`).join("") });
    return route.fulfill({ body: await readFile(join(fonts, path)), contentType: path.endsWith(".css") ? "text/css" : "font/woff2" });
  });
  await page.goto(origin);
  masks = await page.evaluate(async ({ CUTS, FINE }) => {
    const out = [];
    for (const [name, w, h, lines] of CUTS) {
      const c = Object.assign(document.createElement("canvas"), { width: w * FINE, height: h * FINE });
      const g = c.getContext("2d");
      g.scale(FINE, FINE);
      g.textAlign = "center";
      for (const [text, family, size, y] of lines) {
        const font = `${size}px "${family}"`;
        await document.fonts.load(font, text);
        if (!document.fonts.check(font, text)) throw Error(`${name}: no ${family}`);
        g.font = font;
        g.fillText(text, w / 2, y);
      }
      const { data } = g.getImageData(0, 0, c.width, c.height);
      out.push(Array.from({ length: data.length / 4 }, (_, i) => +(data[4 * i + 3] > 127)));
    }
    return out;
  }, { CUTS, FINE });
} finally { await browser.close(); }

/** Squared distance to the nearest set cell (Felzenszwalb and Huttenlocher). */
function distances(on, w, h) {
  const f = Float64Array.from(on, (v) => v ? 0 : 1e12), line = (n, at, step) => {
    const g = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) g[i] = f[at + i * step];
    let k = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s;
      do { const p = v[k]; s = (g[q] + q * q - g[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; f[at + q * step] = (q - v[j]) ** 2 + g[v[j]]; }
  };
  for (let x = 0; x < w; x++) line(h, x, w);
  for (let y = 0; y < h; y++) line(w, y * w, 1);
  return f;
}

// Shelves: the cuts in order, a new row when one is full.
const rects = {}; let x = 0, y = 0, tall = 0;
for (const [name, w, h] of CUTS) {
  if (x + w > WIDTH) { x = 0; y += tall; tall = 0; }
  rects[name] = [x, y, w, h]; x += w; tall = Math.max(tall, h);
}
const height = y + tall, sheet = new Uint8Array(WIDTH * height);
CUTS.forEach(([name, w, h], i) => {
  const W = w * FINE, H = h * FINE, [x0, y0] = rects[name];
  const out = distances(masks[i], W, H), into = distances(masks[i].map((v) => 1 - v), W, H);
  let edge = Infinity;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    // The middle of a texel falls between four fine cells.
    let d = 0;
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const at = (r * FINE + FINE / 2 + dy) * W + c * FINE + FINE / 2 + dx;
      d += (Math.sqrt(into[at]) - Math.sqrt(out[at])) / 4 / FINE;
    }
    sheet[(y0 + r) * WIDTH + x0 + c] = Math.round(63 * Math.max(0, Math.min(1, .5 + d / (2 * SPREAD))));
    if (d > 0) edge = Math.min(edge, r, c, h - 1 - r, w - 1 - c);
  }
  console.log(name, rects[name].join(" "), "margin", edge);
  if (edge < 5) throw Error(name + " touches the edge of its cut");
});
const rows = Array.from({ length: height }, (_, r) => Array.from(sheet.subarray(r * WIDTH, (r + 1) * WIDTH), (v) => ALPHABET[v]).join(""));
await writeFile("src/engine/renderer/world/keepsakes/sheet.ts", `// Drawn by scripts/bake-keepsakes.mjs; do not edit. Distances to the outline
// of each inscription, one character a texel: A far outside, / deep inside.
// Lettering: ZCOOL KuaiLe, Pacifico, Ma Shan Zheng and Anton (SIL OFL 1.1).
export const SHEET = { width: ${WIDTH}, height: ${height}, spread: ${SPREAD} } as const;
/** Where each lies: x, y, width, height. */
export const CUTS = ${JSON.stringify(rects).replace(/"(\w+)":/g, "$1: ").replace(/,(?=\w+: )/g, ", ")} as const;
const texels = "${rows.join("")}";
const ALPHABET = "${ALPHABET}";

export function sheetBytes(): Uint8Array {
  return Uint8Array.from(texels, (c) => Math.round(ALPHABET.indexOf(c) * 255 / 63));
}
`);
console.log(`${WIDTH} × ${height}`);
