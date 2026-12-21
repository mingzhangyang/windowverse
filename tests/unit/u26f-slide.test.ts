import { expect, it } from "vitest";
import { letterShow } from "../../experiments/u26f-world-city/show";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { buildWorld, paneRect, worldConfig } from "../../src/engine/renderer/world/world";
import { slidePage } from "../../src/engine/renderer/world/slide";

it("slides both portrait pages from the right, landing on the original windows after any seek", async () => {
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    await engine.load(worldConfig(letterShow("9:16")));
    const world = buildWorld(engine.city!);
    const text = (ms: number) => [...engine.frameAt(ms, slidePage).frame.lit]
      .filter(([, light]) => light.isText).map(([key]) => key).sort();
    const left = (ms: number) => Math.min(...text(ms).map(key => paneRect(world, key)!.x0));
    expect(engine.schedule!.segments).toHaveLength(2);
    for (const page of engine.schedule!.segments) {
      const start = engine.openingMs + page.startMs;
      const mid = start + page.enterMs / 2;
      const hold = start + page.enterMs;
      const halfway = text(mid);
      expect(text(start)).toEqual([]);
      expect(halfway.length).toBeGreaterThan(0);
      expect(left(mid)).toBeGreaterThan(left(hold));
      expect(text(hold - 1)).toEqual(text(hold));
      expect(engine.frameAt(hold, slidePage)).toEqual(engine.frameAt(hold));
      expect(text(mid)).toEqual(halfway);
    }
  } finally { engine.destroy(); }
});

it("preserves reduced motion and explicit paragraph entrances", async () => {
  const engine = new CityLightEngineImpl(undefined, true);
  try {
    for (const low of [false, true]) {
      const cfg = worldConfig(letterShow("9:16", low));
      if (!low) cfg.scenes[0]!.enter = "domino";
      await engine.load(cfg);
      const ms = engine.openingMs + 1000;
      expect(engine.frameAt(ms, slidePage)).toEqual(engine.frameAt(ms));
    }
  } finally { engine.destroy(); }
});
