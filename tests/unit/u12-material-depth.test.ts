// U12 · Material: near shore, aerial perspective and facade grain.
// Pixel thresholds sit between measured "with effect" and "without effect"
// values (the controls switch the effect off through ART_DIRECTION), so the
// tests fail if an effect is removed.
import { afterEach, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ThemeId } from "../../src/engine/config/showConfig";
import { THEME_IDS } from "../../src/engine/themes/themes";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { CanvasRenderer, atmosphericHaze } from "../../src/engine/renderer/renderer";
import { grainTilePixels, grainTileSize, grainValue } from "../../src/engine/renderer/materials";
import { getTheme } from "../../src/engine/themes/themes";

setCanvasFactory((w, h) => createCanvas(w, h));

const W = 1280;
const H = 720;
const saved = THEME_IDS.map((id) => ({ id, ...ART_DIRECTION[id] }));
afterEach(() => {
  for (const s of saved) {
    ART_DIRECTION[s.id].grain = s.grain;
    ART_DIRECTION[s.id].atmosphere = s.atmosphere;
  }
});

function rendererOf(engine: CityLightEngineImpl): CanvasRenderer {
  return (engine as unknown as { renderer: CanvasRenderer }).renderer;
}

async function render(theme: ThemeId, t = 0, w = W, h = H) {
  const canvas = createCanvas(w, h);
  const engine = new CityLightEngineImpl(canvas as never);
  await engine.load({ ...createDefaultShowConfig(), theme, seed: 42, camera: { mode: "fixed" } });
  engine.quality.level = 0;
  engine.renderAt(t);
  const data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
  return { engine, data, canvas };
}

const lum = (d: Uint8ClampedArray, i: number) => 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;

/** Mean and std-dev of luminance over a rect, skipping lit pixels. */
function stats(d: Uint8ClampedArray, x0: number, y0: number, w: number, h: number) {
  let s = 0, s2 = 0, n = 0;
  for (let y = Math.round(y0); y < y0 + h; y++) {
    for (let x = Math.round(x0); x < x0 + w; x++) {
      const v = lum(d, (y * W + x) * 4);
      if (v > 90) continue;
      s += v; s2 += v * v; n++;
    }
  }
  const mean = s / n;
  return { mean, sd: Math.sqrt(Math.max(0, s2 / n - mean * mean)) };
}

describe("U12 facade grain", () => {
  it("tiles are deterministic, seed-dependent and seamless", () => {
    const size = grainTileSize(H);
    for (const kind of ["glass", "metal", "concrete"] as const) {
      const a = grainTilePixels(kind, 42, size);
      expect(grainTilePixels(kind, 42, size)).toEqual(a);
      expect(grainTilePixels(kind, 43, size)).not.toEqual(a);
      // wrap-around continuity: the low-frequency structure across the tile
      // edge is no rougher than across an interior seam
      const step = (x0: number, x1: number) => {
        let d = 0;
        for (let y = 0; y < size; y++) d += Math.abs(grainValue(kind, 42, size, x0, y) - grainValue(kind, 42, size, x1, y));
        return d / size;
      };
      expect(step(size - 1, 0)).toBeLessThan(step(size / 2 - 1, size / 2) * 1.5 + 0.05);
    }
  });

  it("is resolution-relative and bounded", () => {
    expect(grainTileSize(360)).toBeLessThan(grainTileSize(1080));
    expect(grainTileSize(4320)).toBeLessThanOrEqual(384);
  });

  it("adds measurable texture to the facades (and none in minimal-noir)", async () => {
    // Pixel-wise change over the tower bodies, grain on vs off. The texture
    // is zero-mean-ish, so compare per pixel rather than means.
    const facadeDiff = async (theme: ThemeId) => {
      const a = await render(theme);
      ART_DIRECTION[theme].grain = 0;
      const b = await render(theme);
      ART_DIRECTION[theme].grain = saved.find((s) => s.id === theme)!.grain;
      const geom = (rendererOf(a.engine) as unknown as { geom: { buildingRects: Map<string, { x: number; top: number; w: number; h: number }> } }).geom;
      let sum = 0, n = 0;
      for (const r of geom.buildingRects.values()) {
        for (let y = Math.ceil(r.top + 2); y < r.top + r.h - 2; y += 2) {
          for (let x = Math.ceil(r.x + 2); x < r.x + r.w - 2; x++) {
            const i = (y * W + x) * 4;
            sum += Math.abs(lum(a.data, i) - lum(b.data, i));
            n++;
          }
        }
      }
      a.engine.destroy();
      b.engine.destroy();
      return sum / n;
    };
    const gold = await facadeDiff("midnight-gold");
    const noir = await facadeDiff("minimal-noir");
    expect(gold).toBeGreaterThan(THRESH.grainDiff);
    expect(noir).toBe(0);
  });

  it("renders identical pixels for the same seed and size (frame export)", async () => {
    const a = await render("harbor-lights", 1600);
    const b = await render("harbor-lights", 1600);
    let diff = 0;
    for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) diff++;
    expect(diff).toBe(0);
    a.engine.destroy();
    b.engine.destroy();
  });
});

