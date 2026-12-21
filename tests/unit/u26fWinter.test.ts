import { expect, it } from "vitest";
import { ASPECTS, canvasSize, LAYOUTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { BLUEPRINTS } from "../../src/engine/city/blueprints";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { slidePage } from "../../src/engine/renderer/world/slide";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { trainOffset } from "../../src/engine/renderer/world/train";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";

it("the night train can seek in either direction and parks under reduced motion", () => {
  const x = (ms: number, reduced = false) => trainOffset(ms, reduced, 960);
  const first = x(1234);
  expect(x(1734)).toBeGreaterThan(first);
  expect(x(1234)).toBe(first);
  expect(x(0, true)).toBe(x(60000, true));
});

it.each(Object.keys(ASPECTS) as AspectId[])("winter %s keeps every settled page above the moving train", async aspect => {
  const player = new CityLightEngineImpl(undefined, true);
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    const cfg = letterShow(aspect, false, LAYOUTS.winter);
    await player.load(cfg);
    await engine.load(worldConfig(cfg), player.schedule!);
    const world = buildWorld(engine.city!);
    expect(world.winter).toBe(true);
    const track = createTrack(world, scriptFrom(engine, BLUEPRINTS[LAYOUTS.winter]));
    const cam = new Camera();
    const [w, h] = canvasSize(aspect);
    const train = [];
    const data = world.instances;
    for (let i = 0; i < data.length; i += stride) {
      if (data[i + 3]! >= 12 && data[i + 12] === 1) train.push(i);
    }
    expect(train.length).toBeGreaterThan(0);
    expect(engine.schedule!.segments.map(p => p.text)).toEqual(player.schedule!.segments.map(p => p.text));
    if (aspect === "9:16") expect(engine.schedule!.segments.length).toBeGreaterThan(1);
    for (const page of engine.schedule!.segments) {
      const start = engine.openingMs + page.startMs;
      const hold = start + page.enterMs;
      const panes = (ms: number) => [...engine.frameAt(ms, slidePage).frame.lit]
        .filter(([, light]) => light.isText).map(([id]) => paneRect(world, id)!);
      const settled = panes(hold);
      expect(settled.length).toBeGreaterThan(0);
      if (w < h) {
        const mid = panes(start + page.enterMs / 2);
        expect(mid.length).toBeGreaterThan(0);
        expect(Math.min(...mid.map(p => p.x0))).toBeGreaterThan(Math.min(...settled.map(p => p.x0)));
        expect(engine.frameAt(hold, slidePage)).toEqual(engine.frameAt(hold));
      }
      for (let ms = hold; ms < engine.openingMs + page.endMs - page.exitMs; ms += 250) {
        track(cam, w / h, ms);
        const offset = trainOffset(ms, false, world.textWidth);
        let top = h;
        for (const i of train) {
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const p = cam.project(data[i]! + offset + sx * data[i+4]! / 2, data[i+1]! + data[i+5]! / 2,
              data[i+2]! + sz * data[i+6]! / 2, w, h);
            if (p) top = Math.min(top, p.y);
          }
        }
        const corners = settled.flatMap(p => [
          cam.project(p.x0, p.y0, world.plane, w, h)!, cam.project(p.x1, p.y1, world.plane, w, h)!,
        ]);
        expect(corners.every(p => p && p.x >= 0 && p.x <= w && p.y >= 0 && p.y < top), String(ms)).toBe(true);
      }
    }
  } finally { engine.destroy(); player.destroy(); }
});
