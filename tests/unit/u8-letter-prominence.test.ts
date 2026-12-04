// U8 · Letter prominence: the city holds its breath while a unit is lit,
// stronger text glow and wall spill, shimmer on the text reflection.
import { describe, it, expect, beforeAll } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { THEME_IDS } from "../../src/engine/themes/themes";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { HUSH_BETWEEN, HUSH_CEILING, hushedAmbientScale, hushLevelAt } from "../../src/engine/animation/hush";
import { buildSchedule, scheduleAt } from "../../src/engine/animation/schedule";
import { REFLECTION_GLOW_ALPHA, TEXT_GLOW_ALPHA, reflectionShimmer, type FrameResult } from "../../src/engine/renderer/renderer";
import { classicShowConfig } from "./classicShow";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

const base = classicShowConfig();
async function load(over: Partial<ShowConfig> = {}) {
  const e = new CityLightEngineImpl();
  await e.load({ ...base, ...over });
  return e;
}
function means(frame: FrameResult) {
  let ts = 0, tn = 0, as = 0, an = 0;
  for (const w of frame.lit.values()) {
    if (w.isText) { ts += w.brightness; tn++; } else { as += w.brightness; an++; }
  }
  return { text: tn ? ts / tn : 0, ambient: an ? as / an : 0, ambientSum: as };
}

describe("hush curve", () => {
  const sched = buildSchedule([
    { sceneIndex: 0, text: "a", kind: "unit", enterMs: 900, holdMs: 1400, exitMs: 700 },
    { sceneIndex: 1, text: "b", kind: "unit", enterMs: 900, holdMs: 1400, exitMs: 700 },
  ], false);
  const level = (t: number) => {
    const at = scheduleAt(sched, t);
    const i = at.segment.index;
    return hushLevelAt(at, i > 0, i < sched.segments.length - 1);
  };
  it("eases in over ~300 ms, holds, and half exhales between units", () => {
    expect(level(0)).toBe(0);
    expect(level(150)).toBeGreaterThan(0.3);
    expect(level(150)).toBeLessThan(0.7);
    expect(level(300)).toBeCloseTo(1);
    expect(level(1500)).toBe(1);
    // end of the first unit's exit meets the start of the next one's enter
    expect(level(2999.9)).toBeCloseTo(1 - HUSH_BETWEEN, 3);
    expect(level(3000)).toBeCloseTo(1 - HUSH_BETWEEN, 3);
    expect(level(3300)).toBeCloseTo(1);
    // the last unit's exit lets the city breathe out completely
    expect(level(5999.9)).toBeCloseTo(0, 3);
    expect(level(6000)).toBe(0);
  });
  it("is continuous (no jumps larger than a smooth 10 ms step)", () => {
    let prev = level(0);
    for (let t = 10; t <= 6000; t += 10) {
      const v = level(t);
      expect(Math.abs(v - prev)).toBeLessThan(0.08);
      prev = v;
    }
  });
  it("scales ambient to the theme's hush, under a text-relative ceiling", () => {
    expect(hushedAmbientScale(0.5, 0, 0.5, 1)).toBe(0.5);
    expect(hushedAmbientScale(0.5, 1, 0.5, 1)).toBeCloseTo(0.25);
    expect(hushedAmbientScale(1, 1, 0.6, 0.6)).toBeCloseTo(HUSH_CEILING * 0.6);
    expect(hushedAmbientScale(1, 1, 0.6, 0.3)).toBeCloseTo(HUSH_CEILING * 0.3);
    expect(hushedAmbientScale(0.1, 1, 0.6, 0.01)).toBeLessThanOrEqual(0.1);
  });
  it("every theme hushes to 45–60% and has a wall spill level", () => {
    for (const id of THEME_IDS) {
      const art = ART_DIRECTION[id];
      expect(art.hush).toBeGreaterThanOrEqual(0.45);
      expect(art.hush).toBeLessThanOrEqual(0.6);
      expect(art.wallSpill).toBeGreaterThanOrEqual(0);
      expect(art.wallSpill).toBeLessThanOrEqual(0.3);
    }
  });
});

