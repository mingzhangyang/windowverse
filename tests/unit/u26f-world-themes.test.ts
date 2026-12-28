import { beforeAll, describe, expect, it } from "vitest";
import { BLUEPRINT_THEMES, GOLD_LAYOUT, WATERFRONT_LAYOUT } from "../../src/engine/city/city";
import { BLUEPRINTS } from "../../src/engine/city/blueprints";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { Camera, EYE_Y, FILM_MS, NEAR, REFERENCE_TEXT_WIDTH, framingFor, shapeFor } from "../../src/engine/renderer/world/camera";
import { createTrack, scriptFrom, SHORE_TOP, type Track } from "../../src/engine/renderer/world/track";
import { WORLD_LAYOUTS } from "../../src/engine/renderer/world/support";
import { buildWorld, nearBankZ, paneRect, stride, worldConfig, type World } from "../../src/engine/renderer/world/world";
import { ASPECTS, LAYOUTS, canvasSize, letterShow, type AspectId, type LayoutKey } from "../../experiments/u26f-world-city/show";

const aspects = Object.keys(ASPECTS) as AspectId[];
const keys = Object.keys(LAYOUTS) as LayoutKey[];

interface Loaded { world: World; track: Track; duration: number; opening: number; content: number; text: string[] }
const loaded = new Map<LayoutKey, Loaded>();

beforeAll(async () => {
  for (const key of keys) {
    const engine = new CityLightEngineImpl(undefined, true);
    await engine.load(worldConfig(letterShow("16:9", false, LAYOUTS[key])));
    const world = buildWorld(engine.city!);
    const script = scriptFrom(engine, BLUEPRINTS[LAYOUTS[key]]);
    const text = [...script.text];
    loaded.set(key, {
      world, track: createTrack(world, { ...script, text }), duration: engine.durationMs,
      opening: script.openingMs, content: script.contentMs, text,
    });
    engine.destroy();
  }
}, 120_000);

