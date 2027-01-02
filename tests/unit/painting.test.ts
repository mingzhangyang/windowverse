import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { readFileSync } from "node:fs";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { CanvasGlyphSource } from "../../src/engine/glyph/glyph";
import * as support from "../../src/engine/renderer/painting/support";
import { letterGrids } from "../../src/engine/renderer/painting/letters";
import { paintPicture } from "../../src/engine/renderer/painting/picture";
import { practise, touchesOf, writingOf } from "../../src/engine/renderer/painting/script";
import { planSky } from "../../src/engine/renderer/painting/starry";
import { lensFor, planTown } from "../../src/engine/renderer/painting/town";
import { Light } from "../../src/engine/renderer/painting/light";
import { CAMERA_MODES, layerTransform, transformBounds } from "../../src/engine/renderer/camera";
import { PARALLAX, type CanvasRenderer, type RenderFrameOpts, type FrameResult } from "../../src/engine/renderer/renderer";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import type { City } from "../../src/engine/city/city";
import { mulberry32 } from "../../src/engine/city/city";
import { createLetter } from "../../src/letter/document";
import { directLetter } from "../../src/letter/director";
import { createDefaultShowConfig, validateShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { THEMES as ALL_THEMES } from "../../src/engine/themes/themes";
import { decodeShowConfig, encodeShowConfig } from "../../src/sharing/codec/codec";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));
afterEach(() => { vi.restoreAllMocks(); });

const THEMES = ["painted-night", "starry-night"] as const;
const SIZES = [[320, 180], [180, 320], [240, 240], [256, 320]] as const;

function show(theme: typeof THEMES[number], text: string, [w, h]: readonly [number, number], playback: Partial<ShowConfig["playback"]> = {}, seed = 20261129): ShowConfig {
  const letter = createLetter([text], seed);
  letter.theme = theme;
  letter.cityId = "skyline";
  letter.aspectRatio = w > h ? "16:9" : w === h ? "1:1" : h / w > 1.5 ? "9:16" : "4:5";
  const cfg = directLetter(letter).config;
  return { ...cfg, playback: { ...cfg.playback, ...playback } };
}
async function stage(cfg: ShowConfig, [w, h]: readonly [number, number]) {
  const canvas = createCanvas(w, h), engine = new CityLightEngineImpl(canvas as never, true);
  await engine.load(cfg);
  await engine.prepareWorld();
  const at = (ms: number) => { engine.renderAt(ms); return canvas.getContext("2d").getImageData(0, 0, w, h).data.slice(); };
  return { engine, at };
}
const rendererOf = (e: CityLightEngineImpl) => (e as unknown as { renderer: CanvasRenderer }).renderer;
/** The most any colour of any pixel differs. */
const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i]!)), 0);
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);
/** The parts the painter plans with, for one show. */
async function plan(cfg: ShowConfig, size: readonly [number, number]) {
  const { engine } = await stage(cfg, size), aspect = size[0] / size[1];
  const city = engine.city!, units = engine.units, lens = lensFor(city, aspect, engine.theme.water.band), town = planTown(city, lens, aspect, units);
  return { engine, city, units, lens, town, ...letterGrids(city, lens, town, units) };
}

