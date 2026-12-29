import { expect, it } from "vitest";
import { ASPECTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { NOIR_LAYOUT } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { HULL, type StillWorld } from "../../src/engine/renderer/world/still/build";
import { dress, mooring, PIXEL_MATRIX, still } from "../../src/engine/renderer/world/still/kit";
import { BOAT, BRANCH, CONCRETE, RIVER, SHAFT, TWIN } from "../../src/engine/renderer/world/still/parts";
import { createTrack, scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { paneRect, stride, waterY, worldConfig } from "../../src/engine/renderer/world/world";

async function show(aspect: AspectId, scroll = false, reduced = false) {
  const engine = new CityLightEngineImpl(undefined, true);
  const cfg = worldConfig(letterShow(aspect, reduced, NOIR_LAYOUT));
  if (scroll) cfg.playback.mode = "scroll";
  cfg.typography.matrixSize = PIXEL_MATRIX;
  engine.glyphs = new Map([..."我想你了"].map(char => [char, {
    char, size: PIXEL_MATRIX, fontId: "test", glyphVersion: cfg.glyphVersion, width: 11, height: 11, data: Array(121).fill(1),
  }]));
  await engine.load(cfg);
  const script = scriptFrom(engine), world = dress(engine.city!, engine.units, script.pane) as StillWorld;
  const boxes = Array.from({ length: world.instances.length / stride }, (_, i) => world.instances.subarray(i * stride, i * stride + stride));
  return { engine, world, boxes, script };
}
const kind = (b: Float32Array) => Math.floor(b[3]!);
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
    expect(solid.map(kind)).toEqual([...towers.map(() => 1), ...towers.map(() => TWIN + 1)]);
    towers.forEach((b, i) => {
      const f = world.facades.get(b.id)!, box = solid[i]!, r = face(box);
      expect(f.cols).toBe(scroll ? b.windowCols : 15);
      // An opening in a wall, not a dot on a display: more concrete than glass.
      expect(f.paneW * f.paneH / (f.pitchX * f.pitchY)).toBeLessThan(.36);
      expect([box[10], box[11], box[12], box[13]].map(v => +v!.toFixed(4))).toEqual([f.pitchX, f.pitchY, f.paneW, f.paneH].map(v => +v.toFixed(4)));
      // The wall reaches the water, and has room for all the windows it is given.
      expect(r.y0).toBeCloseTo(waterY, 3);
      expect(r.y1).toBeCloseTo(f.top, 3);
      expect(f.oy + (box[7]! - 1) * f.pitchY + f.paneH).toBeLessThan(f.top - waterY - 20);
      expect(f.rows).toBeGreaterThanOrEqual(b.windowRows - 2);
    });
    // Between the camera and the wall there is the water, and what lies low on it.
    const lowest = Math.min(...written.map(p => p.y0));
    for (const b of shore) {
      if (kind(b) >= TWIN || kind(b) === RIVER || kind(b) === BOAT || kind(b) === BRANCH) continue;
      const f = face(b);
      if (f.z > world.plane) expect(f.y1 < lowest || !written.some(p => p.x0 < f.x1 && p.x1 > f.x0), `kind ${b[3]} at ${b[0]}`).toBe(true);
    }
    const right = Math.max(...written.map(p => p.x1));
    for (const b of shore) if (kind(b) === BRANCH) expect(Math.min(b[0]!, b[0]! + b[4]!)).toBeGreaterThan(right + 20);
    expect([...world.instances].every(Number.isFinite)).toBe(true);
  } finally { engine.destroy(); }
});

