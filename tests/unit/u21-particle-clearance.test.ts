import { expect, it } from "vitest";
import { computeAnimatedFrame } from "../../src/engine/animation/animator";
import { windowRand } from "../../src/engine/animation/effects";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl, messageClearance, type PlaybackUnit } from "../../src/engine/engine";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { sculptSkyline } from "../../src/engine/renderer/gl/glSkyline";
import { getTheme } from "../../src/engine/themes/themes";

it("keeps visible particle exit panes at matrix 48, including a pane cut by static clearance", async () => {
  const cfg = createDefaultShowConfig();
  cfg.typography.matrixSize = 48;
  cfg.playback.mode = "per-char";
  cfg.scenes = [{ text: "你", exit: "particle-disintegrate" }];
  const engine = new CityLightEngineImpl();
  await engine.load(cfg);
  const city = engine.city!;
  const unit = engine.units[0]!;
  expect(unit.kind).toBe("unit");
  expect(unit.triple.exit).toBe("particle-disintegrate");
  expect(city.windowScale).toBeCloseTo(1 / 3);
  const project = () => computeSceneGeometry(city, 1280, 720, getTheme(cfg.theme));

  // A dense row near the roof makes the cutout regression independent of
  // glyph rasterization. The animator still computes real seeded frames.
  const placements = city.buildings.filter(b => b.isDisplay).flatMap(b =>
    b.windows.filter(w => w.row === 4).map(w => ({ buildingId: b.id, row: w.row, col: w.col, brightness: 1 })));
  const scatter: PlaybackUnit = { ...unit, map: { ...unit.map, placements } };
  const fade: PlaybackUnit = { ...scatter, triple: { ...scatter.triple, exit: "fade" } };
  const original = project();
  const legacy = project();
  const staticClear = messageClearance(city, [fade]);
  sculptSkyline(city, cfg.theme, legacy, staticClear);
  const target = placements.find(p => {
    const key = `${p.buildingId}:2:${p.col}`;
    return original.winGeom.has(key) && !legacy.winGeom.has(key);
  });
  expect(target).toBeDefined();
  const sourceKey = `${target!.buildingId}:4:${target!.col}`;
  const targetKey = `${target!.buildingId}:2:${target!.col}`;
  // Find a deterministic seed whose particle moves up two rows at 30%
  // while still bright enough to survive the animator's 0.01 cutoff.
  const seed = Array.from({ length: 10000 }, (_, i) => i).find(i => {
    const r = windowRand(i, sourceKey);
    const r2 = windowRand(i ^ 0x9e3779b9, sourceKey);
    return r >= 0.065 && r <= 0.08 && Math.round((r2 - 0.5) * 3.6) === 0;
  });
  expect(seed).toBeDefined();
  const clear = messageClearance(city, [scatter, fade]);
  expect(clear.get(target!.buildingId)).toBe(0);
  expect(staticClear.get(target!.buildingId)).toBe(4);
  const geom = project();
  sculptSkyline(city, cfg.theme, geom, clear);
  for (const progress of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 0.95]) {
    const frame = computeAnimatedFrame(city, {
      map: scatter.map, phase: "exit", progress, timeMs: progress * 1000,
      triple: scatter.triple, seed: seed!, ambientScale: 0,
    });
    if (progress === 0.3) expect(frame.lit.get(targetKey)?.isText).toBe(true);
    for (const [key, pane] of frame.lit) {
      if (pane.isText) expect(geom.winGeom.get(key), key).toEqual(original.winGeom.get(key));
    }
  }

  // Also exercise the authored show rather than just the synthetic map.
  const showGeom = project();
  sculptSkyline(city, cfg.theme, showGeom, messageClearance(city, engine.units));
  const seg = engine.schedule!.segments[0]!;
  let visible = 0;
  for (const progress of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 0.95]) {
    const { phase, frame } = engine.frameAt(seg.startMs + seg.enterMs + seg.holdMs + seg.exitMs * progress);
    expect(phase.phase).toBe("exit");
    for (const [key, pane] of frame.lit) {
      if (!pane.isText) continue;
      visible++;
      expect(showGeom.winGeom.has(key), key).toBe(true);
    }
  }
  expect(visible).toBeGreaterThan(0);
});