describe("the painted themes as paintings", () => {
  it("are complete themes that survive a share link, and the only ones to load the painter", async () => {
    for (const { id } of ALL_THEMES) expect(!!await support.loadPaintingKit(id), id).toBe((THEMES as readonly string[]).includes(id));
    for (const theme of THEMES) {
      const cfg = { ...createDefaultShowConfig(), theme };
      expect(validateShowConfig(cfg).ok).toBe(true);
      expect((await decodeShowConfig(await encodeShowConfig(cfg))).theme).toBe(theme);
    }
  });

  it("keep the painter out of the main bundle", () => {
    const main = readFileSync("src/engine/engine.ts", "utf8") + readFileSync("src/engine/renderer/renderer.ts", "utf8");
    expect(main.match(/^import (?!type).*painting\/.*$/gm)).toEqual([expect.stringContaining("./renderer/painting/support")]);
    expect(readFileSync("src/engine/renderer/painting/support.ts", "utf8").match(/^import (?!type).*"\.\/.*$/gm)).toBeNull();
  });

  for (const theme of THEMES) it(`paints ${theme} the same way twice, and leaves the show's clock alone`, async () => {
    const size = [320, 180] as const, cfg = show(theme, "想你", size);
    // Without the painter the letter is lit on a plain city.
    vi.spyOn(support, "loadPaintingKit").mockResolvedValueOnce(null);
    const plain = await stage(cfg, size);
    expect(rendererOf(plain.engine).painting).toBeNull();
    const a = await stage(cfg, size), b = await stage(cfg, size);
    expect(a.engine.durationMs).toBe(plain.engine.durationMs);
    expect(a.engine.schedule).toEqual(plain.engine.schedule);
    const first = a.at(5000);
    a.at(1200);
    a.at(8200);
    expect(same(a.at(5000), first)).toBe(true);
    expect(same(b.at(5000), first)).toBe(true);
    expect(same(plain.at(5000), first)).toBe(false);
    // The scenery is alive.
    expect(same(a.at(300), a.at(900))).toBe(false);
    for (const { engine } of [plain, a, b]) engine.destroy();
  });

  it("are the same at the same moment, from the first frame on", async () => {
    for (const theme of THEMES) {
      const size = [384, 216] as const, { engine, at } = await stage(show(theme, "想你", size), size), first = at(5000);
      expect(apart(at(5000), first), theme).toBe(0);
      at(5130);
      expect(apart(at(5000), first), theme).toBe(0);
      engine.destroy();
    }
  });

  for (const theme of THEMES) it(`keep ${theme} still with reduced motion, in any weather`, async () => {
    const size = [270, 480] as const;
    for (const kind of ["heavy-rain", "snow", "fog"] as const) {
      const { engine, at } = await stage({ ...show(theme, "想你", size, { lowMotion: true }), weather: { kind, intensity: 0.65 } }, size), r = rendererOf(engine);
      const draw = r.renderFrame.bind(r);
      let last!: [City, FrameResult, RenderFrameOpts];
      r.renderFrame = (city, frame, opts = {}) => { last = [city, frame, opts]; draw(city, frame, opts); };
      const seg = engine.schedule!.segments[0]!, t = engine.openingMs + seg.startMs + seg.enterMs + 100, still = at(t);
      expect(engine.lastFrame!.textCount).toBeGreaterThan(0);
      // The same lights two seconds later: sky, water, weather and leaves stand still.
      const [city, frame, opts] = last;
      draw(city, frame, { ...opts, timeMs: opts.timeMs! + 2000 });
      expect(same((r as unknown as { canvas: ReturnType<typeof createCanvas> }).canvas.getContext("2d").getImageData(0, 0, ...size).data.slice(), still), kind).toBe(true);
      // Rooms swell and fade; none jumps from one frame to the next.
      let before = still;
      for (let k = 1; k <= 16; k++) { const now = at(t + k * 100); expect(apart(now, before), `${kind} ${k}`).toBeLessThanOrEqual(12); before = now; }
      engine.destroy();
    }
  }, 20_000);

  it("move their sky when motion is not reduced", async () => {
    const size = [320, 180] as const, { engine, at } = await stage(show("starry-night", "想你", size), size), sky = (ms: number) => at(ms).slice(0, 320 * 30 * 4);
    expect(same(sky(5000), sky(5900))).toBe(false);
    engine.destroy();
  });

  it("keep the writing in the frame under every camera", async () => {
    for (const theme of THEMES) for (const size of SIZES) {
      const { engine, at } = await stage(show(theme, "我想你了", size), size), r = rendererOf(engine), [W, H] = size, horizon = H * (1 - engine.theme.water.band);
      const box = r.painting!.writing!, writing = { minX: box.left * W, maxX: box.right * W, minY: box.top * H, maxY: box.bottom * H };
      const seg = engine.schedule!.segments[0]!, start = engine.openingMs + seg.startMs;
      for (const mode of CAMERA_MODES) {
        engine.config!.camera.mode = mode;
        for (const t of [start + seg.enterMs, start + seg.enterMs + seg.holdMs / 2, engine.openingMs + seg.endMs - 1]) {
          at(t);
          const b = transformBounds(writing, layerTransform(r.lastCameraClamp!.effective, PARALLAX.display, W, H), W / 2, horizon), name = `${theme} ${size} ${mode} ${t}`;
          expect(Math.min(b.minX, b.minY), name).toBeGreaterThanOrEqual(-0.6);
          expect(b.maxX, name).toBeLessThanOrEqual(W + 0.6);
          expect(b.maxY, name).toBeLessThanOrEqual(horizon + 0.6);
        }
      }
      engine.destroy();
    }
  }, 30_000);

  it("write in the colour the sender chose, and export what the stage shows", async () => {
    const size = [270, 480] as const, [W, H] = size;
    for (const theme of THEMES) {
      const { engine, at } = await stage(show(theme, "我", size), size), box = rendererOf(engine).painting!.writing!;
      engine.quality.level = 0;
      const seg = engine.schedule!.segments[0]!, t = engine.openingMs + seg.startMs + seg.enterMs + seg.holdMs / 2;
      const inks = [];
      for (const color of ["#ff4567", "#34e08a"]) {
        engine.config!.textColor = color;
        const pixels = at(t);
        let red = 0, green = 0;
        for (let y = Math.floor(box.top * H); y < box.bottom * H; y++) for (let x = Math.floor(box.left * W); x < box.right * W; x++) { red += pixels[(y * W + x) * 4]!; green += pixels[(y * W + x) * 4 + 1]!; }
        inks.push(red - green);
        const off = await renderFrameExportCanvas(engine.config!, t, W, H, 1, { quality: 0, reducedMotion: false, presentation: true });
        expect(apart((off.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, W, H).data, pixels), `${theme} ${color}`).toBe(0);
      }
      expect(inks[0], theme).toBeGreaterThan(0);
      expect(inks[1], theme).toBeLessThan(0);
      engine.destroy();
    }
  }, 20_000);

  it("are the same picture at every size", async () => {
    const size = [320, 180] as const;
    for (const theme of THEMES) {
      const { engine, town } = await plan(show(theme, "想你", size), size);
      // Mean colour of a coarse grid: strokes keep their places when the stage grows.
      const coarse = (scale: number) => {
        const p = paintPicture(theme, town, scale), nx = 24, ny = 14, sum = new Float64Array(nx * ny * 3), n = new Float64Array(nx * ny);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const c = Math.floor(y / p.h * ny) * nx + Math.floor(x / p.w * nx); n[c]!++; for (let k = 0; k < 3; k++) sum[c * 3 + k]! += p.data[(y * p.w + x) * 4 + k]!; }
        return Array.from(sum, (v, i) => v / n[Math.floor(i / 3)]!);
      };
      const small = coarse(0.35), large = coarse(0.7);
      expect(small.reduce((s, v, i) => s + Math.abs(v - large[i]!), 0) / small.length).toBeLessThan(3.5);
      engine.destroy();
    }
  });
});

describe("the picture beyond the stage", () => {
  /** The picture painted in one go, against what is painted around the stage:
   *  the most they differ `beside` and above the stage and `below` it, up to its
   *  very edges, and how much paint is left on the stage itself (`bare`). */
  const around = async (theme: typeof THEMES[number], text: string, size: readonly [number, number]) => {
    const scale = 0.35, m = 0.03, { engine, town } = await plan(show(theme, text, size), size), { W, H } = town;
    // Both boards start at the same corner, so that their pixels are the same places.
    const view = { left: -W * m, top: -H * m, right: W * 1.6, bottom: H * 1.5 };
    const whole = paintPicture(theme, town, scale), out = paintPicture(theme, town, scale, view);
    const left = Math.round(W * m * scale), top = Math.round(H * m * scale), right = Math.round(W * (1 + m) * scale), bottom = Math.round(H * (1 + m) * scale);
    const found = { bare: 0, beside: 0, below: 0, unpainted: 0 };
    for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
      const i = (y * whole.w + x) * 4, j = (y * out.w + x) * 4;
      if (x >= left && x < right && y >= top && y < bottom) { found.bare = Math.max(found.bare, out.data[j + 3]!); continue; }
      if (out.data[j + 3] !== 255) found.unpainted++;
      if (x >= whole.w || y >= whole.h) continue;
      const where = y < bottom ? "beside" : "below";
      for (let k = 0; k < 4; k++) found[where] = Math.max(found[where], Math.abs(whole.data[i + k]! - out.data[j + k]!));
    }
    const again = same(paintPicture(theme, town, scale, view).data, out.data);
    engine.destroy();
    return { ...found, again };
  };
  // Pixel for pixel, so no line can come from the paint. How the two are laid on
  // the page is for the browser to show (tests/e2e/u38-paintings.spec.ts).
  for (const [text, size] of [["想你", [320, 180]], ["我想你了", [180, 320]]] as const) for (const theme of THEMES) {
    it(`is the same picture, pixel for pixel, and leaves the ${size.join(" × ")} stage of ${theme} bare`, async () => {
      expect(await around(theme, text, size)).toEqual({ bare: 0, beside: 0, below: 0, unpainted: 0, again: true });
    }, 20_000);
  }

  // The stage on an upright and on a wide page, as a phone shows it.
  for (const [size, box] of [[[480, 270], { width: 340, height: 730, x: -70, y: 240 }], [[270, 480], { width: 960, height: 480, x: 345, y: 0 }]] as const) for (const theme of THEMES)
    it(`meets the ${size.join(" × ")} stage of ${theme} without a line, wherever the camera goes`, async () => {
      const [W, H] = size, page = { ...box, w: W, h: H };
      for (const kind of ["clear", "heavy-rain"] as const) {
        const { engine, at } = await stage({ ...show(theme, "想你", size), weather: { kind, intensity: 0.8 } }, size), painting = rendererOf(engine).painting!;
        at(5000);
        // It is painted in the background, once.
        if (!painting.reaches(page)) { await painting.full(); expect(painting.reaches(page)).toBe(true); }
        const seg = engine.schedule!.segments[0]!, canvas = createCanvas(page.width, page.height), ctx = canvas.getContext("2d");
        for (const mode of CAMERA_MODES) for (const t of [seg.enterMs, seg.enterMs + seg.holdMs * 0.9]) {
          engine.config!.camera.mode = mode;
          const inside = at(engine.openingMs + seg.startMs + t);
          ctx.clearRect(0, 0, page.width, page.height);
          painting.surround(ctx as unknown as CanvasRenderingContext2D, page);
          const around = ctx.getImageData(0, 0, page.width, page.height).data;
          // It reaches under the rim of the stage: there both show the same.
          let off = 0, n = 0;
          const compare = (x: number, y: number) => {
            const X = x + page.x, Y = y + page.y;
            if (X < 0 || Y < 0 || X >= page.width || Y >= page.height) return;
            for (let k = 0; k < 3; k++) off += Math.abs(inside[(y * W + x) * 4 + k]! - around[(Y * page.width + X) * 4 + k]!) / 3;
            n++;
          };
          if (box.y) for (let x = 0; x < W; x++) { compare(x, 0); compare(x, H - 1); }
          if (box.x > 0) for (let y = 0; y < H; y++) { compare(0, y); compare(W - 1, y); }
          expect(n).toBeGreaterThan(400);
          expect(off / n, `${kind} ${mode} ${t}`).toBeLessThan(2);
          expect(around[3]).toBe(255);
          expect(around[((page.y + (H >> 1)) * page.width + (page.width >> 1)) * 4 + 3]).toBe(0);
        }
        engine.destroy();
      }
    }, 30_000);
});

