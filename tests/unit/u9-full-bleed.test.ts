// U9 · Recipient full bleed: the stage keeps the sender's frame, sky and
// water continue beyond it, and the chrome never covers the text band.
import { describe, it, expect, beforeAll } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { fitCanvasSize, MAX_CANVAS_PIXELS, STAGE_DPR_CAP } from "../../src/engine/renderer/renderer";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { enlargedPixelBudget, fullBleedLayout, TEXT_BAND_MARGIN, MAX_BLEED_ZOOM, BLEED_SIDE_PAD, BLEED_SIDE_MIN, type StageRect, type TextBand } from "../../src/app/fullBleed";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

function checkRules(r: StageRect, vw: number, vh: number, ratio: number, hh: number, ch: number, band: TextBand | null): void {
  expect(r.width).toBeGreaterThan(0);
  expect(r.height).toBeGreaterThan(0);
  // aspect kept (within a pixel of rounding)
  expect(Math.abs(r.width - r.height * ratio)).toBeLessThanOrEqual(ratio + 1);
  if (r.scroll) {
    // Flow fallback is intentionally taller than the viewport if needed.
    expect(r.height).toBeGreaterThanOrEqual(Math.floor(Math.min(vw / ratio, Math.max(vh, 160))));
    expect(r.width).toBeLessThanOrEqual(vw);
    return;
  }
  // nothing is cut at the top or bottom
  expect(r.y).toBeGreaterThanOrEqual(0);
  expect(r.y + r.height).toBeLessThanOrEqual(vh + 0.5);
  if (r.width <= vw + 0.5) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(vw + 0.5);
  } else {
    // enlarged (U10 acceptance): only with a known horizontal text span,
    // centred, bounded, and the text (+ camera margin) stays on screen
    expect(band?.left).toBeDefined();
    expect(r.width).toBeLessThanOrEqual(vw * MAX_BLEED_ZOOM + 1);
    // still covers the screen edge to edge
    expect(r.x).toBeLessThanOrEqual(0);
    expect(r.x + r.width).toBeGreaterThanOrEqual(vw - 0.5);
    const pad = Math.max(BLEED_SIDE_MIN, vw * BLEED_SIDE_PAD);
    expect(r.x + (band!.left! - TEXT_BAND_MARGIN) * r.width).toBeGreaterThanOrEqual(pad - 1.5);
    expect(r.x + (band!.right! + TEXT_BAND_MARGIN) * r.width).toBeLessThanOrEqual(vw - pad + 1.5);
  }
  const top = band ? Math.max(0, band.top - TEXT_BAND_MARGIN) : 0;
  const bottom = band ? Math.min(1, band.bottom + TEXT_BAND_MARGIN) : 1;
  // header over sky, controls over water — never over the text band
  expect(r.y + top * r.height).toBeGreaterThanOrEqual(hh - 1);
  expect(r.y + bottom * r.height).toBeLessThanOrEqual(vh - ch + 1);
}

