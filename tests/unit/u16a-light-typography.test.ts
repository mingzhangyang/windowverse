import { describe, it, expect } from "vitest";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { staticGlyphsFit, wholeGlyphsFit } from "../../src/engine/mapping/staticCapacity";
import { EmbeddedGlyphSource, createGlyphSnapshot, segmentGraphemes } from "../../src/engine/glyph/glyph";
import { SYMBOL_ALIASES, SYMBOL_MASKS } from "../../src/engine/glyph/symbolMasks";
import { CityGenerator, type LayoutMode } from "../../src/engine/city/city";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { displayDemand, effectiveTimelineMs } from "../../src/engine/animation/schedule";
import { CityLightEngineImpl } from "../../src/engine/engine";
import type { DisplayFacade } from "../../src/engine/city/displayFacade";

const facade = (id: string, cols: number, rows = 24): DisplayFacade => ({
  id, isDisplay: true, windowCols: cols, windowRows: rows,
  windowHeight: 10, windowGapY: 4, height: rows * 14 + 6,
});
const matrix = (cols = 16, rows = 16) => Array.from({ length: rows }, () => Array(cols).fill(1) as number[]);
const mapper = new FacadeMapper();

describe("U16a whole-glyph capacity", () => {
  it("refuses a segment that fits only by splitting a glyph across a street", () => {
    const buildings = [facade("left", 26), facade("right", 26)];
    expect(wholeGlyphsFit([26, 26], 16, 2, 3)).toBe(false);
    const mapped = mapper.map({ buildings }, [matrix(), matrix(), matrix()]);
    expect(mapped.fallback).toBe("per-char");
    expect(mapped.placements).toEqual([]);
    expect(mapped.reason).toContain("street");
  });
  it("does not cut, overlap or clip later wider/taller rectangular matrices", () => {
    const buildings = [facade("a", 28, 24), facade("b", 28, 30)];
    const glyphs = [matrix(8, 9), matrix(22, 18)];
    const mapped = mapper.map({ buildings }, glyphs);
    expect(mapped.fallback).toBe("none");
    expect(mapped.placements.length).toBe(8 * 9 + 22 * 18);
    expect(new Set(mapped.placements.map(p => `${p.buildingId}:${p.row}:${p.col}`)).size).toBe(mapped.placements.length);
    for (const p of mapped.placements) {
      const b = buildings.find(b => b.id === p.buildingId)!;
      expect(p.col).toBeGreaterThanOrEqual(0);
      expect(p.col).toBeLessThan(b.windowCols);
      expect(p.row).toBeGreaterThanOrEqual(0);
      expect(p.row).toBeLessThan(b.windowRows);
    }
    expect(new Set(mapped.placements.slice(0, 72).map(p => p.buildingId)).size).toBe(1);
    expect(new Set(mapped.placements.slice(72).map(p => p.buildingId)).size).toBe(1);
  });
  it("mapper and raster-independent capacity agree across generated facade grids", () => {
    const gen = new CityGenerator();
    const layouts: LayoutMode[] = ["single-tower", "twin-towers", "continuous-group", "skyline"];
    for (const size of [8, 16, 24, 32, 48]) for (const spacing of [0, 2, 8]) {
      for (const layout of layouts) for (const aspect of [16 / 9, 9 / 16, 4 / 5, 1]) {
        const city = gen.generate(42, 18, layout, size, aspect);
        const buildings = city.buildings.filter(b => b.isDisplay);
        for (const count of [2, 3, 5]) {
          const fits = staticGlyphsFit(buildings, size, size, spacing, count);
          const glyphs = Array.from({ length: count }, () => matrix(size, size));
          const mapped = mapper.map(city, glyphs, { letterSpacing: spacing });
          if (!fits) { expect(mapped.fallback).toBe("per-char"); continue; }
          expect(mapped.fallback).toBe("none");
          expect(mapped.placements.length).toBe(count * size * size);
          for (let i = 0; i < count; i++) {
            const glyph = mapped.placements.slice(i * size * size, (i + 1) * size * size);
            expect(new Set(glyph.map(p => p.buildingId)).size).toBe(1);
          }
        }
      }
    }
  }, 30000);
  it("keeps the full compact city for differently sized supplied snapshots and schedules static fallback exactly", async () => {
    const base = { ...createDefaultShowConfig(), typography: { matrixSize: 16, letterSpacing: 2, lineSpacing: 2 } }; // 16-size snapshot fixtures
    const cfg: ShowConfig = { ...base, title: "AB", scenes: [{ text: "AB" }], aspectRatio: "9:16",
      city: { layout: "twin-towers", buildingCount: 18 }, playback: { ...base.playback, mode: "whole", loop: false },
      glyphSnapshots: [
        { char: "A", size: 16, width: 8, height: 12, fontId: "fixture", glyphVersion: base.glyphVersion, data: matrix(8, 12).flat() },
        { char: "B", size: 16, width: 16, height: 16, fontId: "fixture", glyphVersion: base.glyphVersion, data: matrix().flat() },
      ] };
    expect(displayDemand(cfg)).toBeUndefined();
    const e = new CityLightEngineImpl();
    try {
      await e.load(cfg);
      expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
      expect(e.units.map(u => u.text).join("")).toBe("AB");
      expect(e.units.every(u => u.map.fallback === "none")).toBe(true);
      expect(e.units.reduce((n, u) => n + u.map.placements.length, 0)).toBe(8 * 12 + 256);
    } finally { e.destroy(); }
  });
  it("ignores unused, shadowed and wrong-size snapshots in compact composition", async () => {
    const base = { ...createDefaultShowConfig(), typography: { matrixSize: 16, letterSpacing: 2, lineSpacing: 2 } }; // 16-size snapshot fixtures
    const square = { char: "A", size: 16, width: 16, height: 16, fontId: "fixture", glyphVersion: base.glyphVersion, data: matrix().flat() };
    const rectangular = { ...square, width: 8, height: 12, data: matrix(8, 12).flat() };
    const unused = { ...rectangular, char: "Z" };
    const wrongSize = { ...rectangular, size: 8 };
    const cfg: ShowConfig = { ...base, title: "A", scenes: [{ text: "A" }], aspectRatio: "9:16",
      city: { layout: "skyline", buildingCount: 18 }, playback: { ...base.playback, mode: "whole", loop: false },
      glyphSnapshots: [square] };
    const reference = new CityLightEngineImpl();
    const candidate = new CityLightEngineImpl();
    try {
      expect(displayDemand(cfg)).toEqual([1]);
      await reference.load(cfg);
      expect(reference.city?.buildings.filter(b => b.isDisplay)).toHaveLength(1);
      expect(reference.units[0]?.map.placements).toHaveLength(256);
      for (const glyphSnapshots of [[square, rectangular], [unused, square], [wrongSize, square], [wrongSize, unused, square, rectangular]]) {
        const variant = { ...cfg, glyphSnapshots };
        expect(displayDemand(variant)).toEqual([1]);
        expect(effectiveTimelineMs(variant)).toBe(effectiveTimelineMs(cfg));
        await candidate.load(variant);
        expect(candidate.city).toEqual(reference.city);
        expect(candidate.units.map(u => u.map)).toEqual(reference.units.map(u => u.map));
        expect(candidate.schedule).toEqual(reference.schedule);
        expect(candidate.durationMs).toBe(reference.durationMs);
      }
      // Reversing the duplicate order makes the rectangle the actual raster.
      const used = { ...cfg, glyphSnapshots: [rectangular, square] };
      expect(displayDemand(used)).toBeUndefined();
      await candidate.load(used);
      expect(candidate.units[0]?.map.placements).toHaveLength(96);
      expect(candidate.city!.buildings.filter(b => b.isDisplay).length).toBeGreaterThan(1);
      expect(candidate.durationMs).toBe(effectiveTimelineMs(used));
    } finally { reference.destroy(); candidate.destroy(); }
  });
  it("does not treat a consumed static segment separator as a drawn glyph", () => {
    const base = { ...createDefaultShowConfig(), typography: { matrixSize: 16, letterSpacing: 2, lineSpacing: 2 } }; // 16-size snapshot fixtures
    const cfg: ShowConfig = { ...base, scenes: [{ text: "A|A" }],
      playback: { ...base.playback, mode: "per-line", segmentSeparator: "|" },
      glyphSnapshots: [{ char: "|", size: 16, width: 8, height: 12, fontId: "fixture", glyphVersion: base.glyphVersion, data: matrix(8, 12).flat() }] };
    expect(displayDemand(cfg)).toEqual([1, 1]);
    expect(displayDemand({ ...cfg, playback: { ...cfg.playback, mode: "whole" } })).toBeUndefined();
  });
  it("static fallback and validation agree for narrow stages and all static modes", async () => {
    const base = createDefaultShowConfig();
    for (const mode of ["whole", "per-line", "per-word", "per-char"] as const) {
      const cfg: ShowConfig = { ...base, scenes: [{ text: "我想你了♡" }], aspectRatio: "4:5",
        city: { layout: "twin-towers", buildingCount: 18 }, playback: { ...base.playback, mode, loop: false } };
      const e = new CityLightEngineImpl();
      try {
        await e.load(cfg);
        expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
        expect(e.units.map(u => u.text).join("")).toBe(cfg.scenes[0]!.text);
        expect(e.units.every(u => u.map.fallback === "none")).toBe(true);
      } finally { e.destroy(); }
    }
  }, 30000);
});

