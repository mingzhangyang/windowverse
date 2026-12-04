import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { buildSchedule, scheduleAt } from "../../src/engine/animation/schedule";
import { canPulseHush, hushScaleAt, hushedAmbientScale, meanLit } from "../../src/engine/animation/hush";
import { ambientBrightnessAt } from "../../src/engine/renderer/renderer";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import { classicShowConfig } from "./classicShow";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

const base = classicShowConfig();
const snapshot = (char: string, brightness: number) => ({
  char, size: 16, width: 16, height: 16, fontId: "test", glyphVersion: base.glyphVersion,
  data: Array<number>(256).fill(brightness),
});
const lighting = { ...base.lighting, ambient: 1 };
const normal = (e: CityLightEngineImpl) => 0.85 * e.theme.ambientScale;
const target = (e: CityLightEngineImpl, mean: number) =>
  hushedAmbientScale(normal(e), 1, ART_DIRECTION[e.theme.id].hush, mean);

// Recover the actual multiplier from a lit non-text window, factoring out
// its seeded, time-dependent ambient flicker (not just the abstract level).
function frameScale(e: CityLightEngineImpl, time: number): number {
  const { frame } = e.frameAt(time);
  for (const b of e.city!.buildings) for (const w of b.windows) {
    const lit = frame.lit.get(`${b.id}:${w.row}:${w.col}`);
    if (lit && !lit.isText) {
      const raw = ambientBrightnessAt(w.baseBrightness, w.ambientSeed, w.ambientPeriodSec, w.ambientPhase, time);
      if (raw > 0) return lit.brightness / raw;
    }
  }
  throw new Error("expected a lit ambient window");
}

describe("U8 ambient scale safety", () => {
  it("uses one shared actual scale at unlike glyph boundaries and loop wrap", async () => {
    const e = new CityLightEngineImpl();
    await e.load({ ...base, theme: "winter-letter", lighting,
      scenes: [{ text: "wonderful" }, { text: "\u2661" }], glyphSnapshots: [snapshot("\u2661", 0.25)],
      playback: { ...base.playback, latinUnits: "word", hold: "static", exit: "fade", loop: true } });
    const [first, second] = e.schedule!.segments;
    expect(e.units[0]!.kind).toBe("firework");
    expect(meanLit(e.units[1]!.map.placements.map(p => p.brightness), 1)).toBeCloseTo(0.25);
    const bright = target(e, 1), faint = target(e, 0.25);
    expect(bright - faint).toBeGreaterThan(0.2);
    expect(frameScale(e, 0)).toBeCloseTo(normal(e), 8);
    expect(frameScale(e, first!.startMs + first!.enterMs + first!.holdMs / 2)).toBeCloseTo(bright, 8);
    expect(frameScale(e, second!.startMs + second!.enterMs + second!.holdMs / 2)).toBeCloseTo(faint, 8);
    const shared = (normal(e) + bright) / 2;
    for (const boundary of [second!.startMs, e.durationMs, e.durationMs + second!.startMs]) {
      expect(frameScale(e, boundary - 0.01)).toBeCloseTo(shared, 6);
      expect(frameScale(e, boundary)).toBeCloseTo(shared, 8);
      expect(frameScale(e, boundary + 0.01)).toBeCloseTo(shared, 6);
    }
    e.destroy();
  });

  it("keeps a static text-relative ceiling on short schedules at every speed and across loops", async () => {
    const e = new CityLightEngineImpl();
    await e.load({ ...base, theme: "winter-letter", lighting, scenes: [{ text: "A" }, { text: "\u2661" }],
      glyphSnapshots: [snapshot("A", 1), snapshot("\u2661", 0.25)],
      playback: { ...base.playback, latinUnits: "letter", loop: true, hold: "static", enterMs: 120, holdMs: 120, exitMs: 120 } });
    expect(e.durationMs).toBe(720);
    expect(canPulseHush(e.schedule!)).toBe(false);
    for (const speed of [1, 4, 0.25, 2]) {
      e.setSpeed(speed);
      for (const t of [0, 120, 180, 359.99, 360, 360.01, 540, 719.99, 720, 720.01, 900]) {
        expect(frameScale(e, t)).toBeCloseTo(target(e, 0.25), 8);
      }
    }
    e.destroy();
  });

  it("suppresses hush modulation in both reduced-motion modes on a normal schedule", async () => {
    const e = new CityLightEngineImpl();
    const cfg = { ...base, theme: "winter-letter" as const, lighting, scenes: [{ text: "A" }, { text: "\u2661" }],
      glyphSnapshots: [snapshot("A", 1), snapshot("\u2661", 0.25)],
      playback: { ...base.playback, latinUnits: "letter" as const, loop: false, lowMotion: true } };
    await e.load(cfg);
    expect(canPulseHush(e.schedule!)).toBe(true);
    for (const mode of ["config", "engine"]) {
      if (mode === "engine") {
        await e.load({ ...cfg, playback: { ...cfg.playback, lowMotion: false } });
        e.lowMotion = true;
      }
      for (const t of [0, 100, 1500, 2999.99, 3000, 4500, e.durationMs]) {
        expect(frameScale(e, t)).toBeCloseTo(target(e, 0.25), 8);
      }
    }
    e.destroy();
  });

  it("uses the same scale at a scroll/unit boundary and reserves the maximum-speed period", () => {
    const sched = buildSchedule([
      { sceneIndex: 0, text: "scroll", kind: "scroll", enterMs: 0, holdMs: 2000, exitMs: 0 },
      { sceneIndex: 1, text: "unit", kind: "unit", enterMs: 400, holdMs: 600, exitMs: 334 },
    ], true);
    expect(canPulseHush(sched)).toBe(true);
    const at = (t: number) => {
      const a = scheduleAt(sched, t);
      return a.segment.index === 0 ? hushScaleAt(a, 1, 0.2, 0.5, 0.5) : hushScaleAt(a, 1, 0.5, 0.2, 0.2);
    };
    for (const t of [2000, sched.totalMs]) {
      expect(at(t - 0.01)).toBeCloseTo(0.75, 6);
      expect(at(t)).toBeCloseTo(0.75, 8);
      expect(at(t + 0.01)).toBeCloseTo(0.75, 6);
    }
    expect(canPulseHush(buildSchedule([{ sceneIndex: 0, text: "x", kind: "unit", enterMs: 400, holdMs: 600, exitMs: 333 }], true))).toBe(false);
  });
});