describe.each(keys)("U26f world city · %s", (key) => {
  const layout = LAYOUTS[key];
  const blueprint = BLUEPRINTS[layout];
  const get = () => loaded.get(key)!;

  it("builds from the blueprint's landscape shot, one atlas slot per pane", () => {
    const { world } = get();
    const shot = blueprint.compositions.landscape;
    const display = shot.skyline.filter((p) => p.role === "display");
    expect(display).toHaveLength(4);
    // The message plane is the display towers' front: one setback for all four.
    expect(new Set(display.map((p) => p.setback)).size).toBe(1);
    expect(world.plane).toBeCloseTo(-display[0]!.setback * world.scale, 9);
    expect(world.textWidth).toBeCloseTo(world.textRight - world.textLeft, 9);
    expect(world.textWidth).toBeGreaterThan(0.85 * REFERENCE_TEXT_WIDTH);
    expect(world.textWidth).toBeLessThan(1.15 * REFERENCE_TEXT_WIDTH);
    expect([...world.indices.values()]).toEqual([...world.indices.keys()].map((_, i) => i));
    expect(world.indices.size).toBeGreaterThan(200);
    // Every display pane has a rectangle on its own facade plane.
    for (const k of world.indices.keys()) {
      const r = paneRect(world, k);
      expect(r, k).not.toBeNull();
      expect(r!.y0).toBeGreaterThanOrEqual(0);
    }
  });

  it("frames the message towers for every frame shape at a readable pane size", () => {
    const { world } = get();
    const message = [...world.facades.entries()].filter(([id]) => blueprint.compositions.landscape.skyline.find((p) => p.id === id)?.role === "display");
    expect(message).toHaveLength(4);
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const cam = new Camera().move(world, w / h, "fixed", 4000);
      for (const [id, f] of message) {
        const a = cam.project(f.left, f.top, f.z, w, h)!;
        const b = cam.project(f.left + f.cols * f.pitchX, f.top - f.rows * f.pitchY, f.z, w, h)!;
        for (const p of [a, b]) {
          expect(p.x, `${aspect} ${id}`).toBeGreaterThanOrEqual(0); expect(p.x, `${aspect} ${id}`).toBeLessThanOrEqual(w);
          expect(p.y, `${aspect} ${id}`).toBeGreaterThanOrEqual(0); expect(p.y, `${aspect} ${id}`).toBeLessThanOrEqual(h);
        }
        const paneW = cam.project(f.left + f.paneW, f.top, f.z, w, h)!.x - a.x;
        const gap = cam.project(f.left + f.pitchX, f.top, f.z, w, h)!.x - cam.project(f.left + f.paneW, f.top, f.z, w, h)!.x;
        // With text fit 鎏金 draws 2.9–3.2 px panes and 1.6–1.8 px gaps at 720 px.
        // 静夜留白's blueprint is wider (2040 against 1880), so in the landscape
        // shot, which always shows the whole waterfront, its panes are 8%
        // narrower, exactly as in its production shot.
        expect(paneW, `${aspect} ${id}`).toBeGreaterThan(2.6);
        expect(gap, `${aspect} ${id}`).toBeGreaterThan(1.4);
      }
      const foot = cam.project(world.cx, 0, world.plane, w, h)!;
      expect(foot.x).toBeCloseTo(w / 2, 3);
      expect(cam.pitch).toBe(0);
    }
    expect(framingFor(1, world.textWidth).span / framingFor(1).span).toBeCloseTo(world.textWidth / REFERENCE_TEXT_WIDTH, 9);
  });

  it("never puts the eye or the near plane inside the city, on any shot", () => {
    const { world, track, duration } = get();
    const boxes: number[][] = [];
    for (let i = 0; i < world.instances.length; i += stride) boxes.push([...world.instances.slice(i, i + 8)]);
    const cam = new Camera();
    const inside = (x: number, y: number, z: number) => boxes.some(([bx, by, bz, , bw, bh, bd]) =>
      Math.abs(x - bx!) < bw! / 2 + NEAR && Math.abs(y - by!) < bh! / 2 + NEAR && Math.abs(z - bz!) < bd! / 2 + NEAR);
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      for (let ms = 0; ms <= FILM_MS; ms += 250) {
        for (const view of ["fixed", "film"] as const) {
          cam.move(world, w / h, view, ms);
          expect(inside(cam.eye[0]!, cam.eye[1]!, cam.eye[2]!), `${aspect} ${view} ${ms}`).toBe(false);
          expect(cam.eye[1]).toBeGreaterThanOrEqual(EYE_Y - 1e-9);
        }
      }
      for (let ms = 0; ms <= duration; ms += 250) {
        track(cam, w / h, ms);
        expect(inside(cam.eye[0]!, cam.eye[1]!, cam.eye[2]!), `${aspect} track ${ms}`).toBe(false);
      }
    }
  });

  it("keeps the letter's text inside the frame and above the near shore on the camera track", () => {
    const { track, opening, content, world } = get();
    const cam = new Camera();
    const ndc = (p: readonly number[]) => {
      const q = cam.project(p[0]!, p[1]!, p[2]!, 2, 2)!;
      return [q.x - 1, 1 - q.y] as const;
    };
    expect(track.focus).not.toBeNull();
    expect(track.envelope.length).toBeGreaterThan(0);
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      for (let ms = opening; ms < opening + content; ms += 250) {
        track(cam, w / h, ms);
        let bottom = Infinity;
        for (const p of track.envelope) {
          const [x, y] = ndc(p);
          expect(Math.abs(x), `${aspect} ${ms}`).toBeLessThan(1);
          expect(Math.abs(y), `${aspect} ${ms}`).toBeLessThan(1);
          bottom = Math.min(bottom, y);
        }
        expect(bottom, `${aspect} ${ms}`).toBeGreaterThan(ndc([cam.eye[0]!, SHORE_TOP, nearBankZ + 4])[1]);
      }
    }
    expect(world.textTop).toBeGreaterThan(0);
  });
});

describe("U26f world cities in the player", () => {
  it("names every blueprint city, and lists only reviewed ones for the player", () => {
    // The waterfront is a second look for one blueprint (waterfront.test.ts).
    expect(BLUEPRINTS[WATERFRONT_LAYOUT]).toBe(BLUEPRINTS[GOLD_LAYOUT]);
    const cities = [...Object.values(LAYOUTS), WATERFRONT_LAYOUT];
    expect(cities.sort()).toEqual(Object.keys(BLUEPRINT_THEMES).sort());
    for (const layout of WORLD_LAYOUTS) expect(cities).toContain(layout);
    expect(shapeFor(16 / 9)).toBe("landscape");
  });
});