describe("U16a deterministic fallback symbols", () => {
  const source = new EmbeddedGlyphSource();
  it("every mask is a complete 16 by 16 grid and all ten digits are distinct", () => {
    for (const [key, rows] of Object.entries(SYMBOL_MASKS)) {
      expect(rows.length, key).toBe(16);
      expect(rows.every(row => /^[.#]{16}$/.test(row)), key).toBe(true);
    }
    expect(new Set(Array.from({ length: 10 }, (_, i) => JSON.stringify(source.rasterize(String(i))))).size).toBe(10);
    expect(source.rasterize("♡")).not.toEqual(source.rasterize("♥"));
  });
  it("aliases preserve the input grapheme in snapshots while sharing its silhouette", () => {
    for (const [alias, canonical] of Object.entries(SYMBOL_ALIASES)) {
      expect(segmentGraphemes(alias)).toEqual([alias]);
      expect(source.has(alias)).toBe(true);
      const snapshot = createGlyphSnapshot(source, alias, 16, "embedded", "embedded-16-v1");
      expect(snapshot.char).toBe(alias);
      expect(snapshot.data).toEqual(source.rasterize(canonical).flat());
    }
  });
  it("keeps unsupported emoji honest and all supported sizes bounded", () => {
    expect(source.has("👨‍👩‍👧")).toBe(false);
    for (const size of [8, 16, 24, 32, 48]) for (const g of ["0", "9", "♡", "❤️", "⭐"]) {
      const m = source.rasterize(g, size);
      expect(m.length).toBe(size);
      expect(m.every(row => row.length === size && row.every(v => v >= 0 && v <= 1))).toBe(true);
      expect(m.flat().some(v => v > 0)).toBe(true);
    }
  });
});
