import { describe, expect, it } from "vitest";
import { letterShow } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { WINTER_LAYOUT } from "../../src/engine/city/city";
import type { GlyphSnapshot } from "../../src/engine/glyph/glyph";
import { scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";
import { buildWinter, type WinterWorld } from "../../src/engine/renderer/world/winter/build";
import { BASE, BRANCH, HOUSE } from "../../src/engine/renderer/world/winter/town";
import { snowbound } from "../../src/engine/renderer/world/winter/kit";
import { solidFS, sky } from "../../src/engine/renderer/world/shaders";

const block = (char: string, glyphVersion: string): GlyphSnapshot =>
  ({ char, size: 16, fontId: "test", glyphVersion, width: 11, height: 11, data: Array(121).fill(1) });

/** The letter on the sixteen-cell grid, with full blocks for characters. */
async function show(mode?: "scroll", aspect: "16:9" | "9:16" | "1:1" | "4:5" = "16:9") {
  const cfg = worldConfig(letterShow(aspect, false, WINTER_LAYOUT));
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

  it("gives the houses the lights of the authored side buildings", async () => {
    const { engine, world } = await show();
    try {
      const houses = kinds(world, HOUSE), sides = engine.city!.buildings.filter((b) => !b.isDisplay && world.facades.has(b.id));
      expect(sides.length).toBeGreaterThan(5);
      // cells.w and pane.zw: rows, columns and first address of the rooms.
      const read = new Set(houses.map((h) => [h[7], h[14], h[15]].join()));
      expect(read).toEqual(new Set(sides.map((b) => {
        const f = world.facades.get(b.id)!;
        return [f.rows, f.cols, world.indices.get(`${b.id}:0:0`)].join();
      })));
      expect((world as WinterWorld).flues).toHaveLength(9);
    } finally { engine.destroy(); }
  });

  it.each([[undefined, "16:9"], ["scroll", "16:9"], [undefined, "9:16"], [undefined, "1:1"], [undefined, "4:5"]] as const)("keeps trees, lamps and the train off the writing (%s, %s)", async (mode, aspect) => {
    const { engine, world } = await show(mode, aspect);
    try {
      // camera.ts: the eye is 120 up and 1160 away; project onto the towers.
      const onto = (v: number, z: number, eye: number) => eye + (v - eye) * (1160 - world.plane) / (1160 - z);
      const rects = [...textPanes(engine.city!, engine.units)].map((key) => paneRect(world, key)!);
      const x0 = Math.min(...rects.map((r) => r.x0)), x1 = Math.max(...rects.map((r) => r.x1)), y0 = Math.min(...rects.map((r) => r.y0));
      let limbs = 0, highest = 0;
      for (let i = world.shoreStart * stride; i < world.instances.length; i += stride) {
        const [x, y, z, kind, w, h, d, , a, b] = world.instances.subarray(i, i + stride) as unknown as number[] as [number, number, number, number, number, number, number, number, number, number];
        const front = z + d / 2, limb = kind === BRANCH;
        if (front < world.plane + 3) continue;
        const near = limb ? z : front, left = limb ? x + Math.min(0, a * w) - 1 : x - w / 2, right = limb ? x + Math.max(0, a * w) + 1 : x + w / 2;
        if (onto(right, near, world.cx) < x0 || onto(left, near, world.cx) > x1) continue;
        if (limb) limbs++;
        highest = Math.max(highest, onto(limb ? y + Math.max(0, b * w) + 1 : y + h / 2, near, 120));
      }
      expect(limbs, "trees stand in front of the towers").toBeGreaterThan(200);
      expect(highest).toBeLessThan(y0);
    } finally { engine.destroy(); }
  });

  it.each([[undefined, "16:9"], ["scroll", "16:9"], [undefined, "9:16"]] as const)("lights no other window on the floors of the writing (%s, %s)", async (mode, aspect) => {
    const { engine, world } = await show(mode, aspect);
    try {
      const [low, high] = (world as WinterWorld).script as unknown as [number, number];
      const written = textPanes(engine.city!, engine.units), floor = world.facades.get([...written][0]!.split(":")[0]!)!.pitchY;
      const rects = [...written].map((key) => paneRect(world, key)!);
      // One more floor above and below: a lamp there would still read as a dot.
      expect(low).toBeCloseTo(Math.min(...rects.map((r) => r.y0)) - floor, 2);
      expect(high).toBeCloseTo(Math.max(...rects.map((r) => r.y1)) + floor, 2);
      expect(snowbound.shaders.solidFS).toMatch(/uniform vec2 script;/);
      // A letter that writes nothing on the towers leaves them their homes.
      const [from, to] = buildWinter(engine.city!).script;
      expect(from).toBeGreaterThan(to!);
    } finally { engine.destroy(); }
  });

  it("draws every material in the program that has it", async () => {
    const { engine, world } = await show();
    try {
      const { solidFS: towers, shoreFS: town } = snowbound.shaders, plain = buildWorld(engine.city!);
      expect(town).toContain("#define TOWN");
      // Only the town cuts outlines, so the windows keep their early depth test.
      expect(towers.replace(/#ifdef (TOWN|SHORE)[^]*?#(else|endif)/g, "")).not.toContain("discard");
      const batches = [[...Array(world.shoreStart).keys()], Array.from({ length: world.instances.length / stride - world.shoreStart }, (_, i) => i + world.shoreStart)];
      const [own, around] = batches.map((b) => new Set(b.map((i) => world.instances[i * stride + 3]!)));
      expect([...own!].filter((k) => k > 63 || k === 2)).toEqual([]);
      // Kinds of the shared shader that the town still uses, and its own.
      for (const kind of around!) expect(town, `kind ${kind}`).toMatch(new RegExp(`kind==${kind}\\b`));
      expect(around).toContain(11);
      expect(around).not.toContain(50);
      // A value above zero picks the new slate and snow; nothing else has one.
      for (const kind of [13, 14]) {
        for (const b of kinds(plain, kind)) expect(b[7]).toBe(0);
        for (const b of kinds(world, kind)) expect(b[7]).toBeGreaterThan(0);
      }
      expect(world.instances.length / stride).toBeLessThan(9000);
    } finally { engine.destroy(); }
  });

  it("cuts its materials into copies of the shared shaders", () => {
    for (const s of [solidFS, sky]) for (const own of ["stretcher", "flues"]) expect(s).not.toContain(own);
    expect(snowbound.shaders.solidFS).toContain("stretcher");
    expect(snowbound.shaders.sky).toContain("flues");
    // Limbs are turned by the vertex stage; lamps stand where town.ts puts them.
    expect(snowbound.shaders.solidVS).toContain("kind==66");
    for (const s of [snowbound.shaders.solidFS, snowbound.shaders.shoreFS, snowbound.shaders.finish]) expect(s).toContain("x-649.0");
  });
});
