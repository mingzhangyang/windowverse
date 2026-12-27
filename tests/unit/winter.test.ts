import { describe, expect, it } from "vitest";
import { letterShow } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { WINTER_LAYOUT } from "../../src/engine/city/city";
import type { GlyphSnapshot } from "../../src/engine/glyph/glyph";
import { scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";
import { BASE, buildWinter, type WinterWorld } from "../../src/engine/renderer/world/winter/build";
import { snowbound } from "../../src/engine/renderer/world/winter/kit";
import { solidFS, sky } from "../../src/engine/renderer/world/shaders";

const block = (char: string, glyphVersion: string): GlyphSnapshot =>
  ({ char, size: 16, fontId: "test", glyphVersion, width: 11, height: 11, data: Array(121).fill(1) });

/** The letter on the sixteen-cell grid, with full blocks for characters. */
async function show(mode?: "scroll") {
  const cfg = worldConfig(letterShow("16:9", false, WINTER_LAYOUT));
  cfg.typography.matrixSize = 16;
  if (mode) cfg.playback.mode = mode;
  const engine = new CityLightEngineImpl(undefined, true);
  engine.glyphs = new Map([..."我想你了"].map((c) => [c, block(c, cfg.glyphVersion)]));
  await engine.load(cfg);
  const { pane } = scriptFrom(engine);
  return { engine, pane, world: buildWinter(engine.city!, engine.units, pane) };
}
const kinds = (w: { instances: Float32Array }, kind: number) =>
  Array.from({ length: w.instances.length / stride }, (_, i) => w.instances.subarray(i * stride, (i + 1) * stride)).filter((b) => b[3] === kind);

describe("雪岸夜车 in brick and snow", () => {
  it.each([undefined, "scroll"] as const)("builds every window that writes, clear of the masonry (%s)", async (mode) => {
    const { engine, world } = await show(mode);
    try {
      const written = textPanes(engine.city!, engine.units);
      expect(written.size).toBeGreaterThan(400);
      const base = kinds(world, BASE), belt = Math.max(...base.map((b) => b[1]! + b[5]! / 2)) + 3;
      expect(base).toHaveLength(4);
      expect(world.focus, "the window the letter opens on").toBeGreaterThanOrEqual(0);
      for (const key of written) {
        expect(world.indices.has(key), key).toBe(true);
        const r = paneRect(world, key)!, f = world.facades.get(key.split(":")[0]!)!;
        expect(r.y0).toBeGreaterThan(belt);
        expect(r.y1).toBeLessThan(f.top - 3);
      }
    } finally { engine.destroy(); }
  });

  it("frames single characters in brick and keeps every column for a moving line", async () => {
    const still = await show(), moving = await show("scroll");
    try {
      for (const b of still.engine.city!.buildings.filter((t) => t.isDisplay)) expect(still.world.facades.get(b.id)!.cols).toBe(13);
      for (const b of moving.engine.city!.buildings.filter((t) => t.isDisplay)) expect(moving.world.facades.get(b.id)!.cols).toBe(b.windowCols);
    } finally { still.engine.destroy(); moving.engine.destroy(); }
  });

  it("gives the shader the addresses the timeline uses", async () => {
    const { engine, world, pane } = await show();
    try {
      const facades = kinds(world, 1), towers = engine.city!.buildings.filter((b) => b.isDisplay);
      towers.forEach((b, i) => {
        const f = world.facades.get(b.id)!, own = [...world.indices].filter(([k]) => k.startsWith(`${b.id}:`) && !world.standIns!.has(k));
        expect(own).toHaveLength(f.cols * f.rows);
        expect([facades[i]![7], facades[i]![14], facades[i]![15]]).toEqual([f.rows, f.cols, own[0]![1]]);
        const r = paneRect(world, own[0]![0])!;
        expect(f.left + facades[i]![8]!).toBeCloseTo(r.x0, 3);
        expect(f.top - facades[i]![9]!).toBeCloseTo(r.y1, 3);
      });
      expect(world.focus).toBe(world.indices.get(pane!));
    } finally { engine.destroy(); }
  });

  it("leaves the rest of the city and the shore as they are", async () => {
    const { engine, world } = await show();
    try {
      const plain = buildWorld(engine.city!), towers = engine.city!.buildings.filter((b) => b.isDisplay);
      const left = Math.min(...towers.map((b) => b.x)) * plain.scale - 8, right = Math.max(...towers.map((b) => b.x + b.width)) * plain.scale + 8;
      const others = (w: typeof plain) => Array.from({ length: w.shoreStart }, (_, i) => [...w.instances.subarray(i * stride, (i + 1) * stride - 1)]).filter((b) => b[0]! < left || b[0]! > right).map(String);
      expect(others(world)).toEqual(others(plain));
      expect([...world.instances.subarray(world.shoreStart * stride)]).toEqual([...plain.instances.subarray(plain.shoreStart * stride)]);
      expect((world as WinterWorld).flues).toHaveLength(9);
      // Unknown materials would fall through to the far towers' pattern.
      for (const kind of [60, 61, 62, 63]) expect(snowbound.shaders.solidFS).toContain(`kind==${kind}`);
      // A value above zero picks the new slate and snow; nothing else has one.
      for (const kind of [13, 14]) for (const b of kinds(plain, kind)) expect(b[7]).toBe(0);
    } finally { engine.destroy(); }
  });

  it("cuts its materials into copies of the shared shaders", () => {
    for (const s of [solidFS, sky]) for (const own of ["stretcher", "flues"]) expect(s).not.toContain(own);
    expect(snowbound.shaders.solidFS).toContain("stretcher");
    expect(snowbound.shaders.sky).toContain("flues");
  });
});