describe("fullBleedLayout", () => {
  it("spans a portrait phone's width with a 16:9 letter and centres it between the chrome", () => {
    const band = { top: 0.3, bottom: 0.75 };
    const r = fullBleedLayout(390, 844, 16 / 9, 96, 84, band);
    expect(r.x).toBe(0);
    expect(r.width).toBe(390);
    expect(r.height).toBe(219);
    checkRules(r, 390, 844, 16 / 9, 96, 84, band);
    // optically centred in the space between header and controls
    expect(Math.abs((r.y + r.height / 2) - (96 + (844 - 84)) / 2)).toBeLessThanOrEqual(1);
  });

  it("lets a tall 9:16 letter run under the header (sky) and the controls (water)", () => {
    const band = { top: 0.36, bottom: 0.72 };
    const r = fullBleedLayout(390, 844, 9 / 16, 110, 84, band);
    expect(r.width).toBe(390);
    expect(r.height).toBe(693);
    // overlaps both bars: more picture than the space between them
    expect(r.y).toBeLessThan(110);
    expect(r.y + r.height).toBeGreaterThan(844 - 84);
    checkRules(r, 390, 844, 9 / 16, 110, 84, band);
  });

  it("shrinks the stage rather than cover text when the band is tall", () => {
    const band = { top: 0.05, bottom: 0.95 };
    const r = fullBleedLayout(390, 844, 9 / 16, 110, 84, band);
    expect(r.height).toBeLessThan(693);
    checkRules(r, 390, 844, 9 / 16, 110, 84, band);
  });

  it("without a known band keeps the stage clear of both bars", () => {
    const r = fullBleedLayout(390, 844, 9 / 16, 110, 84, null);
    expect(r.y).toBeGreaterThanOrEqual(110);
    expect(r.y + r.height).toBeLessThanOrEqual(844 - 84);
  });

  it("landscape: fits the height and centres horizontally", () => {
    const band = { top: 0.2, bottom: 0.74 };
    const r = fullBleedLayout(844, 390, 16 / 9, 40, 62, band);
    expect(r.height).toBeLessThanOrEqual(390);
    expect(Math.abs(r.x - (844 - r.width) / 2)).toBeLessThanOrEqual(1);
    checkRules(r, 844, 390, 16 / 9, 40, 62, band);
  });

  it("enlarges a wide letter on a portrait phone when its text is narrow", () => {
    const band = { top: 0.42, bottom: 0.72, left: 0.36, right: 0.64 };
    const r = fullBleedLayout(390, 844, 16 / 9, 96, 84, band);
    // off-centre text is centred on screen
    const off = { top: 0.42, bottom: 0.72, left: 0.26, right: 0.5 };
    const o = fullBleedLayout(390, 844, 16 / 9, 96, 84, off);
    expect(Math.abs(o.x + ((0.26 + 0.5) / 2) * o.width - 195)).toBeLessThanOrEqual(1);
    checkRules(o, 390, 844, 16 / 9, 96, 84, off);
    expect(r.width).toBeGreaterThanOrEqual(390 * MAX_BLEED_ZOOM - 2);
    expect(r.x).toBeLessThan(0);
    checkRules(r, 390, 844, 16 / 9, 96, 84, band);
    // a word across the whole frame leaves the stage at the screen width
    const wide = { top: 0.2, bottom: 0.72, left: 0.03, right: 0.97 };
    expect(fullBleedLayout(390, 844, 16 / 9, 96, 84, wide).width).toBe(390);
    // without a horizontal span: unchanged U9 layout
    expect(fullBleedLayout(390, 844, 16 / 9, 96, 84, { top: 0.42, bottom: 0.72 }).width).toBe(390);
    // landscape (height-bound) is never enlarged
    const l = fullBleedLayout(844, 390, 16 / 9, 40, 62, band);
    expect(l.width).toBeLessThanOrEqual(844);
  });

  it("bounds an enlarged stage's backing store by its baseline and the global ceiling", () => {
    const pixels = (w: number, h: number, dpr: number, max?: number) => {
      const f = fitCanvasSize(w, h, dpr, STAGE_DPR_CAP, max);
      return f.width * f.height;
    };
    // phone: 1.5× the unenlarged stage
    const phoneBase = pixels(390, 390 / (16 / 9), 3);
    expect(enlargedPixelBudget(390, 16 / 9, 3)).toBe(Math.round(phoneBase * 1.5));
    // (fitCanvasSize rounds each side, so allow half a percent)
    expect(pixels(780, 780 / (16 / 9), 3, enlargedPixelBudget(390, 16 / 9, 3))).toBeLessThanOrEqual(phoneBase * 1.5 * 1.005);
    // 1024×1366 DPR-2 portrait tablet: below the ceiling, the enlarged
    // stage gets 1.5× its baseline like the phone.
    const band = { top: 0.42, bottom: 0.72, left: 0.38, right: 0.62 };
    const r = fullBleedLayout(1024, 1366, 16 / 9, 120, 90, band);
    expect(r.width).toBeGreaterThan(1024);
    const tabletBase = pixels(1024, 1024 / (16 / 9), 2);
    const tabletBudget = enlargedPixelBudget(1024, 16 / 9, 2);
    expect(tabletBudget).toBe(Math.min(MAX_CANVAS_PIXELS, Math.round(tabletBase * 1.5)));
    expect(pixels(r.width, r.height, 2, tabletBudget)).toBeLessThanOrEqual(tabletBudget * 1.005);
    // A wide DPR-3 portrait screen whose unenlarged stage already hits the
    // ceiling: a 2× stage keeps the same pixel count, never more.
    const wideBase = pixels(1800, 1800 / (16 / 9), 3);
    expect(wideBase).toBeGreaterThan(MAX_CANVAS_PIXELS * 0.99);
    const budget = enlargedPixelBudget(1800, 16 / 9, 3);
    expect(budget).toBe(MAX_CANVAS_PIXELS);
    const w = fullBleedLayout(1800, 2880, 16 / 9, 120, 90, band);
    expect(pixels(w.width, w.height, 3, budget)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS * 1.005);
    // never above the ceiling, at any width or DPR
    for (const vw of [320, 390, 430, 600, 820, 1024, 1366]) for (const dpr of [1, 1.5, 2, 3]) {
      expect(enlargedPixelBudget(vw, 16 / 9, dpr)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    }
  });

  it("keeps every rule across many screens, aspects and bands", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < 2000; i++) {
      const vw = 280 + Math.floor(rnd() * 1400);
      const vh = 300 + Math.floor(rnd() * 1000);
      const ratio = [16 / 9, 9 / 16, 1, 4 / 5, 2.39, 0.3][Math.floor(rnd() * 6)]!;
      const hh = Math.floor(rnd() * 140);
      const ch = Math.floor(rnd() * 120);
      const t = rnd() * 0.6;
      const l = rnd() * 0.5;
      const band = rnd() < 0.15 ? null : rnd() < 0.5
        ? { top: t, bottom: Math.min(1, t + 0.05 + rnd() * 0.5) }
        : { top: t, bottom: Math.min(1, t + 0.05 + rnd() * 0.5), left: l, right: Math.min(1, l + 0.02 + rnd() * 0.6) };
      checkRules(fullBleedLayout(vw, vh, ratio, hh, ch, band), vw, vh, ratio, hh, ch, band);
    }
  });

  it("uses scrollable flow when wrapping chrome consumes the viewport", () => {
    const r = fullBleedLayout(320, 150, 16 / 9, 110, 65, { top: 0.25, bottom: 0.75 });
    expect(r.scroll).toBe(true);
    expect(r.height).toBeGreaterThanOrEqual(120);
    expect(r.width).toBeLessThanOrEqual(320);
    expect(fullBleedLayout(320, 210, 16 / 9, 110, 65, null).scroll).toBe(true);
    expect(fullBleedLayout(390, 844, 16 / 9, 110, 65, null).scroll).toBeUndefined();
  });

  it("is deterministic", () => {
    const a = fullBleedLayout(412, 915, 4 / 5, 100, 80, { top: 0.31, bottom: 0.7 });
    const b = fullBleedLayout(412, 915, 4 / 5, 100, 80, { top: 0.31, bottom: 0.7 });
    expect(a).toEqual(b);
  });
});

