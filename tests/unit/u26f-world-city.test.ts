import { describe, expect, it } from "vitest";
import { Camera, EYE_Y, FILM_MS, FRAMINGS, LAND_MS, NEAR, shapeFor } from "../../experiments/u26f-world-city/camera";
import { Lights } from "../../experiments/u26f-world-city/lights";
import { LOOK_SLOTS, lookFromTheme } from "../../experiments/u26f-world-city/look";
import { COST_KEYS, solidFS, finish, sky, withCosts } from "../../experiments/u26f-world-city/shaders";
import { ASPECTS, canvasSize, quayShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { buildWorld, horizontalScale, paneRect, stride, worldConfig } from "../../experiments/u26f-world-city/world";
import { cityForShow } from "../../src/engine/animation/schedule";
import { MIDNIGHT_GOLD_V1 } from "../../src/engine/city/midnightGoldBlueprint";
import { CityLightEngineImpl } from "../../src/engine/engine";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import { THEMES } from "../../src/engine/themes/themes";

const aspects = Object.keys(ASPECTS) as AspectId[];
const cityAt = (aspect: AspectId, seedOffset = 0) => cityForShow(worldConfig(quayShow(aspect, seedOffset)));

describe("U26f world city", () => {
  it("is the same city, with the same panes, for every frame shape", () => {
    const [first, ...rest] = aspects.map((a) => buildWorld(cityAt(a)));
    for (const world of rest) {
      expect(world.instances).toEqual(first!.instances);
      expect([...world.indices]).toEqual([...first!.indices]);
    }
    // The production reference does change its city with the frame shape.
    expect(cityForShow(quayShow("9:16")).buildings.length).not.toBe(cityAt("9:16").buildings.length);
  });

  it("maps every City pane, in order, to one atlas slot and one place on its facade", () => {
    const city = cityAt("16:9");
    const world = buildWorld(city);
    const keys = city.buildings.flatMap((b) => b.windows.map((w) => `${b.id}:${w.row}:${w.col}`));
    expect([...world.indices.keys()]).toEqual(keys);
    expect([...world.indices.values()]).toEqual(keys.map((_, i) => i));
    const K = world.scale;
    expect(K).toBeCloseTo(horizontalScale(MIDNIGHT_GOLD_V1.compositions.landscape, 540), 12);
    expect(K).toBeCloseTo(0.69, 2);
    for (const b of city.buildings) {
      const plot = MIDNIGHT_GOLD_V1.compositions.landscape.skyline.find((p) => p.id === b.id)!;
      for (const w of b.windows) {
        const r = paneRect(world, `${b.id}:${w.row}:${w.col}`)!;
        // Blueprint x, height and setback, in world units.
        expect(r.x0).toBeCloseTo((b.x + w.x) * K, 9);
        expect(r.x1 - r.x0).toBeCloseTo(w.width * K, 9);
        expect(r.y1).toBeCloseTo(b.height - w.y, 9);
        expect(r.y1 - r.y0).toBeCloseTo(w.height, 9);
        expect(r.z).toBeCloseTo(-plot.setback * K, 9);
        expect(r.x0).toBeGreaterThanOrEqual(b.x * K);
        expect(r.x1).toBeLessThanOrEqual((b.x + b.width) * K + 1e-9);
        expect(r.y0).toBeGreaterThanOrEqual(0);
      }
    }
    // Each facade instance points at its first atlas slot and grid size.
    for (let i = 0; i < world.instances.length; i += stride) {
      const kind = world.instances[i + 3]!;
      if (kind !== 1 && kind !== 2) continue;
      const cols = world.instances[i + 14]!, base = world.instances[i + 15]!, rows = world.instances[i + 7]!;
      const b = city.buildings.find((x) => world.indices.get(`${x.id}:0:0`) === base)!;
      expect([b.windowCols, b.windowRows, kind]).toEqual([cols, rows, b.isDisplay ? 1 : 2]);
    }
  });

  it("follows the blueprint in depth: setbacks, footprints and crowns", () => {
    const world = buildWorld(cityAt("16:9"));
    const atrium = MIDNIGHT_GOLD_V1.compositions.landscape.skyline.find((p) => p.id === "atrium")!;
    const crown = MIDNIGHT_GOLD_V1.compositions.landscape.skyline.find((p) => p.id === "crown")!;
    const box = (id: string) => {
      const base = world.indices.get(`${id}:0:0`)!;
      for (let i = 0; i < world.instances.length; i += stride) {
        if (world.instances[i + 15] === base && world.instances[i + 3]! <= 2) return world.instances.slice(i, i + 8);
      }
      throw Error(id);
    };
    const K = world.scale;
    const a = box("atrium"), c = box("crown");
    expect(a[2]! + a[6]! / 2).toBeCloseTo(-atrium.setback * K, 4);
    expect(a[6]).toBeCloseTo(atrium.footprintDepth * K, 4);
    expect(c[2]! + c[6]! / 2).toBeCloseTo(-crown.setback * K, 4);
    expect(world.plane).toBeCloseTo(-16 * K, 9);
    expect(world.textTop).toBe(atrium.height + 46);
  });

  it("refuses a City that is not the landscape world shot", () => {
    expect(() => buildWorld(cityForShow(quayShow("9:16")))).toThrow(/横幅构图/);
  });
});

describe("U26f cameras", () => {
  const world = buildWorld(cityAt("16:9"));
  const message = [...world.facades.keys()].filter((id) => cityAt("16:9").buildings.find((b) => b.id === id)?.isDisplay);

  it("chooses the frame shape with the blueprint's thresholds", () => {
    expect(aspects.map((a) => shapeFor(ASPECTS[a]))).toEqual(["landscape", "square", "portrait", "poster"]);
    expect(canvasSize("9:16")).toEqual([720, 1280]);
    expect(canvasSize("4:5")).toEqual([720, 900]);
  });

  it("keeps every message pane in frame, at a readable size, in the front shot", () => {
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const cam = new Camera().move(world, w / h, "fixed", 4000);
      let smallest = Infinity, gap = Infinity;
      for (const id of message) {
        const f = world.facades.get(id)!;
        const corners = [[f.left, f.top - f.oy * 0], [f.left + f.cols * f.pitchX, f.top - f.rows * f.pitchY]];
        for (const [x, y] of corners) {
          const p = cam.project(x!, y!, f.z, w, h)!;
          expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(w);
          expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(h);
        }
        const a = cam.project(f.left, f.top, f.z, w, h)!, b = cam.project(f.left + f.paneW, f.top, f.z, w, h)!;
        const c = cam.project(f.left + f.pitchX, f.top, f.z, w, h)!;
        smallest = Math.min(smallest, b.x - a.x);
        gap = Math.min(gap, c.x - b.x);
      }
      // The production 16:9 shot at 720p draws 3.2 px panes and 1.4 px gaps.
      expect(smallest, aspect).toBeGreaterThan(3.1);
      expect(gap, aspect).toBeGreaterThan(1.3);
      // Zero pitch: facades stay vertical, so the front shot is affine.
      expect(cam.pitch).toBe(0);
      expect(cam.yaw).toBe(0);
    }
  });

  it("places the foot of the message towers on the authored line", () => {
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const cam = new Camera().move(world, w / h, "fixed", 0);
      const p = cam.project(world.cx, 0, world.plane, w, h)!;
      expect(p.y / h).toBeCloseTo(FRAMINGS[shapeFor(w / h)].base, 6);
      expect(p.x).toBeCloseTo(w / 2, 3); // Float32 eye
    }
  });

  it("never puts the eye or the near plane inside the city, on any shot", () => {
    const boxes: number[][] = [];
    for (let i = 0; i < world.instances.length; i += stride) boxes.push([...world.instances.slice(i, i + 8)]);
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const cam = new Camera();
      for (const view of ["fixed", "film"] as const) for (let ms = 0; ms <= FILM_MS; ms += 100) {
        cam.move(world, w / h, view, ms);
        const [x, y, z] = cam.eye;
        for (const [bx, by, bz, , bw, bh, bd] of boxes) {
          const inside = Math.abs(x! - bx!) < bw! / 2 + NEAR && Math.abs(y! - by!) < bh! / 2 + NEAR && Math.abs(z! - bz!) < bd! / 2 + NEAR;
          expect(inside, `${aspect} ${view} ${ms}`).toBe(false);
        }
        // Over the near promenade, never in front of it over the river.
        expect(z).toBeGreaterThan(800);
        expect(y).toBeGreaterThanOrEqual(EYE_Y - 1e-9);
      }
    }
  });

  it("is a pure function of time: seeking equals playing", () => {
    const a = new Camera(), b = new Camera();
    for (let ms = 0; ms <= FILM_MS; ms += 37) a.move(world, 16 / 9, "film", ms);
    a.move(world, 16 / 9, "film", 4200);
    b.move(world, 16 / 9, "film", 4200);
    expect([...a.eye, ...a.basis, ...a.focal, ...a.shift]).toEqual([...b.eye, ...b.basis, ...b.focal, ...b.shift]);
  });

  it("lands frontally before the letter reaches full brightness", async () => {
    const engine = new CityLightEngineImpl(undefined, true);
    await engine.load(worldConfig(quayShow()));
    let readable = -1;
    for (let ms = 0; ms <= 8000; ms += 50) {
      const { frame } = engine.frameAt(ms);
      if ([...frame.lit.values()].some((l) => l.isText && l.brightness >= 0.75)) { readable = ms; break; }
    }
    engine.destroy();
    expect(readable).toBeGreaterThan(0);
    const cam = new Camera().move(world, 16 / 9, "film", readable);
    expect(readable).toBeGreaterThanOrEqual(LAND_MS);
    expect(Math.abs(cam.yaw)).toBeLessThan(0.02);
    expect(Math.abs(cam.pitch)).toBeLessThan(0.01);
  });
});

