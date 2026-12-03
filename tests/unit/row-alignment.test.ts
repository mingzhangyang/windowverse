// Text spanning several display buildings must sit at one world height:
// window rows count from each building's own top, and display buildings
// differ in height.
import { describe, it, expect } from "vitest";
import { CityGenerator, type City } from "../../src/engine/city/city";
import { FacadeMapper, type MapResult } from "../../src/engine/mapping/mapper";
import { buildStrip, scrollPlacements } from "../../src/engine/mapping/scroll";
import { EmbeddedGlyphSource, GlyphRasterizer } from "../../src/engine/glyph/glyph";

const raster = new GlyphRasterizer(new EmbeddedGlyphSource());
const PITCH = 14, MARGIN_Y = 5, GAP_Y = 4;

/** World height of each lit cell's row; one glyph row must map to one height. */
function rowHeights(city: City, res: MapResult): Map<number, Set<number>> {
  const byId = new Map(city.buildings.map((b) => [b.id, b] as const));
  const minTop = Math.min(...res.placements.map((p) => byId.get(p.buildingId)!.height - p.row * PITCH));
  const out = new Map<number, Set<number>>();
  for (const p of res.placements) {
    const b = byId.get(p.buildingId)!;
    const h = b.height - p.row * PITCH;
    const glyphRow = Math.round((h - minTop) / PITCH);
    if (!out.has(glyphRow)) out.set(glyphRow, new Set());
    out.get(glyphRow)!.add(h);
  }
  return out;
}

function spanningCities(): City[] {
  const gen = new CityGenerator();
  const out: City[] = [];
  for (const seed of [1, 7, 42, 20261129, 583921]) for (const aspect of [16 / 9, 9 / 16]) out.push(gen.generate(seed, 18, "skyline", 16, aspect));
  return out;
}

describe("multi-building text keeps its rows level", () => {
  it("display facades differ in height by whole row pitches and keep a one-margin bottom", () => {
    let varied = 0;
    for (const city of spanningCities()) {
      const display = city.buildings.filter((b) => b.isDisplay);
      if (new Set(display.map((b) => b.height)).size > 1) varied++;
      for (const b of display) expect(b.height).toBe(MARGIN_Y * 2 + b.windowRows * PITCH - GAP_Y);
    }
    expect(varied, "some cities mix display heights, so alignment matters").toBeGreaterThan(0);
  });

  it("a word across buildings lands every glyph row at one world height", () => {
    let spanned = 0;
    for (const city of spanningCities()) {
      const res = new FacadeMapper().map(city, raster.rasterize("you", 16), { letterSpacing: 2 });
      if (res.fallback !== "none") continue;
      if (new Set(res.placements.map((p) => p.buildingId)).size > 1) spanned++;
      // each lit glyph row at a single height, and rows exactly one pitch apart
      for (const heights of rowHeights(city, res).values()) expect(heights.size).toBe(1);
      const levels = [...new Set(res.placements.map((p) => city.buildings.find((b) => b.id === p.buildingId)!.height - p.row * PITCH))].sort((a, b) => a - b);
      for (let i = 1; i < levels.length; i++) expect((levels[i]! - levels[i - 1]!) % PITCH).toBe(0);
      // every cell of the embedded glyphs survives (none clipped)
      const lit = raster.rasterize("you", 16).reduce((n, m) => n + m.flat().filter((v) => v > 0.05).length, 0);
      expect(res.placements.length).toBe(lit);
    }
    expect(spanned).toBeGreaterThan(0);
  });

  it("horizontal scrolling keeps rows level across buildings too", () => {
    for (const city of spanningCities()) {
      const strip = buildStrip(raster.rasterize("Miss you", 16), 2, "rtl");
      for (const offset of [0, 20, 45]) {
        const res = scrollPlacements(city, strip, offset, "rtl");
        for (const heights of rowHeights(city, res).values()) expect(heights.size).toBe(1);
      }
    }
  });
});
