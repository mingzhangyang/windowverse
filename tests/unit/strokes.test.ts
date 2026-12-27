import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { ASPECTS, LAYOUTS, letterShow } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { parseSliceTable, rangesContain, unionRanges } from "../../src/engine/glyph/bundledFont";
import type { GlyphSnapshot } from "../../src/engine/glyph/glyph";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";
import { solidFS } from "../../src/engine/renderer/world/shaders";
import { paneShare, strokeWorld, widening } from "../../src/engine/renderer/world/strokes/kit";
import { fitted } from "../../src/engine/renderer/world/strokes/pixelGlyphs";
import { PIXEL_FONT_FILE, PIXEL_FONT_SLICES } from "../../src/engine/renderer/world/strokes/pixelFontData";
import { strokesFS } from "../../src/engine/renderer/world/strokes/shaders";

const FIVE = Object.values(LAYOUTS).filter((l) => l !== GOLD_LAYOUT);
const block = (char: string, size: number, glyphVersion = "test"): GlyphSnapshot =>
  ({ char, size: 16, fontId: "test", glyphVersion, width: size, height: size, data: Array(size * size).fill(1) });

/** The letter on the sixteen-cell grid. Without a DOM there is no pixel
 *  font, so a full 11 × 11 block stands in for every character. */
async function show(layout: (typeof FIVE)[number], mode?: "scroll") {
  const cfg = worldConfig(letterShow("16:9", false, layout));
  cfg.typography.matrixSize = 16;
  if (mode) cfg.playback.mode = mode;
  const engine = new CityLightEngineImpl(undefined, true);
  engine.glyphs = new Map([..."我想你了"].map((c) => [c, block(c, 11, cfg.glyphVersion)]));
  await engine.load(cfg);
  const { pane } = scriptFrom(engine);
  return { engine, pane, world: strokeWorld(engine.city!, engine.units, pane) };
}

