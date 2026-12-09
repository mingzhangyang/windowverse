import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityGenerator, roofEnvelope, steppedCrownRise } from "../../src/engine/city/city";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { ArchitecturePainter, paintCrownSide } from "../../src/engine/renderer/architecturePainter";
import { paintWinterRoof } from "../../src/engine/renderer/winterArchitecturePainter";
import { paintDecoRoof } from "../../src/engine/renderer/decoArchitecturePainter";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { neonCrownHeightAt } from "../../src/engine/renderer/neonArchitecturePainter";
import { getTheme } from "../../src/engine/themes/themes";
import type { ThemeId } from "../../src/engine/config/showConfig";

type Call = { x: number; y: number; w: number; h: number };
let calls: Call[] = [];

beforeAll(() => setCanvasFactory((w, h) => {
  const c = createCanvas(w, h);
  const ctx = c.getContext("2d");
  const fillRect = ctx.fillRect.bind(ctx);
  (ctx as unknown as { fillRect: typeof fillRect }).fillRect = (x, y, rw, rh) => {
    calls.push({ x, y, w: rw, h: rh });
    fillRect(x, y, rw, rh);
  };
  return c as never;
}));

const W = 1280, H = 720;
function paint(seed: number, theme: ThemeId) {
  const city = new CityGenerator().generate(seed, 18, "skyline", 16, W / H, { theme });
  const th = getTheme(theme);
  const geom = computeSceneGeometry(city, W, H, th);
  calls = [];
  new ArchitecturePainter().buildStructureLayer(city, geom, W, H, th);
  return { city, geom, calls: [...calls] };
}

