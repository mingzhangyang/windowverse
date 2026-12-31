import { expect, it } from "vitest";
import { LAYOUTS, letterShow, type AspectId, type LayoutKey } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { builtColumns, slidePage } from "../../src/engine/renderer/world/slide";
import { PIXEL_MATRIX } from "../../src/engine/renderer/world/strokes/pixelGlyphs";
import { scriptFrom } from "../../src/engine/renderer/world/track";
import { worldConfig, type World } from "../../src/engine/renderer/world/world";

const kits: Record<LayoutKey, () => Promise<{ dress(...a: any[]): World }>> = {
  gold: () => import("../../src/engine/renderer/world/waterfront/kit"),
  winter: () => import("../../src/engine/renderer/world/winter/kit"),
  harbor: () => import("../../src/engine/renderer/world/port/kit"),
  moon: () => import("../../src/engine/renderer/world/lakeside/kit"),
  neon: () => import("../../src/engine/renderer/world/plaza/kit"),
  noir: () => import("../../src/engine/renderer/world/still/kit"),
};
// Strokes one window wide, no two columns alike.
const glyph = Array.from({ length: 121 }, (_, i) => { const x = i % 11, y = Math.floor(i / 11); return x === y || y === 5 || x === 9 ? 1 : 0; });
const cases = (Object.keys(LAYOUTS) as LayoutKey[]).flatMap((city) => (["9:16", "4:5"] as const).map((aspect) => [city, aspect] as [LayoutKey, AspectId]));

// The dressed towers have fewer columns than the authored grid. A page used to
// cross the missing ones on its way in and lost up to 60% of its windows there;
// and shared its light between two columns, so its strokes swelled and shrank.
it.each(cases)("%s %s: a page slides in whole, its strokes as wide and as bright as at rest", async (city, aspect) => {
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    const cfg = worldConfig(letterShow(aspect, false, LAYOUTS[city]));
    cfg.typography.matrixSize = PIXEL_MATRIX;
    engine.glyphs = new Map([..."我想你了"].map((char) => [char, {
      char, size: PIXEL_MATRIX, fontId: "test", glyphVersion: cfg.glyphVersion, width: 11, height: 11, data: glyph,
    }]));
    await engine.load(cfg);
    const world = (await kits[city]()).dress(engine.city!, engine.units, scriptFrom(engine).pane);
    const built = builtColumns(world), towers = engine.city!.buildings.filter((b) => b.isDisplay);
    const floors = Math.min(...towers.map((b) => b.windowRows));
    // The case this is about: towers narrower than their grid.
    expect(towers.some((b) => built.get(b.id)!.cols < b.windowCols)).toBe(true);
    const total = towers.reduce((n, b) => n + built.get(b.id)!.cols, 0);
    /** Lit windows by floor and by column along the whole row of towers. */
    const writing = (ms: number) => [...engine.frameAt(ms, (c, map, p) => slidePage(c, map, p, built)).frame.lit].filter(([, l]) => l.isText).map(([key, l]) => {
      expect(world.indices.has(key) && !world.standIns?.has(key), `${key} at ${ms} has no window`).toBe(true);
      const [id, row, col] = key.split(":") as [string, string, string], i = towers.findIndex((b) => b.id === id);
      return { x: towers.slice(0, i).reduce((n, b) => n + built.get(b.id)!.cols, 0) + Number(col) - built.get(id)!.col,
        y: Number(row) - (towers[i]!.windowRows - floors), light: l.brightness };
    });
    const name = (p: { x: number; y: number }) => `${p.x},${p.y}`;
    for (const page of engine.schedule!.segments) {
      const start = engine.openingMs + page.startMs, rest = writing(start + page.enterMs - 1), left = Math.min(...rest.map((p) => p.x));
      expect(rest.map(name).sort()).toEqual(writing(start + page.enterMs).map(name).sort());
      const light = rest[0]!.light;
      let last = Infinity;
      for (let i = 0; i * 1000 / 60 < page.enterMs - 1; i++) {
        const t = i * 1000 / 60;
        const now = writing(start + t);
        if (!now.length) { expect(last).toBe(Infinity); continue; }
        const shift = Math.min(...now.map((p) => p.x)) - left;
        expect(shift).toBeGreaterThanOrEqual(0);
        expect(shift).toBeLessThanOrEqual(last);
        last = shift;
        expect(now.map(name).sort()).toEqual(rest.filter((p) => p.x + shift < total).map((p) => name({ x: p.x + shift, y: p.y })).sort());
        for (const p of now) expect(p.light).toBeCloseTo(light, 9);
      }
      expect(last).toBe(0);
    }
  } finally { engine.destroy(); }
});
