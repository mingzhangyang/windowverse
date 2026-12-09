import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { repaintAsBrushwork } from "../../src/engine/renderer/painterly";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

/** A small "city": two flat blocks with a dark window grid, on transparency. */
function city() {
  const W = 320, H = 240, c = createCanvas(W, H), ctx = c.getContext("2d");
  ctx.fillStyle = "#2a5060"; ctx.fillRect(60, 80, 80, 140);
  ctx.fillStyle = "#24305e"; ctx.fillRect(180, 120, 70, 100);
  ctx.fillStyle = "#0c1418";
  for (let y = 90; y < 210; y += 10) for (let x = 66; x < 134; x += 8) ctx.fillRect(x, y, 4, 6);
  return { c, ctx, W, H };
}
const luma = (d: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, W: number) => {
  let s = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; s += .2126 * d[i]! + .7152 * d[i + 1]! + .0722 * d[i + 2]!; n++; }
  return s / n;
};

describe("painterly repaint", () => {
  for (const style of ["painted", "starry"] as const) {
    it(`repaints the city as brushwork, reproducibly and in place (${style})`, () => {
      const a = city(), b = city();
      const before = a.ctx.getImageData(0, 0, a.W, a.H).data.slice();
      repaintAsBrushwork(a.ctx, a.W, a.H, 42, style, { bottom: 220 });
      repaintAsBrushwork(b.ctx, b.W, b.H, 42, style, { bottom: 220 });
      const da = a.ctx.getImageData(0, 0, a.W, a.H).data, db = b.ctx.getImageData(0, 0, b.W, b.H).data;
      expect([...da]).toEqual([...db]);
      // the bodies changed (they are now strokes) ...
      let changed = 0;
      for (let i = 0; i < da.length; i += 4) if (da[i] !== before[i]) changed++;
      expect(changed).toBeGreaterThan(2000);
      // ... but keep their value: colours are sampled from the layer itself
      expect(Math.abs(luma(da, 60, 80, 140, 220, a.W) - luma(before, 60, 80, 140, 220, a.W))).toBeLessThan(8);
      // the open sky far from any silhouette stays untouched
      for (let y = 0; y < 50; y++) for (let x = 0; x < a.W; x++) expect(da[(y * a.W + x) * 4 + 3]).toBe(0);
      for (let y = 0; y < a.H; y++) for (let x = 280; x < a.W; x++) expect(da[(y * a.W + x) * 4 + 3]).toBe(0);
    });
  }
});