describe("the writing on the painted houses", () => {
  it("stands upright inside its walls, clear of roofs and street doors", async () => {
    for (const size of SIZES) for (const text of ["家", "晚安", "我想你了", "生日快乐，愿你平安喜乐"]) {
      const { engine, town, grids, units, box } = await plan(show("painted-night", text, size), size);
      expect(box).not.toBeNull();
      for (const g of grids) {
        expect(g.py / g.px).toBeLessThan(1.35);
        expect(g.py / g.px).toBeGreaterThan(0.6);
      }
      const walls = new Map(town.houses.map((h) => [h.id, h])), at = new Map(grids.map((g) => [g.id, g]));
      for (const unit of units) for (const p of unit.map.placements) {
        const g = at.get(p.buildingId)!, h = walls.get(p.buildingId)!, x = g.x0 + p.col * g.px, y = g.y0 + p.row * g.py;
        expect(x - g.px / 2).toBeGreaterThan(h.x);
        expect(x + g.px / 2).toBeLessThan(h.x + h.w);
        expect(y - g.py / 2).toBeGreaterThan(h.top);
        expect(y + g.py / 2).toBeLessThan(town.horizon - 40 * town.u);
      }
      engine.destroy();
    }
  });

  it("finds every letter of a line and claims all its cells", async () => {
    const size = [320, 180] as const;
    for (const [text, playback] of [["我想你了", {}], ["愿你平安喜乐", {}], ["一路平安", { mode: "scroll", scrollDirection: "btt" }], ["I miss you", {}]] as const) {
      const { engine, units, grids } = await plan(show("starry-night", text, size, playback), size), glyph = (g: string) => engine.drawnGlyph(g)?.snapshot;
      let letters = 0;
      for (const unit of units) {
        const w = writingOf(unit, grids, glyph);
        letters += w.letters.length;
        if (unit.strip) { expect(w.whole).toBe(true); continue; }
        const at = new Map(grids.map((g, i) => [g.id, i]));
        for (const p of unit.map.placements) { const i = at.get(p.buildingId)!; expect(w.claimed[i]![p.row * grids[i]!.cols + p.col]).toBe(1); }
      }
      expect(letters).toBe([...text].filter((c) => c.trim()).length);
      engine.destroy();
    }
  });

  it("cuts a travelling line at each house's window columns, so no stroke is painted twice", async () => {
    const size = [320, 180] as const, cfg = show("painted-night", "Miss you", size);
    type Strip = (...args: unknown[]) => void;
    const proto = Light.prototype as unknown as { strip: Strip }, strip = proto.strip;
    let inside = 0, outside = 0;
    vi.spyOn(proto, "strip").mockImplementation(function (this: { walls: { grid: { x0: number; px: number; cols: number } }[]; town: { W: number; H: number } }, ...args: unknown[]) {
      // The writing alone, on an empty sheet in picture units.
      const W = Math.ceil(this.town.W), H = Math.ceil(this.town.H), ctx = createCanvas(W, H).getContext("2d");
      strip.call(this, ctx, ...args.slice(1));
      const { data } = ctx.getImageData(0, 0, W, H), spans = this.walls.map(({ grid: g }) => [g.x0 - g.px / 2 - 1, g.x0 + (g.cols - 0.5) * g.px + 1] as const);
      for (let x = 0; x < W; x++) {
        const within = spans.some(([left, right]) => x >= left && x <= right);
        for (let y = 0; y < H; y++) if (data[(y * W + x) * 4 + 3]! > 16) within ? inside++ : outside++;
      }
    });
    const { engine, at } = await stage(cfg, size);
    expect(engine.units.some((u) => u.strip?.horizontal)).toBe(true);
    for (let i = 1; i < 24; i++) at(engine.durationMs * i / 24);
    expect(inside).toBeGreaterThan(0);
    expect(outside).toBe(0);
    engine.destroy();
  });

  it("works out its first words before the show begins, not in the frame that lights them", async () => {
    const size = [320, 180] as const, { engine, units, grids } = await plan(show("painted-night", "星河入梦", size), size), glyph = (g: string) => engine.drawnGlyph(g)?.snapshot;
    const drawn = vi.spyOn(CanvasGlyphSource.prototype, "rasterize");
    expect(writingOf(units[0]!, grids, glyph).letters.length).toBeGreaterThan(0);
    expect(drawn).not.toHaveBeenCalled();
    // A show that was taken down practises no further.
    let asked = 0;
    await practise([{ ...units[0]!, text: "星河入梦" }], (g) => { asked++; return glyph(g); }, () => false);
    expect(asked).toBe(1);
    drawn.mockRestore();
    engine.destroy();
  });

  it("takes a letter apart into strokes that cover it and keep its gaps open", () => {
    const source = new CanvasGlyphSource(), N = 72;
    for (const g of ["一", "想", "爱", "家", "A", "s"]) {
      const touches = touchesOf(g, source.rasterize(g, 24))!, fine = source.rasterize(g, N);
      expect(touches.length).toBeGreaterThan(0);
      expect(touches.length).toBeLessThan(45);
      let ink = 0, missed = 0, spilled = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / 3 - 0.5, v = (y + 0.5) / 3 - 0.5;
        const under = touches.some(({ path: p, width }) => p.some((_, i) => {
          if (i % 2 || i + 3 >= p.length) return false;
          const dx = p[i + 2]! - p[i]!, dy = p[i + 3]! - p[i + 1]!, k = Math.min(1, Math.max(0, ((u - p[i]!) * dx + (v - p[i + 1]!) * dy) / (dx * dx + dy * dy || 1)));
          return Math.hypot(u - p[i]! - k * dx, v - p[i + 1]! - k * dy) < width / 2;
        }));
        if (fine[y]![x]! > 0.5) { ink++; if (!under) missed++; } else if (under) spilled++;
      }
      expect(missed / ink, g).toBeLessThan(0.3);
      expect(spilled / ink, g).toBeLessThan(0.3);
    }
    // A share link may carry another font's letter: then it is painted cell by cell.
    expect(touchesOf("想", source.rasterize("一", 24))).toBeNull();
  });
});

describe("the starry sky", () => {
  it("keeps its stars away from a word written by fireworks", async () => {
    const size = [320, 180] as const, { engine, town } = await plan(show("starry-night", "Congratulations", size, { mode: "per-word", latinUnits: "word" }), size);
    const words = town.words!;
    expect(words.right - words.left).toBeGreaterThan(town.W * 0.2);
    const sky = planSky(town, mulberry32("sky"));
    expect(sky.stars.length).toBeGreaterThan(3);
    for (const s of sky.stars) expect(s.x < words.left || s.x > words.right || s.y < words.top || s.y > words.bottom).toBe(true);
    engine.destroy();
  });
});