describe("U26f look and switches", () => {
  it("derives every colour from the theme", () => {
    const gold = THEMES.find((t) => t.id === "midnight-gold")!;
    const look = lookFromTheme(gold);
    expect(look.palette).toHaveLength(LOOK_SLOTS.length * 3);
    const tinted = lookFromTheme({ ...gold, glowColor: "#7df9ff" });
    expect([...tinted.palette.slice(0, 3)]).not.toEqual([...look.palette.slice(0, 3)]);
    expect([...tinted.palette.slice(3)]).toEqual([...look.palette.slice(3)]);
    for (const theme of THEMES) {
      const l = lookFromTheme(theme);
      expect([...l.palette, ...l.moon].every(Number.isFinite), theme.id).toBe(true);
    }
    expect(lookFromTheme({ ...gold, moon: { ...gold.moon, visible: false } }).moonHalo).toBe(0);
    // No named colour constants left in the shaders.
    for (const src of [solidFS, finish, sky]) expect(src).not.toMatch(/const vec3|\bgold\b|\bblue\b/);
  });

  it("compiles each cost switch in as a define after the version line", () => {
    expect(withCosts(solidFS, {})).toBe(solidFS);
    const off = withCosts(finish, { water: false, bloom: false });
    expect(off.split("\n").slice(0, 3)).toEqual(["#version 300 es", "#define NO_WATER", "#define NO_BLOOM"]);
    const all = withCosts(solidFS, Object.fromEntries(COST_KEYS.map((k) => [k, false])));
    expect(all.match(/^#define NO_\w+$/gm)).toEqual(["#define NO_ROOMS", "#define NO_GLASS", "#define NO_WATER", "#define NO_BLOOM", "#define NO_SKY"]);
  });

  it("uploads only changed atlas rows", () => {
    const world = buildWorld(cityAt("16:9"));
    const lights = new Lights(world.indices);
    const frame: FrameResult = { lit: new Map(), ambientCount: 0, textCount: 0, totalWindows: world.indices.size, maxTextBrightness: 1, maxAmbientBrightness: 1 };
    const last = [...world.indices.keys()].at(-1)!;
    frame.lit.set(last, { color: "#ffe9b0", brightness: 1, isText: true });
    lights.update(frame);
    expect(lights.end - lights.first).toBe(1);
    lights.update(frame);
    expect(lights.end - lights.first).toBe(0);
    expect(lights.rows).toBe(Math.ceil(world.indices.size / 256));
  });
});
