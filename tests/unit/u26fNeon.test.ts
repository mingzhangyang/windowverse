import { expect, it } from "vitest";
import { ASPECTS, canvasSize, LAYOUTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { BLUEPRINTS } from "../../src/engine/city/blueprints";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { slidePage } from "../../src/engine/renderer/world/slide";
import { createTrack, scriptFrom } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, stride, worldConfig } from "../../src/engine/renderer/world/world";

const PANEL = 30, LIGHT = 31;

async function neonWorld(aspect: AspectId = "16:9") {
  const player = new CityLightEngineImpl(undefined, true);
  const engine = new CityLightEngineImpl(undefined, true);
  const cfg = letterShow(aspect, false, LAYOUTS.neon);
  await player.load(cfg);
  await engine.load(worldConfig(cfg), player.schedule!);
  return { player, engine, world: buildWorld(engine.city!), cfg,
    destroy() { engine.destroy(); player.destroy(); } };
}

it("builds neon crowns directly on each tower without guideway, train or station lobbies", async () => {
  const { engine, world, destroy } = await neonWorld();
  try {
    const data = world.instances, rows: number[][] = [];
    for (let i = 0; i < data.length; i += stride) rows.push([...data.subarray(i, i + stride)]);
    const neonParts = rows.filter(r => r[3]! >= 30 && r[3]! < 40);
    expect(neonParts.length).toBeGreaterThan(0);
    expect(neonParts.every(r => r[3] === PANEL || r[3] === LIGHT)).toBe(true);
    // No moving train riders or long guideway spans.
    expect(neonParts.some(r => r[12] !== 0)).toBe(false);
    expect(neonParts.every(r => r[4]! < 200)).toBe(true);
    // Each building's crown sits directly on its roof within its authored rise.
    for (const b of engine.city!.buildings) {
      const left = b.x * world.scale, right = (b.x + b.width) * world.scale;
      const parts = neonParts.filter(r => r[0]! >= left && r[0]! <= right);
      expect(parts.length, b.id).toBeGreaterThanOrEqual(4);
      for (const p of parts) {
        expect(p[4]!, b.id).toBeLessThanOrEqual(b.width * world.scale + 3.1);
        expect(p[1]! + p[5]! / 2, b.id).toBeLessThanOrEqual(b.height + b.neonRoof!.rise + 1);
      }
    }
  } finally { destroy(); }
});

it.each(Object.keys(ASPECTS) as AspectId[])("neon %s keeps every settled page inside the frame", async aspect => {
  const { player, engine, world, destroy } = await neonWorld(aspect);
  try {
    const track = createTrack(world, scriptFrom(engine, BLUEPRINTS[LAYOUTS.neon]));
    const cam = new Camera();
    const [w, h] = canvasSize(aspect);
    expect(engine.schedule!.segments.map(p => p.text)).toEqual(player.schedule!.segments.map(p => p.text));
    for (const page of engine.schedule!.segments) {
      const start = engine.openingMs + page.startMs;
      const hold = start + page.enterMs;
      const settled = [...engine.frameAt(hold, slidePage).frame.lit]
        .filter(([, light]) => light.isText).map(([id]) => paneRect(world, id)!);
      expect(settled.length).toBeGreaterThan(0);
      for (let ms = hold; ms < engine.openingMs + page.endMs - page.exitMs; ms += 250) {
        track(cam, w / h, ms);
        for (const pane of settled) {
          const a = cam.project(pane.x0, pane.y1, world.plane, w, h)!;
          const b = cam.project(pane.x1, pane.y0, world.plane, w, h)!;
          expect(a.x, String(ms)).toBeGreaterThanOrEqual(0);
          expect(b.x, String(ms)).toBeLessThanOrEqual(w);
          expect(a.y, String(ms)).toBeGreaterThanOrEqual(0);
          expect(b.y, String(ms)).toBeLessThanOrEqual(h);
        }
      }
    }
  } finally { destroy(); }
});
