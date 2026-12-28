import { expect, it } from "vitest";
import { ASPECTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { HARBOR_LAYOUT } from "../../src/engine/city/city";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { beaconDirection } from "../../src/engine/renderer/world/harbor";
import { dress, PIXEL_MATRIX, port } from "../../src/engine/renderer/world/port/kit";
import { BAY, CASTING, HULL, ROCK, STAY } from "../../src/engine/renderer/world/port/parts";
import { createTrack, scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";

async function show(aspect: AspectId, scroll = false, reduced = false) {
  const engine = new CityLightEngineImpl(undefined, true);
  const cfg = worldConfig(letterShow(aspect, reduced, HARBOR_LAYOUT));
  if (scroll) cfg.playback.mode = "scroll";
  cfg.typography.matrixSize = PIXEL_MATRIX;
  engine.glyphs = new Map([..."我想你了"].map(char => [char, {
    char, size: PIXEL_MATRIX, fontId: "test", glyphVersion: cfg.glyphVersion, width: 11, height: 11, data: Array(121).fill(1),
  }]));
  await engine.load(cfg);
  const script = scriptFrom(engine), world = dress(engine.city!, engine.units, script.pane);
  const boxes = Array.from({ length: world.instances.length / stride }, (_, i) => world.instances.subarray(i * stride, i * stride + stride));
  return { engine, world, boxes, script };
}

it.each([false, true])("the port keeps its lantern, roof heights, opening pane and writing clear of the loading bays (scroll %s)", async scroll => {
  const { engine, world, boxes, script } = await show("16:9", scroll);
  try {
    const city = engine.city!, plain = buildWorld(city);
    expect(world.beacon).toEqual(plain.beacon);
    expect(world.textTop).toBe(plain.textTop);
    expect(world.focus).toBeGreaterThanOrEqual(0);
    expect(world.focus).toBe(world.indices.get(script.pane!));
    const bays = boxes.filter(b => b[3] === BAY && b[7] === 2);
    const written = [...textPanes(city, engine.units)];
    expect(written.length).toBeGreaterThan(400);
    if (!scroll) expect(bays).toHaveLength(4);
    const top = Math.max(0, ...bays.map(b => b[1]! + b[5]! / 2));
    for (const key of written) {
      expect(world.indices.has(key), key).toBe(true);
      expect(paneRect(world, key)!.y0).toBeGreaterThan(top);
    }
    for (const b of city.buildings.filter(b => b.isDisplay)) {
      expect(world.facades.get(b.id)!.cols).toBe(scroll ? b.windowCols : 13);
    }
    const shore = boxes.slice(world.shoreStart);
    expect(boxes.slice(0, world.shoreStart).every(b => b[3] === 1 || b[3] === 2)).toBe(true);
    // The plating is watertight: every frame starts at the height and width
    // where its neighbour ends.
    const frames = shore.filter(b => b[3] === HULL && b[7]! < 2);
    expect(frames.length).toBeGreaterThan(8);
    frames.slice(1).forEach((b, i) => {
      const a = frames[i]!, top = (f: Float32Array, side: number) => f[1]! + f[5]! / 2 + f[8 + side]!;
      expect(b[0]! - b[4]! / 2).toBeCloseTo(a[0]! + a[4]! / 2, 3);
      expect(top(b, 0)).toBeCloseTo(top(a, 1), 3);
      expect(b[10]).toBe(a[11]);
    });
    // Boulders leave the keeper's door in sight.
    for (const b of shore.filter(b => b[3] === ROCK && Math.abs(b[0]! - world.beacon!.x) < 9)) {
      expect(b[1]! + b[5]! / 2).toBeLessThan(9);
    }
    for (const k of [ROCK, STAY, CASTING, 20, 24, 11]) expect(shore.some(b => b[3] === k)).toBe(true);
    expect(port.shaders.solidFS).not.toContain("discard");
    expect(world.instances.every(Number.isFinite)).toBe(true);
  } finally { engine.destroy(); }
});

it.each(Object.keys(ASPECTS) as AspectId[])("the trawler clears the letter and the beacon stays in frame at %s", async aspect => {
  const { engine, world, boxes, script } = await show(aspect);
  try {
    const track = createTrack(world, script), cam = new Camera(), lens = world.beacon!;
    const boat = boxes.slice(world.shoreStart).filter(b => b[12] === 1);
    expect(boat.some(b => b[3] === HULL)).toBe(true);
    const bottom = Math.min(...[...script.text].map(k => paneRect(world, k)!.y0));
    for (let ms = engine.openingMs; ms < engine.durationMs - 4000; ms += 500) {
      track(cam, ASPECTS[aspect], ms);
      const p = cam.project(lens.x, lens.y, lens.z, 1, 1)!;
      expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0);
      const line = cam.project(world.cx, bottom, world.plane, 1, 1)!;
      for (const b of boat) {
        const lift = b[3] === HULL ? Math.max(b[8]!, b[9]!) : 0;
        const half = b[3] === STAY ? .5 * Math.abs(b[4]! * b[9]!) : .5 * b[5]! + lift;
        const highest = b[1]! + half + 1; // includes the maximum heave
        expect(cam.project(b[0]!, highest, b[2]! - b[6]! / 2, 1, 1)!.y).toBeGreaterThan(line.y);
      }
    }
  } finally { engine.destroy(); }
});

it("reduced motion holds both the lens and the beam still", async () => {
  const { engine, world, script } = await show("16:9", false, true);
  try {
    const track = createTrack(world, script);
    expect(script.reduced).toBe(true);
    expect(track.poseAt(16 / 9, 17000)).toEqual(track.poseAt(16 / 9, 0));
    expect(beaconDirection(17000, true)).toEqual(beaconDirection(0, true));
  } finally { engine.destroy(); }
});
