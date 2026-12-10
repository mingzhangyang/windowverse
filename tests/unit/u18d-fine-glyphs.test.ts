// U18d · finer letters: a larger glyph matrix gets proportionally smaller
// windows, so the same towers carry a finer glyph at the same size.
import { describe, expect, it } from "vitest";
import { CityGenerator } from "../../src/engine/city/city";
import { CLASSIC_WINDOWS, bayCells, fitDisplayBounds, windowMetrics, windowScale } from "../../src/engine/city/windowGrid";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { effectiveTimelineMs, scrollColsPerSec, SCROLL_COLS_PER_SEC, wordDisplayCols, WORD_DISPLAY_COLS } from "../../src/engine/animation/schedule";
import { localHaloLimits } from "../../src/engine/renderer/textOptics";
import { configFromState, stateFromConfig, scaleSpacing } from "../../src/app/editorState";

const classic = (cfg: ShowConfig): ShowConfig => ({ ...cfg, typography: { matrixSize: 16, letterSpacing: 2, lineSpacing: 2 } });

describe("U18d fine glyphs: window size follows the glyph matrix", () => {
  it("keeps the classic pane up to 16 and shrinks it in proportion above", () => {
    expect(windowScale(8)).toBe(1);
    expect(windowScale(16)).toBe(1);
    expect(windowScale(24)).toBeCloseTo(2 / 3, 12);
    expect(windowScale(32)).toBe(0.5);
    expect(windowMetrics(1)).toEqual(CLASSIC_WINDOWS);
    const m = windowMetrics(windowScale(32));
    expect([m.winW, m.winH, m.gapX, m.gapY]).toEqual([3.5, 5, 1.5, 2]);
    // A 24- or 32-cell glyph needs the facade a 16-cell glyph needs.
    for (const size of [24, 32]) {
      const fine = fitDisplayBounds(0, 0, size, size, windowMetrics(windowScale(size)));
      const base = fitDisplayBounds(0, 0, 16, 16);
      expect(Math.abs(fine.width - base.width)).toBeLessThanOrEqual(2);
      expect(Math.abs(fine.height - base.height)).toBeLessThanOrEqual(2);
    }
    expect(bayCells(4, 7)).toBe(4);
    expect(bayCells(4, 3.5)).toBe(8);
  });

  it("builds the same skyline from one seed at every matrix size", () => {
    for (const seed of [42, 20261129])
      for (const layout of ["skyline", "twin-towers"] as const)
        for (const aspect of [16 / 9, 9 / 16]) {
          const at = (size: number) => new CityGenerator().generate(seed, 18, layout, size, aspect, { theme: "midnight-gold" });
          const a = at(16);
          for (const size of [24, 32]) {
            const b = at(size);
            expect(b.windowScale).toBeCloseTo(windowScale(size), 12);
            expect(b.buildings.map(x => [x.id, x.type, x.roof, x.antennaHeight, x.depth, x.isDisplay]))
              .toEqual(a.buildings.map(x => [x.id, x.type, x.roof, x.antennaHeight, x.depth, x.isDisplay]));
            b.buildings.forEach((x, i) => {
              const y = a.buildings[i]!;
              expect(Math.abs(x.x - y.x)).toBeLessThanOrEqual(2 * a.buildings.length);
              expect(Math.abs(x.width - y.width)).toBeLessThanOrEqual(2);
              expect(Math.abs(x.height - y.height)).toBeLessThanOrEqual(14 * 3);
              // Finer panes: about (16/size)² as many windows per facade.
              if (x.windows.length) expect(x.windowWidth).toBeCloseTo(7 * windowScale(size), 9);
            });
          }
        }
  });

  it("the classic matrix keeps the classic city exactly", () => {
    const city = new CityGenerator().generate(42, 18, "skyline", 16, 16 / 9);
    expect(city.windowScale).toBe(1);
    for (const b of city.buildings) if (b.windows.length) {
      expect([b.windowWidth, b.windowHeight, b.windowGapX, b.windowGapY]).toEqual([7, 10, 3, 4]);
    }
  });

  it("text keeps its on-screen speed, word room and halo reach", () => {
    expect(scrollColsPerSec(16)).toBe(SCROLL_COLS_PER_SEC);
    expect(scrollColsPerSec(24)).toBeCloseTo(SCROLL_COLS_PER_SEC * 1.5, 9);
    expect(wordDisplayCols(16)).toBe(WORD_DISPLAY_COLS);
    expect(wordDisplayCols(32)).toBe(WORD_DISPLAY_COLS * 2);
    const h16 = localHaloLimits(1.5, 1.2), h32 = localHaloLimits(1.5, 1.2, 0.5);
    expect(h32.x).toBeCloseTo(h16.x / 2, 9);
    // A scroll show lasts about as long at 24 as at 16: more columns, faster.
    const scroll = createDefaultShowConfig();
    const fine = effectiveTimelineMs(scroll), coarse = effectiveTimelineMs(classic(scroll));
    expect(Math.abs(fine - coarse) / coarse).toBeLessThan(0.08);
  });

  it("defaults to the 24 matrix; the editor scales spacing and drops stale snapshots", () => {
    const def = createDefaultShowConfig();
    expect(def.typography).toEqual({ matrixSize: 24, letterSpacing: 3, lineSpacing: 3 });
    expect(scaleSpacing(2, 16, 24)).toBe(3);
    expect(scaleSpacing(3, 24, 32)).toBe(4);
    expect(scaleSpacing(3, 24, 16)).toBe(2);
    const base: ShowConfig = { ...classic(def), glyphSnapshots: [{ char: "我", size: 16, width: 16, height: 16, fontId: "x", glyphVersion: def.glyphVersion, data: Array(256).fill(0) }] };
    const state = stateFromConfig(base);
    expect(state.matrixSize).toBe(16);
    const same = configFromState(state, base);
    expect(same.ok && same.config.typography).toEqual(base.typography);
    expect(same.ok && same.config.glyphSnapshots?.length).toBe(1);
    const finer = configFromState({ ...state, matrixSize: 32 }, base);
    expect(finer.ok && finer.config.typography).toEqual({ matrixSize: 32, letterSpacing: 4, lineSpacing: 4 });
    expect(finer.ok && finer.config.glyphSnapshots).toBeUndefined();
    // Sizes the editor does not offer leave the show's typography alone.
    const odd = configFromState({ ...state, matrixSize: 20 }, base);
    expect(odd.ok && odd.config.typography).toEqual(base.typography);
  });
});
