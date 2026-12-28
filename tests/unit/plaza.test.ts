import { expect, it } from "vitest";
import { ASPECTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { NEON_LAYOUT } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import type { PlazaWorld } from "../../src/engine/renderer/world/plaza/build";
import { dress, PIXEL_MATRIX, plaza } from "../../src/engine/renderer/world/plaza/kit";
import { BALCONY, BLOCK, CAR, DOUBLE, LAMP, LANTERN, LINE, PAVILION, RIVER, SHOPS, SIGN, STREAK, TREE, WALKER } from "../../src/engine/renderer/world/plaza/parts";
import { DRAWN } from "../../src/engine/renderer/world/plaza/square";
import { createTrack, scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";
import { getTheme } from "../../src/engine/themes/themes";

async function show(aspect: AspectId, scroll = false, reduced = false) {
  const engine = new CityLightEngineImpl(undefined, true);
  const cfg = worldConfig(letterShow(aspect, reduced, NEON_LAYOUT));
  if (scroll) cfg.playback.mode = "scroll";
  cfg.typography.matrixSize = PIXEL_MATRIX;
  engine.glyphs = new Map([..."我想你了"].map(char => [char, {
    char, size: PIXEL_MATRIX, fontId: "test", glyphVersion: cfg.glyphVersion, width: 11, height: 11, data: Array(121).fill(1),
  }]));
  await engine.load(cfg);
  const script = scriptFrom(engine), world = dress(engine.city!, engine.units, script.pane) as PlazaWorld;
  const boxes = Array.from({ length: world.instances.length / stride }, (_, i) => world.instances.subarray(i * stride, i * stride + stride));
  return { engine, world, boxes, script };
}
/** Edges of a box as seen from the square, and its nearest face. */
const face = (b: Float32Array) => ({ x0: b[0]! - b[4]! / 2, x1: b[0]! + b[4]! / 2, y0: b[1]! - b[5]! / 2, y1: b[1]! + b[5]! / 2, z: b[2]! + b[6]! / 2 });

it.each([false, true])("nothing stands before a written window, and every tower keeps its place (scroll %s)", async scroll => {
  const { engine, world, boxes, script } = await show("16:9", scroll);
  try {
    const city = engine.city!, towers = city.buildings.filter(b => b.isDisplay);
    const written = [...textPanes(city, engine.units)].map(key => {
      expect(world.indices.has(key), key).toBe(true);
      return paneRect(world, key)!;
    });
    expect(written.length).toBeGreaterThan(400);
    expect(world.focus).toBeGreaterThanOrEqual(0);
    expect(world.focus).toBe(world.indices.get(script.pane!));
    const solid = boxes.slice(0, world.shoreStart), shore = boxes.slice(world.shoreStart);
    expect(solid).toHaveLength(towers.length);
    expect(solid.every(b => b[3] === 1)).toBe(true);
    // The one-window grid keeps all its columns, and the blueprint's own when the text scrolls.
    for (const b of towers) expect(world.facades.get(b.id)!.cols).toBe(scroll ? b.windowCols : 15);
    // Windows in a wall, not dots on a display: more post and slab than glass,
    // a gap on every side, and the same windows from the shops to the coping.
    towers.forEach((b, i) => {
      const f = world.facades.get(b.id)!, box = solid[i]!;
      expect(f.paneW * f.paneH / (f.pitchX * f.pitchY)).toBeLessThan(.5);
      expect(f.paneW / f.pitchX).toBeLessThan(.65);
      expect(f.paneH / f.pitchY).toBeLessThan(.78);
      expect([box[10], box[11], box[12], box[13]].map(v => +v!.toFixed(4))).toEqual([f.pitchX, f.pitchY, f.paneW, f.paneH].map(v => +v.toFixed(4)));
      expect(box[9]!).toBeLessThan(1.2 * f.pitchY);
      expect(f.rows).toBeGreaterThanOrEqual(b.windowRows - 1);
      expect(world.hush).toBeGreaterThan(Math.max(...written.map(p => p.y1)) + 2 * f.pitchY);
    });
    for (const b of shore) {
      const f = face(b);
      if (f.z <= world.plane - 4 || f.z > world.plane + 40) continue;
      expect(written.some(p => p.x0 < f.x1 && p.x1 > f.x0 && p.y0 < f.y1 && p.y1 > f.y0), `kind ${b[3]} at ${b[0]}`).toBe(false);
    }
    // Neon signs hang on the outer blocks, at least three windows away from the writing.
    const left = Math.min(...written.map(p => p.x0)), right = Math.max(...written.map(p => p.x1)), pitch = world.facades.get(towers[0]!.id)!.pitchX;
    const signs = shore.filter(b => b[3] === SIGN).map(face);
    expect(signs.length).toBeGreaterThan(0);
    for (const s of signs) expect(Math.max(left - s.x1, s.x0 - right)).toBeGreaterThan(3 * pitch);
    // Sorted from the square inwards, so what is hidden is never shaded.
    shore.slice(1).forEach((b, i) => expect(face(b).z).toBeLessThanOrEqual(face(shore[i]!).z + 1e-3));
    for (const k of [BLOCK, SHOPS, BALCONY, PAVILION, LINE, LAMP, LANTERN, STREAK, TREE, CAR, WALKER, DOUBLE, RIVER]) expect(shore.some(b => b[3] === k), `kind ${k}`).toBe(true);
    // Everybody casts a double on the wet stone, and both walk at one pace.
    const pace = (kind: number) => shore.filter(b => b[3] === kind).map(b => [b[0], ...b.subarray(12)].join()).sort();
    expect(pace(DOUBLE)).toEqual(pace(WALKER));
    expect([...world.instances].every(Number.isFinite)).toBe(true);
  } finally { engine.destroy(); }
});

it("the window grids never discard: they alone write the marks of the letter", () => {
  expect(plaza.shaders.solidFS).not.toContain("discard");
  expect(plaza.shaders.shoreFS).toContain("discard");
});

it("only the theme's own ink is paled to daylight, a chosen one keeps its colour", () => {
  const linear = [1, 3, 5].map(i => (parseInt(getTheme("neon-future").textColor.slice(i, i + 2), 16) / 255) ** 2);
  const [, r, g, b] = plaza.shaders.solidFS.match(/distance\(ink\/max\(\.001,top\),vec3\(([\d.]+),([\d.]+),([\d.]+)\)\)/)!;
  [r, g, b].forEach((v, i) => expect(+v!).toBeCloseTo(linear[i]! / Math.max(...linear), 2));
});

it.each(Object.keys(ASPECTS) as AspectId[])("the square stays below the letter and the roofs stay in frame at %s", async aspect => {
  const { engine, world, boxes, script } = await show(aspect);
  try {
    const track = createTrack(world, script), cam = new Camera(), drawn = ASPECTS[aspect] > 1.4 ? 1 : DRAWN;
    const near = boxes.filter(b => b[2]! > world.plane + 15 && b[3] !== RIVER);
    expect(near.length).toBeGreaterThan(80);
    const letter = [...script.text].map(k => paneRect(world, k)!), bottom = Math.min(...letter.map(p => p.y0));
    const roof = Math.max(...boxes.filter(b => b[3] === PAVILION && Math.abs(b[0]! - world.cx) < 250).map(b => face(b).y1));
    for (let ms = engine.openingMs; ms < engine.durationMs - 4000; ms += 500) {
      track(cam, ASPECTS[aspect], ms);
      const line = cam.project(world.cx, bottom, world.plane, 1, 1)!;
      expect(cam.project(world.cx, roof, world.plane, 1, 1)!.y).toBeGreaterThan(0);
      for (const b of near) for (const z of [face(b).z, b[2]! - b[6]! / 2]) {
        const p = cam.project(world.cx, face(b).y1, z, 1, 1);
        if (p) expect(p.y).toBeGreaterThan(line.y);
      }
    }
    // The lanterns lead across the square beside the writing's reflection, in every frame shape.
    track(cam, ASPECTS[aspect], 17000);
    const from = cam.project(Math.min(...letter.map(p => p.x0)), bottom, world.plane, 1, 1)!.x, to = cam.project(Math.max(...letter.map(p => p.x1)), bottom, world.plane, 1, 1)!.x;
    const lights = boxes.filter(b => b[3] === LANTERN);
    expect(lights.every(b => b[15] === 1)).toBe(true);
    let seen = 0;
    for (const b of lights) {
      const x = world.cx + (b[0]! - world.cx) * drawn, a = cam.project(x - 3, 5, b[2]!, 1, 1)!, c = cam.project(x + 3, 5, b[2]!, 1, 1)!;
      expect(c.x < from || a.x > to, `lantern at ${b[2]}`).toBe(true);
      if (a.x > 0 && c.x < 1 && a.y < 1) seen++;
    }
    expect(seen).toBeGreaterThanOrEqual(7);
  } finally { engine.destroy(); }
});

it("reduced motion holds the camera still", async () => {
  const { engine, world, script } = await show("16:9", false, true);
  try {
    const track = createTrack(world, script);
    expect(script.reduced).toBe(true);
    expect(track.poseAt(16 / 9, 17000)).toEqual(track.poseAt(16 / 9, 0));
  } finally { engine.destroy(); }
});
