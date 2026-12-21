import { expect, it } from "vitest";
import { ASPECTS, canvasSize, LAYOUTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { BLUEPRINTS } from "../../src/engine/city/blueprints";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { CAR_TOP, DECK_HALF, LOBBY, neonTrainOffset, TRAIN_LENGTH } from "../../src/engine/renderer/world/neon";
import { slidePage } from "../../src/engine/renderer/world/slide";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { buildWorld, crownRise, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";

const PANEL = 30, BODY = 32;

it("the sky train can seek in either direction and parks mid-span under reduced motion", () => {
  const first = neonTrainOffset(1234, false);
  expect(neonTrainOffset(1734, false)).toBeGreaterThan(first);
  expect(neonTrainOffset(1234, false)).toBe(first);
  expect(neonTrainOffset(0, true)).toBe(0);
  expect(neonTrainOffset(60000, true)).toBe(0);
  // It wraps from past the right end to past the left end, never inside the view.
  let wraps = 0, last = neonTrainOffset(0, false);
  for (let ms = 100; ms < 60000; ms += 100) {
    const now = neonTrainOffset(ms, false);
    if (now < last) { wraps++; expect(last).toBeGreaterThan(DECK_HALF); expect(now).toBeLessThan(-DECK_HALF); }
    last = now;
  }
  expect(wraps).toBeGreaterThan(1);
});

async function neonWorld(aspect: AspectId = "16:9") {
  const player = new CityLightEngineImpl(undefined, true);
  const engine = new CityLightEngineImpl(undefined, true);
  const cfg = letterShow(aspect, false, LAYOUTS.neon);
  await player.load(cfg);
  await engine.load(worldConfig(cfg), player.schedule!);
  return { player, engine, world: buildWorld(engine.city!), cfg,
    destroy() { engine.destroy(); player.destroy(); } };
}

it("the deck joins both interchanges and the train hides inside their lobbies", async () => {
  const { engine, world, destroy } = await neonWorld();
  try {
    expect(world.neon).toBe(true);
    const data = world.instances, rows: number[][] = [];
    for (let i = 0; i < data.length; i += stride) rows.push([...data.subarray(i, i + stride)]);
    const lobbies = rows.filter(r => r[3] === PANEL && r[5] === LOBBY);
    expect(lobbies).toHaveLength(2);
    const deck = rows.find(r => r[3] === PANEL && r[4] === 2 * DECK_HALF && r[5] === 2)!;
    const slope = deck[10]!;
    expect(slope).toBeGreaterThan(0);
    const train = rows.filter(r => r[12] === 1);
    expect(train.length).toBeGreaterThan(10);
    expect(train.every(r => r[13] === slope && r[3]! >= PANEL)).toBe(true);
    const cars = train.filter(r => r[3] === BODY);
    expect(cars).toHaveLength(3);
    expect(cars.every(r => r[10] === slope)).toBe(true);
    const xs = cars.map(r => r[0]!);
    expect(Math.max(...xs) - Math.min(...xs) + 62).toBeCloseTo(TRAIN_LENGTH);
    const deckAt = (x: number) => deck[1]! + deck[5]! / 2 + slope * (x - deck[0]!);
    // The deck's top at each lobby leaves the whole car inside that lobby
    // box, which is wider than the tower: the train disappears into it.
    for (const lobby of lobbies) {
      const base = lobby[1]! - LOBBY / 2, top = deckAt(lobby[0]!);
      expect(top).toBeGreaterThan(base);
      expect(top + CAR_TOP).toBeLessThan(base + LOBBY);
    }
    // The deck's underside clears every other tower and crown it passes.
    const others = engine.city!.buildings.filter(b => b.neonRoof!.rise !== 56);
    for (const b of others) {
      const low = Math.min(deckAt(b.x * world.scale), deckAt((b.x + b.width) * world.scale)) - 10;
      expect(low, b.id).toBeGreaterThan(b.height + crownRise(b) + 8);
    }
  } finally { destroy(); }
});

it.each(Object.keys(ASPECTS) as AspectId[])("neon %s keeps every settled page below the deck and the train", async aspect => {
  const { player, engine, world, destroy } = await neonWorld(aspect);
  try {
    const track = createTrack(world, scriptFrom(engine, BLUEPRINTS[LAYOUTS.neon]));
    const cam = new Camera();
    const [w, h] = canvasSize(aspect);
    const data = world.instances, riders: number[] = [];
    for (let i = 0; i < data.length; i += stride) if (data[i + 12] === 1) riders.push(i);
    expect(riders.length).toBeGreaterThan(0);
    expect(engine.schedule!.segments.map(p => p.text)).toEqual(player.schedule!.segments.map(p => p.text));
    for (const page of engine.schedule!.segments) {
      const start = engine.openingMs + page.startMs;
      const hold = start + page.enterMs;
      const settled = [...engine.frameAt(hold, slidePage).frame.lit]
        .filter(([, light]) => light.isText).map(([id]) => paneRect(world, id)!);
      expect(settled.length).toBeGreaterThan(0);
      for (let ms = hold; ms < engine.openingMs + page.endMs - page.exitMs; ms += 250) {
        track(cam, w / h, ms);
        const offset = neonTrainOffset(ms, false);
        let bottom = -Infinity;
        for (const i of riders) {
          for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
            const x = data[i]! + offset + sx * data[i + 4]! / 2;
            const y = data[i + 1]! + offset * data[i + 13]! + sy * data[i + 5]! / 2 + data[i + 10]! * sx * data[i + 4]! / 2;
            const p = cam.project(x, y, data[i + 2]! - data[i + 6]! / 2, w, h);
            if (p) bottom = Math.max(bottom, p.y);
          }
        }
        const top = Math.min(...settled.map(p => cam.project(p.x0, p.y1, world.plane, w, h)!.y));
        expect(bottom, String(ms)).toBeLessThan(top);
      }
    }
  } finally { destroy(); }
});