describe("U12 aerial perspective", () => {
  it("display towers get no haze; far mid towers get more than near ones", async () => {
    const { engine } = await render("moonlit-city");
    const theme = getTheme("moonlit-city");
    for (const b of engine.city!.buildings) {
      if (b.isDisplay) expect(atmosphericHaze(b, theme)).toBe(0);
      else expect(atmosphericHaze(b, theme)).toBeGreaterThan(0);
    }
    const mids = engine.city!.buildings.filter((b) => !b.isDisplay);
    const far = mids.reduce((a, b) => (a.depth < b.depth ? a : b));
    const near = mids.reduce((a, b) => (a.depth > b.depth ? a : b));
    expect(atmosphericHaze(far, theme)).toBeGreaterThan(atmosphericHaze(near, theme));
    engine.destroy();
  });

  it("lifts mid-ground towers toward the air but leaves display walls alone", async () => {
    const measure = async () => {
      const { engine, data } = await render("midnight-gold");
      const geom = (rendererOf(engine) as unknown as { geom: { buildingRects: Map<string, { x: number; top: number; w: number; h: number }> } }).geom;
      let mid = 0, nm = 0, disp = 0, nd = 0;
      for (const b of engine.city!.buildings) {
        const r = geom.buildingRects.get(b.id)!;
        if (r.w < 20) continue;
        const m = stats(data, r.x + 3, r.top + r.h * 0.2, r.w - 6, r.h * 0.5).mean;
        if (b.isDisplay) { disp += m; nd++; } else { mid += m; nm++; }
      }
      engine.destroy();
      return { mid: mid / nm, disp: disp / nd };
    };
    const hazed = await measure();
    ART_DIRECTION["midnight-gold"].atmosphere = 0;
    const clear = await measure();
    expect(hazed.mid - clear.mid).toBeGreaterThan(THRESH.hazeLift);
    expect(Math.abs(hazed.disp - clear.disp)).toBeLessThan(0.5);
  });
});

describe("U12 near shore", () => {
  it("keeps tall parts beside the message, below the horizon, base on the quay", async () => {
    for (const [w, h] of [[W, H], [540, 960]] as const) {
      for (const theme of THEME_IDS) {
        const { engine } = await render(theme, 0, w, h);
        const r = rendererOf(engine);
        const plan = r.foregroundPlan(engine.city!)!;
        const horizon = (r as unknown as { geom: { horizon: number } }).geom.horizon;
        expect(plan.top).toBeGreaterThan(horizon);
        expect(plan.posts.length).toBeGreaterThan(10);
        for (const l of plan.lamps) expect(l.x < plan.keepClear.min || l.x > plan.keepClear.max).toBe(true);
        for (const t of plan.trees) for (const [px, , pr] of t.puffs) {
          expect(px + pr < plan.keepClear.min || px - pr > plan.keepClear.max).toBe(true);
        }
        for (const s of plan.sheds) expect(s.x + s.w < plan.keepClear.min || s.x > plan.keepClear.max).toBe(true);
        // the parapet blocks are the M3 shapes, base exactly at the bottom
        expect(plan.blocks).toEqual(r.foregroundScreenRects(engine.city!));
        if (theme === "minimal-noir") {
          expect(plan.lamps).toHaveLength(0);
          expect(plan.trees).toHaveLength(0);
          expect(plan.sheds).toHaveLength(0);
        }
        engine.destroy();
      }
    }
  });

  it("draws a lit lamp head on the quay", async () => {
    const { engine, data } = await render("harbor-lights");
    const plan = rendererOf(engine).foregroundPlan(engine.city!)!;
    expect(plan.lamps.length).toBeGreaterThan(0);
    const l = plan.lamps[0]!;
    const hx = Math.round(l.x + l.arm * H * 0.012);
    const head = lum(data, ((Math.round(l.top + H * 0.006)) * W + hx) * 4);
    const sky = lum(data, ((Math.round(l.top - H * 0.03)) * W + hx) * 4);
    expect(head).toBeGreaterThan(sky + THRESH.lampLift);
    engine.destroy();
  });
});

// Measured values (seed 42, 1280×720) and controls are in the PR notes.
const THRESH = { grainDiff: 0.6, hazeLift: 2, lampLift: 60 };
