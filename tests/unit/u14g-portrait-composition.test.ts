import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, type City, type LayoutMode } from "../../src/engine/city/city";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { displayDemand, effectiveTimelineMs } from "../../src/engine/animation/schedule";
import { PITCH_Y } from "../../src/engine/city/windowGrid";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));
const gen = new CityGenerator();
const display = (c: City) => c.buildings.filter(b => b.isDisplay);
const glyph = () => Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => 1));
const SEEDS = [3, 42, 172, 20261129];
const LAYOUTS: LayoutMode[] = ["skyline", "continuous-group", "twin-towers", "single-tower"];

describe("U14g compact display composition", () => {
  it("leaves landscape cities exactly as before", () => {
    for (const seed of SEEDS) for (const layout of LAYOUTS) for (const aspect of [16 / 9, 1.3]) {
      const before = gen.generate(seed, 18, layout, 16, aspect);
      const after = gen.generate(seed, 18, layout, 16, aspect, { displayDemand: [1, 1, 1], letterSpacing: 2 });
      expect(after).toEqual(before);
    }
  });

  it("keeps one centred hero tower for one-glyph units and restores the skyline beside it", () => {
    for (const seed of SEEDS) for (const aspect of [9 / 16, 4 / 5, 1]) {
      const full = gen.generate(seed, 18, "skyline", 16, aspect);
      const focused = gen.generate(seed, 18, "skyline", 16, aspect, { displayDemand: [1, 1, 1, 1, 1], letterSpacing: 2 });
      expect(display(full).length).toBeGreaterThan(1);
      expect(display(focused).length).toBe(1);
      expect(focused.buildings.length).toBeGreaterThan(display(focused).length + 1);
      // Same scale contract: never taller, never wider than the full display wall.
      expect(focused.worldHeight).toBe(full.worldHeight);
      // Street widths are seeded per building, so allow their jitter only.
      expect(focused.worldWidth).toBeLessThanOrEqual(full.worldWidth * 1.04);
      const hero = display(focused)[0]!;
      const left = focused.buildings.filter(b => b.x + b.width <= hero.x);
      const right = focused.buildings.filter(b => b.x >= hero.x + hero.width);
      expect(left.length).toBeGreaterThan(0);
      expect(right.length).toBeGreaterThan(0);
      // Demoted neighbours sit below the hero.
      for (const b of [...left, ...right]) expect(b.height).toBeLessThan(hero.height);
    }
  });

  it("maps every unit with the same outcome as the full city and never splits a glyph across a street", () => {
    const mapper = new FacadeMapper();
    for (const seed of SEEDS) for (const layout of LAYOUTS) for (const aspect of [9 / 16, 4 / 5, 1]) {
      for (const counts of [[1], [2], [3], [1, 3, 2], [4], [6]]) {
        const full = gen.generate(seed, 18, layout, 16, aspect);
        const focused = gen.generate(seed, 18, layout, 16, aspect, { displayDemand: counts, letterSpacing: 2 });
        for (const n of counts) {
          const glyphs = Array.from({ length: n }, glyph);
          const a = mapper.map(full, glyphs, { letterSpacing: 2 });
          const b = mapper.map(focused, glyphs, { letterSpacing: 2 });
          expect(b.fallback).toBe(a.fallback);
          expect(b.placements.length).toBe(a.placements.length);
          if (b.fallback !== "none" || display(focused).length === display(full).length) continue;
          // A reduced run is only chosen when whole glyphs fit per facade.
          const perBuilding = new Map<string, number>();
          for (const p of b.placements) perBuilding.set(p.buildingId, (perBuilding.get(p.buildingId) ?? 0) + 1);
          for (const count of perBuilding.values()) expect(count % 256).toBe(0);
        }
      }
    }
  });

  it("gives several display towers a bounded rhythm without changing text capacity", () => {
    for (const seed of SEEDS) for (const layout of ["skyline", "continuous-group"] as const) for (const aspect of [9 / 16, 4 / 5, 1]) {
      const flat = gen.generate(seed, 18, layout, 16, 16 / 9);
      const c = gen.generate(seed, 18, layout, 16, aspect);
      const d = display(c), f = display(flat);
      if (d.length < 2) continue;
      expect(d.map(b => b.windowCols)).toEqual(f.map(b => b.windowCols));
      // The text anchor (shortest tower) is unchanged; nothing exceeds the world.
      expect(Math.min(...d.map(b => b.height))).toBe(Math.min(...f.map(b => b.height)));
      expect(c.worldHeight).toBe(flat.worldHeight);
      for (let i = 1; i < d.length; i++) expect(Math.abs(d[i]!.height - d[i - 1]!.height)).toBeGreaterThanOrEqual(2 * PITCH_Y - 1);
    }
  });

  it("keeps twin towers matched and leaves firework-word shows their open sky", () => {
    for (const seed of SEEDS) {
      const twins = display(gen.generate(seed, 18, "twin-towers", 16, 9 / 16));
      const twinsWide = display(gen.generate(seed, 18, "twin-towers", 16, 16 / 9));
      expect(twins.map(b => b.height)).toEqual(twinsWide.map(b => b.height));
      const sky = display(gen.generate(seed, 18, "skyline", 16, 9 / 16, { skyWords: true }));
      const wide = display(gen.generate(seed, 18, "skyline", 16, 16 / 9));
      expect(sky.map(b => b.height)).toEqual(wide.map(b => b.height));
    }
  });

  it("asks for a reduced run only for static glyph shows", () => {
    const base = createDefaultShowConfig();
    const cfg = (mode: ShowConfig["playback"]["mode"], text: string, latinUnits?: string): ShowConfig =>
      ({ ...base, scenes: [{ text }], playback: { ...base.playback, mode, ...(latinUnits ? { latinUnits } : {}) } } as ShowConfig);
    expect(displayDemand(cfg("scroll", "我想你了"))).toBeUndefined();
    expect(displayDemand(cfg("per-char", "我想你了"))).toEqual([1, 1, 1, 1]);
    expect(displayDemand(cfg("per-word", "我想 你了"))).toEqual([2, 2]);
    expect(displayDemand(cfg("per-char", "HI 你", "word"))).toBeUndefined();
  });

  it.each(["per-char", "per-word", "whole", "per-line"] as const)("engine city, mapping and timeline agree on compact stages (%s)", async mode => {
    const base = createDefaultShowConfig();
    for (const aspectRatio of ["9:16", "4:5", "1:1"]) {
      const cfg = { ...base, aspectRatio, scenes: [{ text: "我想你了♡" }, { text: "月色" }],
        playback: { ...base.playback, mode, segmentSeparator: " " } } as ShowConfig;
      const e = new CityLightEngineImpl(createCanvas(270, 480) as never);
      try {
        await e.load(cfg);
        expect(e.durationMs).toBe(effectiveTimelineMs(cfg));
        const lit = e.units.filter(u => u.kind === "unit");
        expect(lit.length).toBeGreaterThan(0);
        expect(lit.every(u => u.map.fallback === "none" && u.map.placements.length > 0)).toBe(true);
      } finally { e.destroy(); }
    }
  }, 30000);
});