describe("engine.textExtent", () => {
  const base = createDefaultShowConfig();
  async function check(over: Partial<ShowConfig>, w: number, h: number) {
    const canvas = createCanvas(w, h);
    const e = new CityLightEngineImpl(canvas as never);
    await e.load({ ...base, ...over, camera: { mode: "fixed" } });
    const band = e.textExtent()!;
    expect(band).not.toBeNull();
    expect(band.top).toBeGreaterThanOrEqual(0);
    expect(band.bottom).toBeLessThanOrEqual(1);
    expect(band.bottom).toBeGreaterThan(band.top);
    // Every text window (and firework word) actually drawn during the show
    // lies inside the band, at this canvas size.
    const renderer = (e as unknown as { renderer: { textBounds(f: unknown): { minX: number; maxX: number; minY: number; maxY: number } | null } }).renderer;
    let seen = 0;
    for (let t = 0; t < e.durationMs; t += 150) {
      e.renderAt(t);
      const b = renderer.textBounds(e.lastFrame);
      if (!b) continue;
      seen++;
      expect(b.minY / h).toBeGreaterThanOrEqual(band.top - 0.002);
      expect(b.maxY / h).toBeLessThanOrEqual(band.bottom + 0.002);
      expect(b.minX / w).toBeGreaterThanOrEqual(band.left - 0.002);
      expect(b.maxX / w).toBeLessThanOrEqual(band.right + 0.002);
    }
    expect(seen).toBeGreaterThan(0);
    e.destroy();
    return band;
  }

  it("bounds the default Chinese letter at 16:9", async () => {
    const band = await check({}, 640, 360);
    // text sits on the facades, above the water
    expect(band.bottom).toBeLessThan(1 - 0.22 + 0.001);
  });

  it("bounds a 9:16 English letter with a firework word", async () => {
    await check({ aspectRatio: "9:16", scenes: [{ text: "Miss you forever" }], playback: { ...base.playback, mode: "per-word", latinUnits: "word" } }, 270, 480);
  });

  it("is independent of the canvas size", async () => {
    const a = await check({ aspectRatio: "1:1" }, 300, 300);
    const b = await check({ aspectRatio: "1:1" }, 720, 720);
    expect(a.top).toBeCloseTo(b.top, 6);
    expect(a.bottom).toBeCloseTo(b.bottom, 6);
  });

  it("is null before a show is loaded", () => {
    expect(new CityLightEngineImpl().textExtent()).toBeNull();
  });
});
