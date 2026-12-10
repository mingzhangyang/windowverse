import { describe, it, expect } from "vitest";
import {
  CityGenerator,
  recommendLayout,
  resolveLayout,
  type LayoutMode,
} from "../../src/engine/city/city";
import {
  EmbeddedGlyphSource,
  GlyphSnapshotCache,
  createGlyphSnapshot,
  serializeSnapshot,
  parseSnapshot,
  snapshotToMatrix,
  GlyphRasterizer,
  detectFont,
} from "../../src/engine/glyph/glyph";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import {
  computeFrame,
  fitCanvasSize,
  MAX_CANVAS_PIXELS,
  QualityScaler,
  staticCacheKey,
  structureCacheKey,
  ambientBrightnessAt,
} from "../../src/engine/renderer/renderer";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { classicShowConfig } from "./classicShow";

describe("building model (§4.1)", () => {
  const city = new CityGenerator().generate(42, 18, "skyline");
  it("buildings carry the full model", () => {
    for (const b of city.buildings) {
      expect(b.id).toBeTruthy();
      expect(typeof b.x).toBe("number");
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      expect(b.floors).toBe(b.windowRows);
      expect(["glass", "concrete", "metal"]).toContain(b.material);
      expect(["curtain-glass", "grid", "punched", "banded"]).toContain(b.facade);
      expect(["flat", "spire", "antenna", "stepped", "crown"]).toContain(b.roof);
      expect(b.depth).toBeGreaterThan(0);
      expect(b.ambientLight.level).toBeGreaterThan(0);
      if (b.roof === "antenna" || b.roof === "spire") expect(b.antennaHeight).toBeGreaterThan(0);
      expect(b.windows.length).toBe(b.windowRows * b.windowCols);
    }
  });
  it("windows carry the full model", () => {
    const w = city.buildings[0]!.windows[0]!;
    for (const k of [
      "row", "col", "x", "y", "width", "height", "baseBrightness",
      "currentBrightness", "targetBrightness", "color", "animState", "isText",
    ]) expect(w).toHaveProperty(k);
    // window positions tile the facade without overlap
    const b = city.buildings[0]!;
    const last = b.windows[b.windows.length - 1]!;
    expect(last.x + last.width).toBeLessThanOrEqual(b.width);
    expect(last.y + last.height).toBeLessThanOrEqual(b.height);
  });
  it("types do not all share one material/roof (not identical black boxes)", () => {
    const materials = new Set(city.buildings.map((b) => b.material));
    const roofs = new Set(city.buildings.map((b) => b.roof));
    expect(materials.size).toBeGreaterThanOrEqual(2);
    expect(roofs.size).toBeGreaterThanOrEqual(3);
    const byType = new Map<string, string>();
    for (const b of city.buildings) if (!byType.has(b.type)) byType.set(b.type, b.material);
    expect(byType.get("modern-glass")).toBe("glass");
    expect(byType.get("residential")).toBe("concrete");
  });
  it("some building in seeds 1..12 has an antenna/spire aviation light mast", () => {
    let found = false;
    for (let s = 1; s <= 12 && !found; s++) {
      const c = new CityGenerator().generate(s, 18, "skyline");
      found = c.buildings.some((b) => b.antennaHeight > 0);
    }
    expect(found).toBe(true);
  });
});

describe("layouts (§4.3)", () => {
  const cases: [LayoutMode, (n: number) => boolean][] = [
    ["single-tower", (n) => n === 1],
    ["twin-towers", (n) => n === 2],
    ["continuous-group", (n) => n >= 4 && n <= 5],
    ["skyline", (n) => n >= 3],
  ];
  for (const [layout, check] of cases) {
    it(`${layout}: display count sane + deterministic`, () => {
      const a = new CityGenerator().generate(7, 18, layout);
      const b = new CityGenerator().generate(7, 18, layout);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      const display = a.buildings.filter((x) => x.isDisplay);
      expect(check(display.length)).toBe(true);
      for (const d of display) {
        expect(d.windowRows).toBeGreaterThanOrEqual(16);
        expect(d.windowCols).toBeGreaterThanOrEqual(8);
      }
    });
  }
  it("large configured matrix stays on one visible facade", () => {
    for (const layout of ["single-tower", "twin-towers", "continuous-group", "skyline"] as LayoutMode[]) {
      const city = new CityGenerator().generate(99,18,layout,48);
      const res = new FacadeMapper().map(city, new GlyphRasterizer().rasterize("我",48));
      expect(res.fallback).toBe("none");
      expect(new Set(res.placements.map(p=>p.buildingId)).size).toBe(1);
    }
  });
  it("recommendLayout follows text length + mode", () => {
    expect(recommendLayout({ totalGraphemes: 5, mode: "per-char" })).toBe("twin-towers");
    expect(recommendLayout({ totalGraphemes: 1, mode: "per-char" })).toBe("single-tower");
    expect(recommendLayout({ totalGraphemes: 3, mode: "whole" })).toBe("continuous-group");
    expect(recommendLayout({ totalGraphemes: 12, mode: "whole" })).toBe("skyline");
    expect(recommendLayout({ totalGraphemes: 30, mode: "scroll" })).toBe("skyline");
  });
  it("resolveLayout: explicit mode wins, auto recommends", () => {
    expect(resolveLayout("twin-towers", { totalGraphemes: 9, mode: "whole" })).toBe("twin-towers");
    expect(resolveLayout("auto", { totalGraphemes: 1, mode: "per-char" })).toBe("single-tower");
    expect(resolveLayout("skyline", { totalGraphemes: 1, mode: "per-char" })).toBe("skyline");
  });
  it("single glyph fits every layout's facade (no fallback)", () => {
    for (const layout of ["single-tower", "twin-towers", "continuous-group", "skyline"] as LayoutMode[]) {
      const city = new CityGenerator().generate(99, 18, layout);
      const glyphs = new GlyphRasterizer().rasterize("我", 16);
      const res = new FacadeMapper().map(city, glyphs as any);
      expect(res.fallback, layout).toBe("none");
      expect(res.placements.length).toBeGreaterThan(40);
      expect(new Set(res.placements.map(p => p.buildingId)).size).toBe(1);
    }
  });
});

