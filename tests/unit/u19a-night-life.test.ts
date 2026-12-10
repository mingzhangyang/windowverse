// U19a · The city keeps living: after-hours rooms on the mid-ground towers,
// a room tone curve for lit panes, and street lamps / traffic along the
// waterline. Decorative light only: it must stay deterministic and never
// touch the message towers or the letter.
import { describe, it, expect } from "vitest";
import { CityGenerator } from "../../src/engine/city/city";
import type { MapResult } from "../../src/engine/mapping/mapper";
import { AFTER_HOURS_MEAN, ROOM_KNEE, ambientPaneAlpha, computeFrame } from "../../src/engine/renderer/renderer";
import { carX, planNightLife } from "../../src/engine/renderer/nightLife";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { THEME_IDS, getTheme } from "../../src/engine/themes/themes";

const EMPTY: MapResult = { placements: [], fallback: "none", reason: "empty", usedCols: 0, usedRows: 0 };

describe("U19a after-hours rooms", () => {
  const city = new CityGenerator().generate(42, 18, "skyline");
  const display = new Set(city.buildings.filter((b) => b.isDisplay).map((b) => b.id));
  const cityLights = { level: 0.5, occupancy: 0.5, brightness: 0.55 * AFTER_HOURS_MEAN, suiteCols: 3 };

  it("lights rooms only on non-display towers, and only adds light", () => {
    const off = computeFrame(city, EMPTY, 1, 4000, { ambientScale: 0.55 });
    const on = computeFrame(city, EMPTY, 1, 4000, { ambientScale: 0.55, cityLights });
    expect(display.size).toBeGreaterThan(0);
    let added = 0;
    for (const [id, w] of on.lit) {
      const before = off.lit.get(id)?.brightness ?? 0;
      if (w.brightness === before) continue;
      expect(display.has(id.slice(0, id.indexOf(":")))).toBe(false);
      expect(w.brightness).toBeGreaterThan(before);
      added++;
    }
    expect(added).toBeGreaterThan(50);
  });

  it("is a pure function of show time", () => {
    const a = computeFrame(city, EMPTY, 1, 5230, { ambientScale: 0.55, cityLights });
    const b = computeFrame(city, EMPTY, 1, 5230, { ambientScale: 0.55, cityLights });
    expect([...a.lit.entries()]).toEqual([...b.lit.entries()]);
  });
});

describe("U19a room tone curve", () => {
  it("leaves message-tower panes on the linear curve", () => {
    for (const b of [0, 0.1, 0.4, 0.9, 1.3]) {
      expect(ambientPaneAlpha(b, 0.8, false)).toBeCloseTo(Math.min(1, b * 0.75 * 0.8), 12);
    }
  });

  it("lifts dim rooms, keeps order, never exceeds alpha 1", () => {
    let prev = -1;
    for (let i = 0; i <= 160; i++) {
      const b = i / 100;
      const room = ambientPaneAlpha(b, 1, true);
      expect(room).toBeGreaterThanOrEqual(ambientPaneAlpha(b, 1, false) - 1e-12);
      expect(room).toBeLessThanOrEqual(1);
      expect(room).toBeGreaterThanOrEqual(prev);
      prev = room;
    }
    // Above the knee both curves agree: bright rooms are not over-lifted.
    expect(ambientPaneAlpha(ROOM_KNEE + 0.1, 1, true)).toBeCloseTo(ambientPaneAlpha(ROOM_KNEE + 0.1, 1, false), 12);
  });
});

describe("U19a street life", () => {
  const W = 1280, H = 720, horizon = 540;

  it("plans the same lamps and cars for the same inputs", () => {
    for (const id of THEME_IDS) {
      const theme = getTheme(id);
      const a = planNightLife(7, W, H, horizon, theme, { min: 400, max: 800 });
      const b = planNightLife(7, W, H, horizon, theme, { min: 400, max: 800 });
      expect(a).toEqual(b);
    }
  });

  it("keeps lamps and traffic at the waterline, inside the extended frame", () => {
    for (const id of THEME_IDS) {
      const plan = planNightLife(42, W, H, horizon, getTheme(id), null);
      expect(plan.lampY).toBeLessThan(horizon);
      expect(plan.lampY).toBeGreaterThan(horizon - H * 0.02);
      for (const l of plan.lamps) {
        expect(l.x).toBeGreaterThanOrEqual(-plan.ext);
        expect(l.x).toBeLessThan(W + plan.ext);
        expect(l.alpha).toBeLessThanOrEqual(1);
      }
      for (const car of plan.cars) {
        for (const t of [0, 999, 60_000, 3_600_000]) {
          const x = carX(plan, car, t);
          expect(x).toBeGreaterThanOrEqual(-plan.ext);
          expect(x).toBeLessThan(W + plan.ext);
        }
      }
    }
  });

  it("gives the old towns and noir no motor traffic", () => {
    for (const id of ["painted-night", "starry-night", "minimal-noir"]) {
      expect(planNightLife(42, W, H, horizon, getTheme(id), null).cars).toHaveLength(0);
    }
    for (const id of THEME_IDS) {
      const plan = planNightLife(42, W, H, horizon, getTheme(id), null);
      if (ART_DIRECTION[getTheme(id).id].nightLife.street > 0) expect(plan.lamps.length).toBeGreaterThan(10);
    }
  });
});