describe("one-window strokes in the five cities", () => {
  it("covers five cities", () => expect(FIVE).toHaveLength(5));

  it.each(FIVE)("%s: builds every written window, wider and level, inside its tower", async (layout) => {
    const { engine, world } = await show(layout);
    try {
      const plain = buildWorld(engine.city!), lit = engine.units.flatMap((u) => u.map.placements.filter((p) => p.brightness > 0));
      expect(lit).toHaveLength(4 * 121);
      const tops = new Map<number, number>();
      for (const p of lit) {
        const key = `${p.buildingId}:${p.row}:${p.col}`, r = paneRect(world, key)!, was = paneRect(plain, key)!;
        const f = world.facades.get(p.buildingId)!, b = engine.city!.buildings.find((t) => t.id === p.buildingId)!;
        expect(world.indices.has(key)).toBe(true);
        expect((r.y0 + r.y1) / 2).toBeCloseTo((was.y0 + was.y1) / 2, 6);
        expect((r.x1 - r.x0) / (was.x1 - was.x0)).toBeGreaterThan(1.4);
        expect(r.x0).toBeGreaterThan(f.left + 2);
        expect(r.x1).toBeLessThan(f.left + b.width * world.scale - 2);
        // Dark wall stays between neighbours.
        expect(f.pitchX - (r.x1 - r.x0)).toBeCloseTo(f.pitchX * (1 - paneShare.x), 6);
        tops.set(Math.round(r.y1 * 100), 1);
      }
      expect(tops.size).toBe(11);
    } finally { engine.destroy(); }
  });

  it.each(FIVE)("%s: changes nothing but the message towers' windows", async (layout) => {
    const { engine, world } = await show(layout);
    try {
      const plain = buildWorld(engine.city!);
      expect(world.instances.length).toBe(plain.instances.length);
      const starts = new Set<number>();
      for (let i = 0; i < plain.instances.length; i += stride) {
        const a = plain.instances.subarray(i, i + stride), b = world.instances.subarray(i, i + stride);
        if (a[3] === 1 || a[3] === 2) {
          expect(b.slice(0, 8)).toEqual(a.slice(0, 8));
          if (a[3] === 2) expect(b.slice(8, 15)).toEqual(a.slice(8, 15));
          starts.add(b[15]!);
        } else expect(b).toEqual(a);
      }
      // The shader computes an address from these; the timeline uses the map.
      for (const [id, f] of world.facades) {
        const own = [...world.indices].filter(([k]) => k.startsWith(`${id}:`) && !world.standIns!.has(k)).map(([, v]) => v);
        expect(own).toHaveLength(f.cols * f.rows);
        expect(starts.has(Math.min(...own))).toBe(true);
        expect(Math.max(...own) - Math.min(...own)).toBe(own.length - 1);
      }
      expect({ ...world, instances: 0, indices: 0, facades: 0, skin: 0, standIns: 0 }).toEqual({ ...plain, instances: 0, indices: 0, facades: 0, skin: 0, standIns: 0 });
    } finally { engine.destroy(); }
  });

  it.each(FIVE)("%s: keeps the city's own framing, with the text inside every frame", async (layout) => {
    const { engine, world, pane } = await show(layout);
    try {
      const track = createTrack(world, scriptFrom(engine)), plain = createTrack(buildWorld(engine.city!), scriptFrom(engine));
      for (const aspect of Object.values(ASPECTS)) {
        const b = track.extent(aspect)!;
        expect(Math.min(b.top, b.left, 1 - b.right, 1 - b.bottom)).toBeGreaterThan(0);
        expect(track.poseAt(aspect, 17000).shift).toBeCloseTo(plain.poseAt(aspect, 17000).shift, 1);
      }
      expect(track.focus).not.toBeNull();
      expect(world.indices.has(pane!)).toBe(true);
    } finally { engine.destroy(); }
  });

  it("keeps every column for a moving line", async () => {
    const { engine, world } = await show(FIVE[0]!, "scroll");
    try {
      expect(widening(engine.city!, engine.units)).toBe(1);
      for (const b of engine.city!.buildings.filter((t) => t.isDisplay)) expect(world.facades.get(b.id)!.cols).toBe(b.windowCols);
    } finally { engine.destroy(); }
  });

  it("opens on a stand-in when its window was left out", async () => {
    const { engine } = await show(FIVE[0]!);
    try {
      const b = engine.city!.buildings.find((t) => t.isDisplay)!, missing = `${b.id}:2:${b.windowCols - 1}`;
      const world = strokeWorld(engine.city!, engine.units, missing), shown = world.standIns!.get(missing)!;
      expect(world.indices.get(missing)).toBe(world.indices.get(shown));
      expect(paneRect(world, missing)).toEqual(paneRect(world, shown));
    } finally { engine.destroy(); }
  });

  it("cuts its changes into a copy of the shared facade shader", () => {
    expect(solidFS).not.toContain("written(");
    expect(strokesFS).toContain("float written(vec2 id)");
    expect(strokesFS.length).toBeGreaterThan(solidFS.length);
  });

  it("draws what the face lacks at the size of a Han character", () => {
    const s = block("🌙", 16);
    s.data = s.data.map((_, i) => (i % 16 >= 4 && i % 16 < 12 && i >= 48 && i < 48 + 8 * 16 ? 1 : 0));
    const m = fitted(s);
    expect([m.length, m[0]!.length]).toEqual([11, 11]);
    expect(Math.min(...m.flat())).toBeCloseTo(1);
  });
});

describe("pixel font slices", () => {
  const dir = "assets/fonts/pixel", slices = parseSliceTable(PIXEL_FONT_SLICES, PIXEL_FONT_FILE);
  it("ships every listed file, each small, with its licence", () => {
    expect(readdirSync(dir).sort()).toEqual([...slices.map((s) => s.file), "LICENSE.txt"].sort());
    for (const s of slices) if (s.file.startsWith("h")) expect(statSync(`${dir}/${s.file}`).size).toBeLessThan(40_000);
    expect(existsSync(`${dir}/LICENSE.txt`)).toBe(true);
    expect(readFileSync(`${dir}/LICENSE.txt`, "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
  });
  it("puts each Han character in exactly one slice", () => {
    const all = slices.filter((s) => s.file.startsWith("h")).flatMap((s) => s.ranges).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < all.length; i++) expect(all[i]![0]).toBeGreaterThan(all[i - 1]![1]);
    const covered = unionRanges(slices);
    for (const c of "我想你了北京今天下雪了。突然起那年冬圣诞快乐！♡") expect(rangesContain(covered, c.codePointAt(0)!), c).toBe(true);
  });
});
