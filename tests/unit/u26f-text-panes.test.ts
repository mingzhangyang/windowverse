import { describe, expect, it } from "vitest";
import { ASPECTS, LAYOUTS, letterShow, type AspectId, type LayoutKey } from "../../experiments/u26f-world-city/show";
import { BLUEPRINT_THEMES } from "../../src/engine/city/city";
import type { ShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { blueprintFor } from "../../src/engine/city/blueprints";
import { directLetter } from "../../src/letter/director";
import { createLetter } from "../../src/letter/document";
import { createTrack, scriptFrom, textPanes } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, worldConfig, type World } from "../../src/engine/renderer/world/world";

async function loaded(cfg: ShowConfig) {
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(cfg));
  return engine;
}
/** What the camera used to be framed from: every pane seen lit with text
 *  while the whole letter was played through in small steps. */
function played(engine: CityLightEngineImpl, step = 100): Set<string> {
  const seen = new Set<string>();
  const end = engine.durationMs - (engine.looping ? 0 : 3000);
  for (let ms = engine.openingMs; ms < end; ms += step) {
    for (const [key, light] of engine.frameAt(ms).frame.lit) if (light.isText) seen.add(key);
  }
  return seen;
}
/** The text's bounds on each facade, which is all the camera reads. */
function bounds(world: World, keys: Iterable<string>) {
  const box = new Map<number, number[]>();
  for (const key of keys) {
    const r = paneRect(world, key)!;
    const b = box.get(r.z) ?? [Infinity, Infinity, -Infinity, -Infinity];
    box.set(r.z, [Math.min(b[0]!, r.x0), Math.min(b[1]!, r.y0), Math.max(b[2]!, r.x1), Math.max(b[3]!, r.y1)]);
  }
  return [...box].sort((a, b) => a[0] - b[0]);
}
const letter = (text: string, mood: string, layout: LayoutKey = "gold", edit: (cfg: ShowConfig) => void = () => {}) => {
  const l = createLetter([text], 7);
  Object.assign(l, { cityId: LAYOUTS[layout], theme: BLUEPRINT_THEMES[LAYOUTS[layout]], textFit: "1", mood });
  l.camera.track = "2";
  const { config } = directLetter(l);
  edit(config);
  return config;
};

describe("U26f text panes without playing the letter", () => {
  it("frames the same panes as playing it through, in every city and frame shape", async () => {
    for (const layout of Object.keys(LAYOUTS) as LayoutKey[]) for (const aspect of ["16:9", "9:16"] as const) {
      const engine = await loaded(letterShow(aspect, false, LAYOUTS[layout]));
      const world = buildWorld(engine.city!);
      expect(bounds(world, textPanes(engine.city!, engine.units)), `${layout} ${aspect}`).toEqual(bounds(world, played(engine)));
      engine.destroy();
    }
  });

  it("covers a scrolling letter in every direction", async () => {
    for (const direction of ["rtl", "ltr", "btt", "ttb"]) {
      const engine = await loaded(letter("月光落在江面上", "longing", "moon", (cfg) => {
        Object.assign(cfg.playback, { mode: "scroll", scrollDirection: direction, loop: false });
      }));
      expect(engine.units[0]!.kind).toBe("scroll");
      const world = buildWorld(engine.city!);
      expect(bounds(world, textPanes(engine.city!, engine.units)), direction).toEqual(bounds(world, played(engine, 40)));
      engine.destroy();
    }
  });

  it("holds a letter's own camera inside the frame, and moves as asked", async () => {
    for (const mode of ["fixed", "push-in", "pan", "rise", "slow-zoom-out"]) {
      const cfg = letter("我想你了", "longing", "gold", (c) => { c.camera.mode = mode; });
      const engine = await loaded(cfg);
      const world = buildWorld(engine.city!);
      const script = scriptFrom(engine, blueprintFor(cfg.city.layout));
      expect(script.move?.mode).toBe(mode);
      const track = createTrack(world, script);
      for (const aspect of Object.keys(ASPECTS) as AspectId[]) {
        const a = ASPECTS[aspect];
        const first = track.poseAt(a, script.openingMs), last = track.poseAt(a, script.openingMs + script.contentMs - 1);
        // No close-up: the opening rests on the letter's first pose.
        expect({ ...track.poseAt(a, 0), phase: "letter" }).toEqual(first);
        const moved = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z);
        if (mode === "fixed") expect(moved).toBe(0);
        else expect(moved, `${mode} ${aspect}`).toBeGreaterThan(1);
        const e = track.extent(a)!;
        expect(Math.min(e.left, e.top, 1 - e.right, 1 - e.bottom), `${mode} ${aspect}`).toBeGreaterThan(0);
      }
      engine.destroy();
    }
  });
});
