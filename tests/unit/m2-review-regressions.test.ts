import { describe, expect, it, vi } from "vitest";
import { createDefaultShowConfig, validateShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { safeHoldEffect, MAX_FLASH_HZ, MAX_PLAYBACK_SPEED, TWINKLE_PERIOD_MS } from "../../src/engine/animation/effects";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { effectiveTimelineMs } from "../../src/engine/animation/schedule";
import { morphPlacements } from "../../src/engine/animation/animator";
import { easeInOut } from "../../src/engine/animation/effects";
import type { MapResult } from "../../src/engine/mapping/mapper";
import { classicShowConfig } from "./classicShow";

describe("M2 review regressions", () => {
  it("rejects empty effective segments at validation, sharing and engine load", async () => {
    for (const [mode, text] of [["per-word", "|"], ["per-word", "   "], ["per-line", "\n|"]] as const) {
      const c = classicShowConfig();
      c.scenes = [{ text }];
      Object.assign(c.playback, { mode, segmentSeparator: "|" });
      expect(validateShowConfig(c).ok).toBe(false);
      await expect(encodeShowConfig(c)).rejects.toThrow("no playback segments");
      const raw = btoa(unescape(encodeURIComponent(JSON.stringify(c)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      await expect(decodeShowConfig("raw." + raw)).rejects.toThrow("no playback segments");
      await expect(new CityLightEngineImpl().load(c)).rejects.toThrow("no playback segments");
    }
  });
  it("bounds expanded, fallback, override and scroll timelines", async () => {
    const c = classicShowConfig();
    c.scenes = [{ text: "A".repeat(100), durationMs: 10000 }];
    Object.assign(c.playback, { enterMs: 10000, holdMs: 10000, exitMs: 10000 });
    c.city.layout = "single-tower";
    for (const mode of ["per-char", "whole", "per-word", "per-line"] as const) {
      c.playback.mode = mode;
      expect(validateShowConfig(c).ok).toBe(false);
      await expect(encodeShowConfig(c)).rejects.toThrow("timeline");
      await expect(new CityLightEngineImpl().load(c)).rejects.toThrow("timeline");
    }
    c.playback.mode = "scroll";
    c.scenes = [{ text: "A".repeat(500) }];
    c.typography.matrixSize = 48;
    expect(validateShowConfig(c).ok).toBe(false);
    c.scenes = [{ text: "ABC" }];
    const e = new CityLightEngineImpl();
    await e.load(c);
    expect(e.durationMs).toBe(effectiveTimelineMs(c));
    e.destroy();
  });
  it("applies real-time hold safety at maximum and changed speeds", async () => {
    expect(1000 * MAX_PLAYBACK_SPEED / TWINKLE_PERIOD_MS).toBeLessThanOrEqual(MAX_FLASH_HZ);
    for (const effect of ["breathe", "heartbeat", "twinkle", "gradient-flow", "building-wave", "color-cycle", "stroke-flow"] as const)
      expect(safeHoldEffect(effect, 1, 4)).toBe("static");
    const c = classicShowConfig();
    c.scenes = [{ text: "我" }];
    Object.assign(c.playback, { enter: "fade-in", hold: "breathe", holdMs: 400, speed: 1 });
    const e = new CityLightEngineImpl();
    await e.load(c);
    const t = c.playback.enterMs + 300;
    const before = e.frameAt(t).frame;
    expect(safeHoldEffect("breathe", 400, 1)).toBe("breathe");
    e.setSpeed(4);
    expect(safeHoldEffect("breathe", 400, 4)).toBe("static");
    expect(e.frameAt(t).frame.maxTextBrightness).toBeGreaterThan(before.maxTextBrightness);
    e.destroy();
  });
  it("keeps target strokes lit across morph boundaries including wrap", async () => {
    const c = classicShowConfig();
    c.scenes = [{ text: "我" }, { text: "想" }];
    Object.assign(c.playback, { enter: "fade-in", hold: "static", exit: "morph" });
    const e = new CityLightEngineImpl();
    await e.load(c);
    const lit = (t: number) => new Map([...e.frameAt(t).frame.lit].filter(([, w]) => w.isText).map(([k, w]) => [k, w.brightness]));
    expect(lit(0).size).toBe(0);
    for (const boundary of [e.schedule!.segments[0]!.endMs, e.durationMs]) {
      const before = lit(boundary - 0.001), at = lit(boundary);
      expect(at.size).toBeGreaterThan(0);
      expect([...at.keys()].sort()).toEqual([...before.keys()].sort());
      for (const [k, brightness] of at) expect(brightness).toBeCloseTo(before.get(k)!, 4);
    }
    e.destroy();
  });
  it("blends overlapping faint and strong morph windows continuously", () => {
    const map = (values: number[]): MapResult => ({
      placements: values.map((brightness, col) => ({ buildingId: "b", row: 0, col, brightness })),
      fallback: "none", reason: "", usedCols: values.length, usedRows: 1,
    });
    const a = map([0.8, 0.06, 0.07, 1]);
    const b = map([0.06, 0.9, 0.09, 1]);
    for (const p of [0, 0.001, 0.05, 0.1, 0.5, 0.9, 0.999, 1]) {
      const result = morphPlacements(a, b, p);
      expect(result).toHaveLength(4);
      for (let i = 0; i < 3; i++) {
        const t = easeInOut(p);
        const expected = a.placements[i]!.brightness * (1 - t) + b.placements[i]!.brightness * t;
        expect(result.find(w => w.col === i)!.brightness).toBeCloseTo(expected, 10);
      }
      expect(result.find(w => w.col === 3)!.brightness).toBe(1);
    }
  });
  it("preserves incoming loop morph when seeking, but replay starts cold", async () => {
    const c = classicShowConfig();
    c.scenes = [{ text: "我" }, { text: "想" }];
    Object.assign(c.playback, { loop: true, enter: "fade-in", hold: "static", exit: "morph" });
    const e = new CityLightEngineImpl();
    await e.load(c);
    const at = e.durationMs * 2 + e.schedule!.segments[0]!.enterMs * 0.1;
    const expected = e.frameAt(at).frame;
    expect(expected.maxTextBrightness).toBeGreaterThan(0);
    e.seek(at);
    expect(e.elapsedMs).toBe(at);
    expect(e.lastFrame?.lit).toEqual(expected.lit);
    e.seek(0);
    expect(e.lastFrame?.maxTextBrightness).toBe(0);
    e.seek(at);
    expect(e.lastFrame?.lit).toEqual(expected.lit);
    e.replay();
    expect(e.lastFrame?.maxTextBrightness).toBe(0);
    e.destroy();
  });
  it("bounds transport position across cycles and non-loop end", async () => {
    const c = classicShowConfig();
    const e = new CityLightEngineImpl();
    await e.load(c);
    let now = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      e.play();
      now += e.durationMs * 3.5;
      expect(e.positionMs).toBeCloseTo(e.durationMs / 2);
      e.setSpeed(4);
      expect(e.positionMs).toBeCloseTo(e.durationMs / 2);
      e.pause();
      c.playback.loop = false;
      await e.load(c);
      e.play();
      now += e.durationMs * 2;
      expect(e.elapsedMs).toBe(e.durationMs);
      expect(e.positionMs).toBe(e.durationMs);
      expect(e.transportAt(e.elapsedMs)?.phase).toBe("done");
    } finally { clock.mockRestore(); e.destroy(); }
  });
  it("keeps preset text color with explicit phase overrides", async () => {
    const c = classicShowConfig();
    c.scenes = [{ text: "我" }];
    Object.assign(c.playback, { preset: "future-pulse", enter: "fade-in", hold: "static", exit: "fade" });
    const e = new CityLightEngineImpl();
    await e.load(c);
    const text = [...e.frameAt(e.schedule!.segments[0]!.enterMs + 1).frame.lit.values()].filter(w => w.isText);
    expect(text.length).toBeGreaterThan(0);
    expect(text.every(w => w.color === "#b0f3ff")).toBe(true);
    e.destroy();
  });
});