describe("the city holds its breath", () => {
  it("during hold, glyph windows average ≥3× the other windows (every theme, ambient default and max)", async () => {
    const english: Partial<ShowConfig> = { scenes: [{ text: "Miss you ♡" }], playback: { ...base.playback, latinUnits: "word" } };
    for (const theme of THEME_IDS) {
      for (const [ambient, show] of [[base.lighting.ambient, {}], [1, {}], [base.lighting.ambient, english], [1, english]] as const) {
        const e = await load({ ...show, theme, lighting: { ...base.lighting, ambient } });
        for (const seg of e.schedule!.segments) {
          for (const p of [0.1, 0.5, 0.9]) {
            const m = means(e.frameAt(seg.startMs + seg.enterMs + seg.holdMs * p).frame);
            expect(m.text, `${theme} ambient ${ambient} "${seg.text}"`).toBeGreaterThanOrEqual(3 * m.ambient);
          }
        }
        e.destroy();
      }
    }
  });

  it("dims other windows while text is lit and returns after the show", async () => {
    const e = await load({ playback: { ...base.playback, loop: false } });
    const seg = e.schedule!.segments[0]!;
    const start = means(e.frameAt(0).frame);
    const hold = means(e.frameAt(seg.startMs + seg.enterMs + seg.holdMs / 2).frame);
    const end = means(e.frameAt(e.durationMs).frame);
    const ratio = hold.ambient / start.ambient;
    // same ambient windows breathe slowly; the hush dominates the change
    expect(ratio).toBeGreaterThan(ART_DIRECTION[base.theme].hush - 0.12);
    expect(ratio).toBeLessThan(ART_DIRECTION[base.theme].hush + 0.12);
    expect(end.ambient).toBeGreaterThan(hold.ambient * 1.4);
    e.destroy();
  });

  it("is deterministic across seeking (frame export and poster match the screen)", async () => {
    const e = await load();
    const times = [0, 120, 850, 2950, 3100, e.durationMs + 140];
    const first = times.map((t) => e.frameAt(t).frame);
    e.seek(7777);
    times.forEach((t, i) => expect(e.frameAt(t).frame).toEqual(first[i]));
    const fresh = await load();
    times.forEach((t, i) => expect(fresh.frameAt(t).frame).toEqual(first[i]));
    e.destroy();
    fresh.destroy();
  });

  it("hushes the city for firework words too", async () => {
    const e = await load({ scenes: [{ text: "wonderful" }], playback: { ...base.playback, latinUnits: "word", loop: false } });
    const seg = e.schedule!.segments[0]!;
    const before = means(e.frameAt(0).frame);
    const hold = e.frameAt(seg.startMs + seg.enterMs + seg.holdMs / 2).frame;
    expect(hold.firework).toBeTruthy();
    expect(means(hold).ambient).toBeLessThan(before.ambient * 0.75);
    e.destroy();
  });
});

describe("glow and reflection", () => {
  it("keeps the calibrated reflection-to-facade halo ratio", () => {
    expect(TEXT_GLOW_ALPHA).toBeGreaterThan(0.85);
    expect(REFLECTION_GLOW_ALPHA / TEXT_GLOW_ALPHA).toBeCloseTo(0.55 / 0.85);
  });
  it("shimmer is a sparse, bounded, closed-form glint", () => {
    let on = 0, n = 0;
    for (let t = 0; t < 4000; t += 40) {
      for (let x = 0; x < 400; x += 7) {
        const v = reflectionShimmer(x, 200, t, 1.8);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        expect(v).toBe(reflectionShimmer(x, 200, t, 1.8));
        n++;
        if (v > 0.02) on++;
      }
    }
    expect(on / n).toBeGreaterThan(0.05);
    expect(on / n).toBeLessThan(0.4);
  });
  it("renders the hushed frame with spill and shimmer on a real canvas", async () => {
    const canvas = createCanvas(640, 360);
    const e = new CityLightEngineImpl(canvas as never);
    await e.load({ ...base, camera: { mode: "fixed" } });
    const seg = e.schedule!.segments[0]!;
    for (const t of [0, seg.enterMs / 2, seg.startMs + seg.enterMs + seg.holdMs / 2, seg.endMs - 100]) e.renderAt(t);
    expect(e.rendererStats!.framesDrawn).toBe(4);
    e.destroy();
  });
});