describe("rooftop crowns", () => {
  it("measures the simplified neon crown roofline across the facade", () => {
    // Blade: one pitch, from half the rise up to the full rise.
    expect(neonCrownHeightAt("blade", 1, 0.06)).toBeCloseTo(0.5);
    expect(neonCrownHeightAt("blade", 1, 0.94)).toBeCloseTo(1);
    expect(neonCrownHeightAt("blade", -1, 0.06)).toBeCloseTo(1);
    expect(neonCrownHeightAt("blade", 1, 0.5)).toBeCloseTo(0.75);
    // Split: two flat tiers, no notch.
    expect(neonCrownHeightAt("split", 1, 0.3)).toBeCloseTo(0.58);
    expect(neonCrownHeightAt("split", 1, 0.7)).toBeCloseTo(1);
    expect(neonCrownHeightAt("split", 1, 0.02)).toBe(0);
  });

  it("keeps decorative neon crowns low, without a deck hammerhead", () => {
    for (const seed of [7, 42, 99, 20261129]) {
      const city = new CityGenerator().generate(seed, 18, "skyline", 16, W / H, { theme: "neon-future" });
      for (const b of city.buildings) if (b.neonRoof) expect(b.neonRoof.rise).toBeLessThanOrEqual(24);
    }
  });

  it("counts stepped and crowned roofs in the firework roof envelope", () => {
    let seen = 0;
    for (const aspect of [16 / 9, 9 / 16, 1, 4 / 5]) for (const seed of [3, 7, 42, 20261129]) {
      const city = new CityGenerator().generate(seed, 18, "skyline", 16, aspect);
      for (const b of city.buildings) {
        if (b.roof === "stepped" || b.type === "stepped") {
          expect(roofEnvelope(b)).toBeGreaterThanOrEqual(b.height + steppedCrownRise(b));
          expect(steppedCrownRise(b)).toBeLessThanOrEqual(b.width * 0.2);
          seen++;
        }
        if (b.roof === "crown") expect(roofEnvelope(b)).toBe(b.height + 12);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("draws no modern masts in the oil-painting themes", () => {
    for (const theme of ["painted-night", "starry-night"] as const) for (const seed of [7, 42, 99, 20261129]) {
      const { city, geom, calls } = paint(seed, theme);
      for (const b of city.buildings) {
        if (b.antennaHeight <= 0) continue;
        const r = geom.buildingRects.get(b.id)!;
        const tip = r.top - b.antennaHeight * geom.scaleY;
        expect(calls.some((c) => Math.abs(c.y - tip) < 1e-6 && Math.abs(c.x + c.w / 2 - (r.x + r.w / 2)) < 1e-6)).toBe(false);
      }
    }
  });

  it("keeps legacy setback crowns above the facade top", () => {
    let seen = 0;
    for (const theme of ["moonlit-city", "winter-letter", "harbor-lights"] as const)
      for (const seed of [7, 42, 99, 20261129]) {
        const { city, geom, calls } = paint(seed, theme);
        for (const b of city.buildings) {
          if (b.roof !== "stepped" && b.type !== "stepped") continue;
          const r = geom.buildingRects.get(b.id)!;
          const tiers = calls.filter((c) =>
            Math.abs(c.x - (r.x + r.w * 0.14)) < 1e-6 && Math.abs(c.w - r.w * 0.72) < 1e-6 && c.h > 2);
          expect(tiers.length).toBeGreaterThan(0);
          for (const t of tiers) expect(t.y + t.h).toBeLessThanOrEqual(r.top + 1e-6);
          seen++;
        }
      }
    expect(seen).toBeGreaterThan(0);
  });

  it("raises display masts from their themed crown, never across it", () => {
    let seen = 0;
    for (const theme of ["midnight-gold", "neon-future"] as const)
      for (const seed of [7, 42, 99, 20261129]) {
        const { city, geom, calls } = paint(seed, theme);
        for (const b of city.buildings) {
          if (!b.isDisplay || b.antennaHeight <= 0) continue;
          const r = geom.buildingRects.get(b.id)!;
          const cx = r.x + r.w / 2, tip = r.top - b.antennaHeight * geom.scaleY;
          // Every thin rectangle reaching up to the mast tip is the mast.
          const mast = calls.filter((c) => Math.abs(c.y - tip) < 1e-6 && Math.abs(c.x + c.w / 2 - cx) < 1e-6 && c.w <= 2);
          expect(mast.length).toBe(1);
          expect(mast[0]!.y + mast[0]!.h).toBeLessThan(r.top - 1);
          // No cross-arm inside the crown.
          const arm = r.top - b.antennaHeight * geom.scaleY * 0.6;
          expect(calls.some((c) => Math.abs(c.y - arm) < 1e-6 && Math.abs(c.x + c.w / 2 - cx) < 1e-6 && c.w > 2)).toBe(false);
          seen++;
        }
      }
    expect(seen).toBeGreaterThan(0);
  });
  it("sweeps a crown's side face into one continuous silhouette, even on pointed and thin roofs", () => {
    // A 60 px gable 24 px high, a thin deco finial and a narrow one, each
    // with a 5 px deep side: every row below the tip is one solid run.
    const cases: [string, (c: any) => void, number, number, number][] = [
      ["gable", (c) => paintWinterRoof(c, 20, 60, 60, 1, { kind: "gable", rise: 24 }, "#334", "#556", true), 20, 80, 36],
      ["finial", (c) => paintDecoRoof(c, 20, 60, 60, 1, { kind: "finial", rise: 40 }, "#334", "#556"), 20, 80, 20],
      ["narrow finial", (c) => paintDecoRoof(c, 40, 60, 12, 1, { kind: "finial", rise: 40 }, "#334", "#556"), 40, 52, 20],
    ];
    for (const [name, paint, x0, x1, y0] of cases) {
      const c = createCanvas(120, 80), ctx = c.getContext("2d");
      paintCrownSide(ctx, paint, x0, x1, y0, 60, 5, "#222", 0.3);
      paint(ctx);
      const d = ctx.getImageData(0, 0, 120, 80).data;
      const solid = (x: number, y: number) => d[(y * 120 + x) * 4 + 3]! > 128;
      let rows = 0;
      for (let y = 0; y < 60; y++) {
        const xs: number[] = [];
        for (let x = 0; x < 120; x++) if (solid(x, y)) xs.push(x);
        if (xs.length < 2) continue;
        rows++;
        expect(xs[xs.length - 1]! - xs[0]! + 1, `${name} row ${y}`).toBe(xs.length);
      }
      expect(rows, name).toBeGreaterThan(10);
    }
  });
});
