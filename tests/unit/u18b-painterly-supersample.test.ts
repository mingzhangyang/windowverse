// PR #53 review: the painterly pass of Painted Night and Starry Night samples
// the structure layer with getImageData, which ignores the canvas transform.
// On a supersampled (k×) layer it must sample at k× coordinates, so the k×
// layer, scaled back to stage size, matches the 1× layer.
import { describe, expect, it } from "vitest";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { ArchitecturePainter } from "../../src/engine/renderer/architecturePainter";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { CityGenerator } from "../../src/engine/city/city";
import { getTheme } from "../../src/engine/themes/themes";

const W = 640, H = 360;

/** Mean absolute RGB difference of 8×8-cell averages over the opaque
 *  facade band, 0..255: stroke placement noise averages out, a colour
 *  sampled from the wrong place does not. */
function facadeDiff(a: Canvas, b: Canvas, top: number, bottom: number): number {
  const da = a.getContext("2d").getImageData(0, 0, W, H).data;
  const db = b.getContext("2d").getImageData(0, 0, W, H).data;
  const C = 8;
  let s = 0, n = 0;
  for (let y0 = top; y0 + C <= bottom; y0 += C) for (let x0 = 0; x0 + C <= W; x0 += C) {
    const sa = [0, 0, 0], sb = [0, 0, 0];
    let solid = true;
    for (let y = y0; y < y0 + C && solid; y++) for (let x = x0; x < x0 + C; x++) {
      const i = (y * W + x) * 4;
      if (da[i + 3]! < 250 || db[i + 3]! < 250) { solid = false; break; }
      for (let c = 0; c < 3; c++) { sa[c]! += da[i + c]!; sb[c]! += db[i + c]!; }
    }
    if (!solid) continue;
    for (let c = 0; c < 3; c++) s += Math.abs(sa[c]! - sb[c]!) / (C * C);
    n += 3;
  }
  return n ? s / n : 0;
}

describe("painterly brushwork on a supersampled structure layer", () => {
  for (const id of ["painted-night", "starry-night", "midnight-gold"] as const) {
    it(`${id}: the 2× layer matches the 1× layer once scaled back`, () => {
      setCanvasFactory((w, h) => createCanvas(w, h));
      const theme = getTheme(id);
      const city = new CityGenerator().generate(42, 18, "skyline", 16, W / H, { theme: id });
      const geom = computeSceneGeometry(city, W, H, theme);
      const painter = new ArchitecturePainter();
      const one = painter.buildStructureLayer(city, geom, W, H, theme, 1) as unknown as Canvas;
      const two = painter.buildStructureLayer(city, geom, W, H, theme, 2) as unknown as Canvas;
      expect([two.width, two.height]).toEqual([W * 2, H * 2]);
      const down = createCanvas(W, H);
      const dc = down.getContext("2d");
      dc.imageSmoothingEnabled = true;
      dc.drawImage(two, 0, 0, W, H);
      const top = Math.floor(geom.horizon - 0.55 * H), bottom = Math.floor(geom.horizon) - 2;
      const diff = facadeDiff(one, down, Math.max(0, top), bottom);
      // Strokes land on random but equivalent spots; colours must agree.
      // Fixed: 0.7 / 1.2 (Midnight Gold, no brushwork: 0.2). Sampling the
      // 2× bitmap at 1× coordinates measured 2.6 / 3.4.
      expect(diff).toBeLessThan(1.8);
    });
  }
});