describe("glyph snapshots + font detection (§5.1)", () => {
  it("unknown embedded glyphs use a distinct missing-glyph marker; spaces stay dark", () => {
    const source = new EmbeddedGlyphSource();
    expect(source.rasterize("H",16)).toEqual(source.rasterize("\uFFFD",16));
    expect(source.rasterize("H",16)).not.toEqual(source.rasterize("A",16));
    expect(GlyphRasterizer.occupancy(source.rasterize(" ",16))).toBe(0);
  });
  it("snapshot roundtrip preserves the matrix", () => {
    const src = new EmbeddedGlyphSource();
    const snap = createGlyphSnapshot(src, "想", 16, "embedded", "embedded-16-v1");
    const restored = parseSnapshot(serializeSnapshot(snap));
    expect(restored).toEqual(snap);
    expect(snapshotToMatrix(restored)).toEqual(src.rasterize("想", 16));
    const occ = GlyphRasterizer.occupancy(snapshotToMatrix(snap));
    expect(occ).toBeGreaterThan(0.05);
    expect(occ).toBeLessThan(0.85);
  });
  it("cache: second lookup is a hit and returns the identical snapshot", () => {
    const cache = new GlyphSnapshotCache();
    const src = new EmbeddedGlyphSource();
    const a = cache.getOrCreate(src, "我", 16, "embedded", "v1");
    const b = cache.getOrCreate(src, "我", 16, "embedded", "v1");
    expect(b).toBe(a);
    expect(cache.hits).toBe(1);
    expect(cache.misses).toBe(1);
    const c = cache.getOrCreate(src, "我", 24, "embedded", "v1");
    expect(c).not.toBe(a);
    expect(c.size).toBe(24);
  });
  it("font detection never throws and reports unavailable without DOM fonts", async () => {
    const st = await detectFont();
    expect(["loaded", "fallback", "unavailable"]).toContain(st.status);
    if (st.status !== "loaded") expect(st.fontId).toBeTruthy();
  });
});

describe("engine caching (§14)", () => {
  it("load builds once; 100 renderAt calls regenerate nothing", async () => {
    const engine = new CityLightEngineImpl();
    await engine.load(classicShowConfig());
    expect(engine.stats.cityGenerations).toBe(1);
    expect(engine.stats.glyphRasterizations).toBe(5); // 我 想 你 了 ♡ — unique graphemes
    expect(engine.stats.mappings).toBe(5);
    expect(engine.units).toHaveLength(5);
    for (let i = 0; i < 100; i++) engine.renderAt(i * 137);
    expect(engine.stats.framesRendered).toBe(100);
    expect(engine.stats.cityGenerations).toBe(1);
    expect(engine.stats.glyphRasterizations).toBe(5);
    expect(engine.stats.mappings).toBe(5);
    expect(engine.lastFrame).not.toBeNull();
    engine.destroy();
  });
  it("deterministic: same config + time => same frame", async () => {
    const a = new CityLightEngineImpl();
    const b = new CityLightEngineImpl();
    await a.load(classicShowConfig());
    await b.load(classicShowConfig());
    const fa = a.frameAt(1600).frame;
    const fb = b.frameAt(1600).frame;
    expect([...fa.lit.entries()]).toEqual([...fb.lit.entries()]);
  });
  it("whole-mode scene that cannot fit auto-splits to per-char with a note", async () => {
    const cfg: ShowConfig = {
      ...classicShowConfig(),
      scenes: [{ text: "我想你了" }],
      playback: { ...classicShowConfig().playback, mode: "whole" },
      city: { layout: "single-tower", buildingCount: 12 },
    };
    const engine = new CityLightEngineImpl();
    await engine.load(cfg);
    expect(engine.autoFallbackNote).toContain("per-char");
    expect(engine.units.map((u) => u.text)).toEqual(["我", "想", "你", "了"]);
    for (const u of engine.units) expect(u.fallback).toBe("none");
    engine.destroy();
  });
});

