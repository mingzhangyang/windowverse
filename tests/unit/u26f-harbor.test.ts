import { expect, it } from "vitest";
import { ASPECTS, canvasSize, LAYOUTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { BLUEPRINTS } from "../../src/engine/city/blueprints";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { beaconDirection } from "../../src/engine/renderer/world/harbor";
import { slidePage } from "../../src/engine/renderer/world/slide";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { buildWorld, worldConfig } from "../../src/engine/renderer/world/world";

it("the beacon turns right then left every eight seconds and parks pointing left", () => {
  expect(beaconDirection(2000)[0]).toBeCloseTo(1);
  expect(beaconDirection(6000)[0]).toBeCloseTo(-1);
  for (const ms of [0, 1217, 8723, 73000]) {
    const [x, z] = beaconDirection(ms);
    expect(Math.hypot(x, z)).toBeCloseTo(1);
    expect(beaconDirection(ms + 8000)[0]).toBeCloseTo(x);
    expect(beaconDirection(ms + 8000)[1]).toBeCloseTo(z);
    expect(beaconDirection(ms, true)[0]).toBeCloseTo(-1);
  }
});

it.each(Object.keys(ASPECTS) as AspectId[])("harbor %s keeps the lens and letter in frame", async aspect => {
  const player = new CityLightEngineImpl(undefined, true);
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    const cfg = letterShow(aspect, false, LAYOUTS.harbor);
    await player.load(cfg);
    await engine.load(worldConfig(cfg), player.schedule!);
    const world = buildWorld(engine.city!);
    expect(world.instances.every(Number.isFinite)).toBe(true);
    const { x, y, z } = world.beacon!;
    const tower = engine.city!.buildings.find(b => b.harborRoof?.kind === "lighthouse")!;
    const tip = tower.height + tower.harborRoof!.rise;
    expect(y).toBeCloseTo(tower.height + tower.harborRoof!.rise * .78);
    expect(x).toBeGreaterThan(world.textRight);
    expect(y).toBeGreaterThan(world.textTop);
    const cam = new Camera();
    const [w, h] = canvasSize(aspect);
    const check = (px: number, py: number, pz: number) => {
      const point = cam.project(px, py, pz, w, h)!;
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(w);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(h);
    };
    cam.move(world, w / h, "fixed", 4000);
    check(x + 32, y, z);
    check(x, tip, z);
    const track = createTrack(world, scriptFrom(engine, BLUEPRINTS[LAYOUTS.harbor]));
    expect(track.envelope.length).toBeGreaterThan(0);
    expect(engine.schedule!.segments.map(s => s.text)).toEqual(player.schedule!.segments.map(s => s.text));
    for (const segment of engine.schedule!.segments) {
      const start = engine.openingMs + segment.startMs;
      const hold = start + segment.enterMs;
      if (w < h) {
        expect(engine.frameAt(hold, slidePage)).toEqual(engine.frameAt(hold));
        expect(engine.frameAt(start + segment.enterMs / 2, slidePage).frame.lit.size).toBeGreaterThan(0);
      }
      for (let ms = hold; ms < engine.openingMs + segment.endMs - segment.exitMs; ms += 250) {
        track(cam, w / h, ms);
        check(x + 32, y, z);
        check(x, tip, z);
        for (const corner of track.envelope) check(...corner);
      }
    }
  } finally { engine.destroy(); player.destroy(); }
});
