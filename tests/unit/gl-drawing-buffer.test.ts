import { describe, expect, it } from "vitest";
import { fitGlDrawingBuffer } from "../../src/engine/renderer/gl/glDrawingBuffer";

describe("shared GL drawing buffer", () => {
  it("releases the enlarged portrait landing after entering the editor", () => {
    const l = fitGlDrawingBuffer(2813, 1580, 1, 1, 0);
    expect(l).toEqual({ w: 2813, h: 1580, scenePeak: 2813 * 1580 });
    const e = fitGlDrawingBuffer(1170, 657, l.w, l.h, l.scenePeak);
    expect(e).toEqual({ w: 1170, h: 657, scenePeak: 1170 * 657 });
  });

  it("keeps the large stage allocation while a separate small preview draws", () => {
    const l = fitGlDrawingBuffer(2813, 1580, 1, 1, 0);
    const p = fitGlDrawingBuffer(320, 180, l.w, l.h, 0);
    expect(p).toEqual({ w: l.w, h: l.h, scenePeak: 320 * 180 });
    expect(fitGlDrawingBuffer(320, 180, p.w, p.h, p.scenePeak)).toEqual(p);
    expect(fitGlDrawingBuffer(2813, 1580, p.w, p.h, l.scenePeak)).toEqual(l);
  });

  it("avoids small resizes but trims after gradual reductions halve the peak", () => {
    const a = fitGlDrawingBuffer(2000, 1000, 1, 1, 0);
    const b = fitGlDrawingBuffer(1600, 900, a.w, a.h, a.scenePeak);
    expect(b).toEqual(a);
    expect(fitGlDrawingBuffer(1200, 800, b.w, b.h, b.scenePeak))
      .toEqual({ w: 1200, h: 800, scenePeak: 960000 });
  });

  it("fits a changed aspect ratio and does not trim an already small buffer", () => {
    expect(fitGlDrawingBuffer(720, 1280, 1920, 1080, 1920 * 1080))
      .toEqual({ w: 720, h: 1280, scenePeak: 720 * 1280 });
    expect(fitGlDrawingBuffer(1170, 657, 1280, 720, 2813 * 1580))
      .toEqual({ w: 1280, h: 720, scenePeak: 1170 * 657 });
  });
});
