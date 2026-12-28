import { expect, it } from "vitest";
import { ASPECTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { MOON_LAYOUT } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { dress, lakeside, PIXEL_MATRIX } from "../../src/engine/renderer/world/lakeside/kit";
import type { LakesideWorld } from "../../src/engine/renderer/world/lakeside/build";
import { ARCADE, BELFRY, BENCH, CHAPEL, FLOWERS, LANTERN, RAILING, RIVER, SALON, SLATE } from "../../src/engine/renderer/world/lakeside/parts";
import { createTrack, scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { nearBankZ, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";

async function show(aspect: AspectId, scroll = false, reduced = false) {
  const engine = new CityLightEngineImpl(undefined, true);
  const cfg = worldConfig(letterShow(aspect, reduced, MOON_LAYOUT));
  if (scroll) cfg.playback.mode = "scroll";
  cfg.typography.matrixSize = PIXEL_MATRIX;
  engine.glyphs = new Map([..."我想你了"].map(char => [char, {
    char, size: PIXEL_MATRIX, fontId: "test", glyphVersion: cfg.glyphVersion, width: 11, height: 11, data: Array(121).fill(1),
  }]));
  await engine.load(cfg);
  const script = scriptFrom(engine), world = dress(engine.city!, engine.units, script.pane) as LakesideWorld;
  const boxes = Array.from({ length: world.instances.length / stride }, (_, i) => world.instances.subarray(i * stride, i * stride + stride));
  return { engine, world, boxes, script };
}
/** Edges of a box as seen from the lake, and its nearest face. */
const face = (b: Float32Array) => ({ x0: b[0]! - b[4]! / 2, x1: b[0]! + b[4]! / 2, y0: b[1]! - b[5]! / 2, y1: b[1]! + b[5]! / 2, z: b[2]! + b[6]! / 2 });

it.each([false, true])("no stone stands before a written window, and every tower keeps its place (scroll %s)", async scroll => {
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
    // Windows in a wall, not dots on a display: more stone than opening, and
    // the same windows go on above the writing as far as the frieze.
    towers.forEach((b, i) => {
      const f = world.facades.get(b.id)!, box = solid[i]!, top = f.top - box[9]!;
      expect(f.paneW * f.paneH / (f.pitchX * f.pitchY)).toBeLessThan(.45);
      expect([box[10], box[11], box[12], box[13]].map(v => +v!.toFixed(4))).toEqual([f.pitchX, f.pitchY, f.paneW, f.paneH].map(v => +v.toFixed(4)));
      expect(f.top - top).toBeLessThan(2.2 * f.pitchY);
      expect(f.rows).toBeGreaterThanOrEqual(b.windowRows - 4);
      expect(world.hush).toBeGreaterThan(Math.max(...written.map(p => p.y1)) + 2 * f.pitchY);
    });
    for (const b of shore) {
      const f = face(b);
      if (f.z <= world.plane - 4 || f.z > world.plane + 40) continue;
      expect(written.some(p => p.x0 < f.x1 && p.x1 > f.x0 && p.y0 < f.y1 && p.y1 > f.y0), `kind ${b[3]} at ${b[0]}`).toBe(false);
    }
    // Sorted from the lake inwards, so what is hidden is never shaded.
    shore.slice(1).forEach((b, i) => expect(face(b).z).toBeLessThanOrEqual(face(shore[i]!).z + 1e-3));
    for (const k of [ARCADE, SALON, SLATE, BELFRY, CHAPEL, RAILING, LANTERN, BENCH, FLOWERS, RIVER]) expect(shore.some(b => b[3] === k), `kind ${k}`).toBe(true);
    expect(world.flues).toHaveLength(12);
    expect([...world.instances, ...world.flues, ...world.homes].every(Number.isFinite)).toBe(true);
  } finally { engine.destroy(); }
});

it("the window grids never discard: they alone write the marks of the letter", () => {
  expect(lakeside.shaders.solidFS).not.toContain("discard");
  expect(lakeside.shaders.shoreFS).toContain("discard");
});

it.each(Object.keys(ASPECTS) as AspectId[])("the terrace stays below the letter and the roofs stay in frame at %s", async aspect => {
  const { engine, world, boxes, script } = await show(aspect);
  try {
    const track = createTrack(world, script), cam = new Camera();
    const near = boxes.filter(b => b[2]! > nearBankZ - 10 && b[3] !== RIVER);
    expect(near.length).toBeGreaterThan(20);
    const bottom = Math.min(...[...script.text].map(k => paneRect(world, k)!.y0));
    const roof = Math.max(...boxes.filter(b => b[3] === SLATE).map(b => face(b).y1));
    for (let ms = engine.openingMs; ms < engine.durationMs - 4000; ms += 500) {
      track(cam, ASPECTS[aspect], ms);
      const line = cam.project(world.cx, bottom, world.plane, 1, 1)!;
      expect(cam.project(world.cx, roof, world.plane, 1, 1)!.y).toBeGreaterThan(0);
      for (const b of near) for (const z of [face(b).z, b[2]! - b[6]! / 2]) {
        // Paving runs on behind the camera: it has no picture there.
        const p = cam.project(world.cx, face(b).y1, z, 1, 1);
        if (p) expect(p.y).toBeGreaterThan(line.y);
      }
    }
    // The scarf on the bench hangs 21.5 units down from the rail, fringe and all:
    // above the seat's foot and inside the frame while the letter is read.
    const bench = boxes.find(b => b[3] === BENCH)!, rail = face(bench).y0 + 31.2;
    track(cam, ASPECTS[aspect], 17000);
    for (const [x, y] of [[-28, rail + 1.5], [-8, rail - 21.5]] as const) {
      const p = cam.project(bench[0]! + x, y, bench[2]!, 1, 1)!;
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(1);
    }
    expect(face(bench).y1).toBeGreaterThan(rail + 1.4);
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