it("everything above the water has one double in it, and the nearer one lies on top", async () => {
  const { engine, world, boxes } = await show("16:9");
  try {
    const solid = boxes.slice(0, world.shoreStart), shore = boxes.slice(world.shoreStart);
    const lake = shore.pop()!;
    expect(kind(lake)).toBe(RIVER);
    expect(face(lake).y1).toBeCloseTo(waterY, 3);
    for (const part of [solid, shore]) {
      const things = part.slice(0, part.length / 2), doubles = part.slice(part.length / 2);
      expect(doubles).toHaveLength(things.length);
      things.forEach((b, i) => {
        const d = doubles[i]!;
        expect(kind(d)).toBe(b[3]! + TWIN);
        expect([...d.subarray(0, 3), ...d.subarray(4)]).toEqual([...b.subarray(0, 3), ...b.subarray(4)]);
      });
    }
    const things = shore.slice(0, shore.length / 2), doubles = shore.slice(shore.length / 2);
    for (const k of [CONCRETE, SHAFT, BRANCH, BOAT]) expect(things.some(b => b[3] === k), `kind ${k}`).toBe(true);
    // Sorted from the camera away, so what is hidden is never shaded; the boat first.
    expect(things[0]![3]).toBe(BOAT);
    expect(things.filter(b => b[3] === BOAT || b[3] === SHAFT)).toHaveLength(2);
    things.slice(2).forEach((b, i) => expect(face(b).z).toBeLessThanOrEqual(face(things[i + 1]!).z + 1e-3));
    // The order of the doubles is in the fraction of their kind: never outside 0–1, never equal.
    const rank = doubles.map(b => b[3]! - kind(b));
    rank.forEach(r => { expect(r).toBeGreaterThan(0); expect(r).toBeLessThan(1); });
    rank.slice(1).forEach((r, i) => expect(r).toBeLessThan(rank[i]!));
  } finally { engine.destroy(); }
});

it("the tree is one tree: every limb grows out of another, thinner the further out", async () => {
  const { engine, boxes } = await show("16:9");
  try {
    const limbs = boxes.filter(b => b[3] === BRANCH), at = (x: number, y: number, z: number) => [x, y, z].map(v => v.toFixed(1)).join();
    const ends = new Map(limbs.map(b => [at(b[0]! + b[4]!, b[1]! + b[5]!, b[2]! + b[6]!), b]));
    expect(limbs.length).toBeGreaterThan(200);
    expect(limbs.length).toBeLessThan(900);
    const roots = limbs.filter(b => {
      expect(b[8]!).toBeLessThanOrEqual(b[7]!);
      const from = ends.get(at(b[0]!, b[1]!, b[2]!));
      if (from) expect(b[7]!).toBeLessThanOrEqual(from[8]! + 1e-4);
      return !from;
    });
    expect(roots).toHaveLength(1);
  } finally { engine.destroy(); }
});

it("the window grids never discard: they alone write the marks of the letter", () => {
  expect(still.shaders.solidFS).not.toContain("discard");
  expect(still.shaders.shoreFS).toContain("discard");
});

it.each(Object.keys(ASPECTS) as AspectId[])("the lone window and the paper boat are in frame and clear of the letter at %s", async aspect => {
  const { engine, world, boxes, script } = await show(aspect);
  try {
    const track = createTrack(world, script), cam = new Camera(), ratio = ASPECTS[aspect], wide = ratio > 1.24;
    const letter = [...script.text].map(k => paneRect(world, k)!), shaft = boxes.find(b => b[3] === SHAFT)!;
    const [dx, dz] = wide ? [0, 0] : [shaft[14]!, shaft[15]!], [vx, vy, vz] = world.vigil;
    // In a narrow frame the window sits higher in the shaft, over the roofs.
    const y = wide ? vy : face(shaft).y1 - shaft[12]!;
    const [bx, bz] = mooring(world, ratio);
    track(cam, ratio, 17000);
    const lamp = cam.project(vx + dx, y, vz + dz, 1, 1)!;
    const roof = cam.project(world.cx, world.textTop, world.plane, 1, 1)!.y;
    const from = cam.project(Math.min(...letter.map(p => p.x0)), 100, world.plane, 1, 1)!.x;
    expect(lamp.x).toBeGreaterThan(.04);
    expect(lamp.y).toBeGreaterThan(.04);
    if (wide) expect(lamp.x).toBeLessThan(from - .05); else { expect(lamp.y).toBeLessThan(roof - .01); expect(lamp.x).toBeLessThan(.96); }
    // The whole boat, its double included, in the picture and beside or below the letter's double.
    const a = cam.project(bx - HULL.w / 2, waterY + HULL.h, bz, 1, 1)!, c = cam.project(bx + HULL.w / 2, waterY - HULL.h, bz, 1, 1)!;
    expect(Math.min(a.x, a.y, 1 - c.x)).toBeGreaterThan(0);
    expect(cam.project(bx, waterY - 6, bz, 1, 1)!.y).toBeLessThan(1);
    const end = cam.project(world.cx, 2 * waterY - Math.max(...letter.map(p => p.y1)), world.plane, 1, 1)!.y;
    expect(c.x < from || a.y > end - .005, "boat over the letter's reflection").toBe(true);
    // It floats on open water, well before the houses.
    expect(bz).toBeGreaterThan(world.plane + 200);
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
