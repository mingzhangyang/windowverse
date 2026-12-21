import { expect, it } from "vitest";
import { ASPECTS, canvasSize, LAYOUTS, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera } from "../../src/engine/renderer/world/camera";
import { lookFromTheme } from "../../src/engine/renderer/world/look";
import { getTheme } from "../../src/engine/themes/themes";
import { buildWorld, stride, worldConfig } from "../../src/engine/renderer/world/world";

const SLATE = 13, METAL = 15;

it("every crown stands on its own tower and stays within its authored rise", async () => {
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    await engine.load(worldConfig(letterShow("16:9", false, LAYOUTS.moon)));
    const city = engine.city!, world = buildWorld(city), data = world.instances;
    const crowns = city.buildings.filter(b => b.moonlitRoof);
    expect(crowns.length).toBe(city.buildings.length);
    let seen = 0;
    for (const b of crowns) {
      const left = b.x * world.scale, right = (b.x + b.width) * world.scale;
      const rise = b.moonlitRoof!.rise;
      let top = 0, parts = 0;
      for (let i = 0; i < data.length; i += stride) {
        const kind = data[i + 3]!;
        if (kind !== SLATE && kind !== METAL) continue;
        const x = data[i]!;
        if (x < left || x > right) continue;
        // Only crown parts of this tower: they sit above its roof line.
        const bottom = data[i + 1]! - data[i + 5]! / 2;
        if (bottom < b.height) continue;
        expect(x - data[i + 4]! / 2, b.id).toBeGreaterThanOrEqual(left - 1e-3);
        expect(x + data[i + 4]! / 2, b.id).toBeLessThanOrEqual(right + 1e-3);
        top = Math.max(top, data[i + 1]! + data[i + 5]! / 2);
        parts++;
      }
      expect(parts, b.id).toBeGreaterThanOrEqual(2);
      expect(top, b.id).toBeLessThanOrEqual(b.height + rise + 1e-3);
      expect(top, b.id).toBeGreaterThan(b.height + rise * .9);
      seen++;
    }
    expect(seen).toBe(crowns.length);
  } finally { engine.destroy(); }
});

it("the stairs descend and the moon hangs inside every frame shape", async () => {
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    await engine.load(worldConfig(letterShow("16:9", false, LAYOUTS.moon)));
    const display = engine.city!.buildings.filter(b => b.isDisplay);
    expect(display).toHaveLength(4);
    for (let i = 1; i < display.length; i++) expect(display[i]!.height).toBeLessThan(display[i - 1]!.height);
    const world = buildWorld(engine.city!);
    const look = lookFromTheme(getTheme("moonlit-city"));
    const cam = new Camera();
    for (const aspect of Object.keys(ASPECTS) as AspectId[]) {
      const [w, h] = canvasSize(aspect);
      cam.move(world, w / h, "fixed", 0);
      const p = cam.project(cam.eye[0]! + look.moon[0]! * 1000, cam.eye[1]! + look.moon[1]! * 1000,
        cam.eye[2]! + look.moon[2]! * 1000, w, h)!;
      const r = look.moon[3]! * cam.focal[0]! * w / 2;
      expect(r, aspect).toBeGreaterThan(5);
      expect(p.x - r, aspect).toBeGreaterThan(0);
      expect(p.x + r, aspect).toBeLessThan(w);
      expect(p.y - r, aspect).toBeGreaterThan(0);
      // Above the tops of the message steps (in the sky).
      const step = cam.project(world.cx, display[0]!.height, world.plane, w, h)!;
      expect(p.y, aspect).toBeLessThan(step.y);
    }
  } finally { engine.destroy(); }
});