describe("ambient life vs text (§8.1)", () => {
  it("ambient windows are lit but text is clearly brighter; ambient flickers over time", () => {
    const city = new CityGenerator().generate(42, 18, "skyline");
    const glyphs = new GlyphRasterizer().rasterize("我", 16);
    const mapped = new FacadeMapper().map(city, glyphs as any);
    const f1 = computeFrame(city, mapped as any, 1, 5000);
    expect(f1.ambientCount).toBeGreaterThan(50);
    expect(f1.maxTextBrightness).toBeGreaterThan(0.9);
    expect(f1.maxTextBrightness).toBeGreaterThan(f1.maxAmbientBrightness * 1.5);
    const f2 = computeFrame(city, mapped as any, 1, 5000 + 45000);
    const ambientOnly = (f: typeof f1) =>
      [...f.lit.entries()].filter(([, v]) => !v.isText).map(([k, v]) => [k, v.brightness.toFixed(3)]);
    expect(ambientOnly(f2)).not.toEqual(ambientOnly(f1));
  });
  it("ambientBrightnessAt is deterministic and bounded", () => {
    const v1 = ambientBrightnessAt(0.6, 0.42, 40, 1.1, 123456);
    const v2 = ambientBrightnessAt(0.6, 0.42, 40, 1.1, 123456);
    expect(v1).toBe(v2);
    expect(v1).toBeGreaterThanOrEqual(0);
    expect(v1).toBeLessThanOrEqual(0.6);
    expect(ambientBrightnessAt(0, 0.42, 40, 1.1, 123456)).toBe(0);
  });
});

describe("performance guards (§14)", () => {
  it("fitCanvasSize caps DPR at STAGE_DPR_CAP (3) and total pixels", () => {
    expect(fitCanvasSize(800, 450, 4).scale).toBe(3);
    expect(fitCanvasSize(800, 450, 3).scale).toBe(3);
    expect(fitCanvasSize(800, 450, 3, 2).scale).toBe(2);
    expect(fitCanvasSize(800, 450, 1).scale).toBe(1);
    const big = fitCanvasSize(6000, 3500, 2);
    expect(big.width * big.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 3000);
    expect(big.scale).toBeLessThan(1);
  });
  it("quality scaler degrades under sustained slow frames and recovers", () => {
    const q = new QualityScaler();
    // Art first: 30 fps-ish frames keep full quality...
    for (let i = 0; i < 200; i++) q.update(30);
    expect(q.level).toBe(0);
    // ...only sustained frames well below 30 fps shed effects.
    for (let i = 0; i < 80; i++) q.update(50);
    expect(q.level).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 80; i++) q.update(50);
    expect(q.level).toBe(2);
    for (let i = 0; i < 300; i++) q.update(4);
    expect(q.level).toBe(0);
  });
  it("cache keys change with seed/size/theme and are stable otherwise", () => {
    expect(staticCacheKey(42, 1280, 720, "midnight-gold")).toBe(staticCacheKey(42, 1280, 720, "midnight-gold"));
    expect(staticCacheKey(42, 1280, 720, "midnight-gold")).not.toBe(staticCacheKey(43, 1280, 720, "midnight-gold"));
    expect(staticCacheKey(42, 1280, 720, "midnight-gold")).not.toBe(staticCacheKey(42, 1280, 720, "neon-future"));
    const city = new CityGenerator().generate(42, 18, "skyline");
    expect(structureCacheKey(city, 1280, 720, "midnight-gold")).not.toBe(
      structureCacheKey(new CityGenerator().generate(42, 18, "twin-towers"), 1280, 720, "midnight-gold"),
    );
  });
  it("bench: cached engine frame cost over 100 frames", async () => {
    const engine = new CityLightEngineImpl();
    await engine.load({ ...classicShowConfig(), seed: 42 });
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) engine.renderAt(1600 + i * 30);
    const dt = performance.now() - t0;
    const total = engine.city!.buildings.reduce((s, b) => s + b.windows.length, 0);
    console.log(
      `BENCH-M1 engine cached frames: totalWindows=${total} iterations=100 total=${dt.toFixed(1)}ms avg=${(dt / 100).toFixed(2)}ms/frame (computeFrame only, no canvas)`,
    );
    expect(engine.stats.cityGenerations).toBe(1);
    engine.destroy();
  });
});
