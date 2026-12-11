// Geometry-pinned samples: only adjacent authored message panes, never
// ordinary rooms or pixels selected from the image being scored.
interface Placement { buildingId: string; row: number; col: number; brightness: number }
interface Rect { x: number; y: number; w: number; h: number }
interface Pixel { x: number; y: number }
export interface PanePair { left: Pixel; gap: Pixel; right: Pixel }
export interface RgbaFrame { w: number; h: number; d: Uint8ClampedArray }

export function messagePanePairs(placements: readonly Placement[], rects: ReadonlyMap<string, Rect>): (PanePair | null)[] {
  const key = (p: Placement) => `${p.buildingId}:${p.row}:${p.col}`;
  // Authored brightness, not rendered luminance: weak glyph antialiasing
  // pixels are not supposed to be fully lit in the first place.
  const strong = new Map(placements.filter(p => p.brightness >= 0.75).map(p => [key(p), p]));
  const pairs: (PanePair | null)[] = [];
  for (const [k, p] of strong) {
    const next = `${p.buildingId}:${p.row}:${p.col + 1}`;
    if (!strong.has(next)) continue;
    const a = rects.get(k), b = rects.get(next);
    if (!a || !b) { pairs.push(null); continue; }
    const y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.h, b.y + b.h);
    const y = Math.floor((y0 + y1) / 2);
    const x = Math.floor((a.x + a.w + b.x) / 2);
    // If rounding eliminates a resolvable gap, keep the failed pair in
    // the denominator rather than silently removing it from the sample.
    if (y + 0.5 < y0 || y + 0.5 >= y1 || x + 0.5 < a.x + a.w || x + 0.5 >= b.x) {
      pairs.push(null); continue;
    }
    pairs.push({ left: { x: Math.floor(a.x + a.w / 2), y }, gap: { x, y }, right: { x: Math.floor(b.x + b.w / 2), y } });
  }
  return pairs;
}

export function paneContrast(im: RgbaFrame, pairs: readonly (PanePair | null)[]): { mean: number; coverage: number; count: number } {
  const lum = ({ x, y }: Pixel): number | null => {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= im.w || y < 0 || y >= im.h) return null;
    const o = (y * im.w + x) * 4;
    if (o + 2 >= im.d.length) return null;
    return (0.2126 * im.d[o]! + 0.7152 * im.d[o + 1]! + 0.0722 * im.d[o + 2]!) / 255;
  };
  let sum = 0, readable = 0;
  for (const pair of pairs) {
    if (!pair) continue;
    const left = lum(pair.left), right = lum(pair.right), gap = lum(pair.gap);
    if (left === null || right === null || gap === null) continue;
    const bright = Math.min(left, right);
    const contrast = Math.max(0, bright - gap);
    // Both panes must be lit. A dim or lost pane cannot earn credit from
    // its brighter neighbour, even if the gap itself remains dark.
    if (bright < 0.65) continue;
    sum += contrast;
    if (contrast >= 0.20) readable++;
  }
  const count = pairs.length;
  return { mean: count ? sum / count : 0, coverage: count ? readable / count : 0, count };
}
