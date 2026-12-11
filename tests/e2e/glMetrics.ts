// U19e · Numbers that pin how a WebGL2 frame looks.
//
// The unit tests cannot run WebGL, so until now the GPU renderer's look was
// checked only by eye. Each metric below measures one thing a past change
// fixed, and was chosen because it separates the frames before and after
// that fix with a wide margin (values in docs/RENDERING.md, U19e).
import { createCanvas, loadImage } from "@napi-rs/canvas";

export interface Rgba { w: number; h: number; d: Uint8ClampedArray }

export async function decodeDataUrl(url: string): Promise<Rgba> {
  const img = await loadImage(url);   // @napi-rs/canvas decodes data: URLs
  const c = createCanvas(img.width, img.height);
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
}

const lum = (im: Rgba, x: number, y: number): number => {
  const o = (y * im.w + x) * 4;
  return (0.2126 * im.d[o]! + 0.7152 * im.d[o + 1]! + 0.0722 * im.d[o + 2]!) / 255;
};

/** Mean saturation, (max − min) / max, of the bright pixels (max ≥ 200)
 *  above the horizon: the lit letter. A tone map that clips warm
 *  highlights drives it toward 0 (U19d: 0.198 → 0.244 in Midnight Gold). */
export function letterSaturation(im: Rgba, horizon: number): number {
  let n = 0, s = 0;
  for (let y = 0; y < horizon; y++) for (let x = 0; x < im.w; x++) {
    const o = (y * im.w + x) * 4;
    const r = im.d[o]!, g = im.d[o + 1]!, b = im.d[o + 2]!;
    const m = Math.max(r, g, b);
    if (m < 200) continue;
    s += (m - Math.min(r, g, b)) / m;
    n++;
  }
  return n ? s / n : 0;
}

/** Saturation of a CSS hex colour, on the same scale. */
export function hexSaturation(hex: string): number {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const m = Math.max(...c);
  return m ? (m - Math.min(...c)) / m : 0;
}

/** How straight the vertical edges in the reflection under the letters
 *  are: over runs of 8 rows, |Σ dx| / Σ |dx| of horizontal luminance steps.
 *  A reflection cut into blocks keeps the same edge for many rows (≈ 0.72–
 *  0.75 before U19d); a swaying reflection does not (≈ 0.50–0.57 after). */
export function waterEdgeCoherence(im: Rgba, horizon: number): number {
  const x0 = Math.round(im.w * 0.25), x1 = Math.round(im.w * 0.7);
  const y0 = Math.round(horizon) + 6, y1 = Math.round(im.h - (im.h - horizon) * 0.25);
  let coh = 0, n = 0;
  for (let y = y0; y + 8 < y1; y += 8) for (let x = x0; x < x1 - 1; x++) {
    let a = 0, b = 0;
    for (let k = 0; k < 8; k++) { const dd = lum(im, x + 1, y + k) - lum(im, x, y + k); a += dd; b += Math.abs(dd); }
    if (b > 0.02) { coh += Math.abs(a) / b; n++; }
  }
  return n ? coh / n : 0;
}

/** Cloud structure in the open sky (left quarter, 12–40% of the height,
 *  clear of the towers): the spread across x of 16 px block means, ×1000.
 *  The sky gradient is vertical, so only clouds (and stars, barely) add to
 *  it (Moonlit City: 5.9 before U19d, 12.5 after). */
export function skyCloudContrast(im: Rgba): number {
  const B = 16;
  let sum = 0, rows = 0;
  for (let by = Math.round(im.h * 0.12); by + B < im.h * 0.4; by += B) {
    const ms: number[] = [];
    for (let bx = 0; bx + B < im.w * 0.25; bx += B) {
      let s = 0;
      for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) s += lum(im, x, y);
      ms.push(s / (B * B));
    }
    const mu = ms.reduce((a, b) => a + b, 0) / ms.length;
    sum += Math.sqrt(ms.reduce((a, b) => a + (b - mu) ** 2, 0) / ms.length);
    rows++;
  }
  return rows ? (sum / rows) * 1000 : 0;
}

/** Laplacian RMS ×100 of luminance above the horizon: a sharpness proxy.
 *  Used only as a floor against blur (contrast changes move it too). */
export function laplacianRms(im: Rgba, horizon: number): number {
  let s = 0, n = 0;
  for (let y = 1; y < horizon - 1; y++) for (let x = 1; x < im.w - 1; x++) {
    const v = 4 * lum(im, x, y) - lum(im, x - 1, y) - lum(im, x + 1, y) - lum(im, x, y - 1) - lum(im, x, y + 1);
    s += v * v;
    n++;
  }
  return n ? Math.sqrt(s / n) * 100 : 0;
}

/** Contrast across vertical mullions in the fixed 1280×720 whole-letter
 * fixture. Sample gaps with a bright pane two pixels to either side so
 * extra texture on the other buildings cannot mask washed-out lettering. */
export function paneContrast(im: Rgba): number {
  let sum = 0, n = 0;
  for (let y = 200; y < 500; y++) for (let x = 320; x < 850; x++) {
    const left = lum(im, x - 2, y), right = lum(im, x + 2, y), gap = lum(im, x, y);
    if (Math.min(left, right) > 0.78 && gap < 0.75) {
      sum += (left + right) / 2 - gap;
      n++;
    }
  }
  return n ? sum / n : 0;
}
