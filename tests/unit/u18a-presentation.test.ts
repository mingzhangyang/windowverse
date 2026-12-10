import { describe, expect, it } from "vitest";
import { OPENING_MS, CLOSING_MS, presentationAt, presentationDuration, presentationSeek } from "../../src/engine/animation/presentation";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";

describe("U18a city holds its breath", () => {
  it("separates the normal city, hush, silence, text and return", () => {
    const at = (t: number) => presentationAt(t, 3000, false, true);
    expect(at(0)).toMatchObject({ phase: "city", ambientMix: 0 });
    expect(at(1200)).toMatchObject({ phase: "hush", ambientMix: 0 });
    expect(at(1500).ambientMix).toBeCloseTo(0.5);
    expect(at(1800)).toMatchObject({ phase: "silence", ambientMix: 1 });
    expect(at(2000)).toMatchObject({ phase: "letter", ambientMix: 1, contentMs: 0 });
    expect(at(5000)).toMatchObject({ phase: "return", ambientMix: 1 });
    expect(at(5800).ambientMix).toBeCloseTo(0.5);
    expect(at(6600)).toMatchObject({ phase: "done", ambientMix: 0 });
    expect(presentationDuration(3000, false, true)).toBe(3000 + OPENING_MS + CLOSING_MS);
  });
  it("loops content without repeating the prologue and scrubs within the current pass", () => {
    expect(presentationAt(5000, 3000, true, true)).toMatchObject({ phase: "letter", cycle: 1, positionMs: 2000, ambientMix: 1 });
    expect(presentationAt(8000, 3000, true, true).cycle).toBe(2);
    expect(presentationSeek(0, 5100, 3000, true, true)).toBe(5000);
    expect(presentationSeek(2500, 8100, 3000, true, true)).toBe(8500);
    expect(presentationSeek(0, 1000, 3000, true, true)).toBe(0);
  });
  it("keeps a stable time axis for reduced motion and raw frame tools", () => {
    expect(presentationAt(900, 3000, false, true, true).ambientMix).toBeCloseTo(0.5);
    expect(presentationAt(1800, 3000, false, true, true).ambientMix).toBe(1);
    expect(presentationDuration(3000, false, false)).toBe(3000);
    expect(presentationAt(0, 3000, false, false).phase).toBe("letter");
  });
  it("records a looped show as one finite pass including the return", async () => {
    const e = new CityLightEngineImpl(undefined, true);
    const cfg = createDefaultShowConfig();
    await e.load({ ...cfg, scenes: [{ text: "A" }], playback: { ...cfg.playback, mode: "per-char", loop: true } });
    const contentMs = e.schedule!.totalMs;
    const returnStart = OPENING_MS + contentMs;
    expect(e.durationMs).toBe(returnStart);
    expect(e.momentAt(returnStart).cycle).toBe(1);
    e.singlePass = true;
    expect(e.looping).toBe(false);
    expect(e.durationMs).toBe(returnStart + CLOSING_MS);
    expect(e.momentAt(returnStart + CLOSING_MS / 2)).toMatchObject({ phase: "return", ambientMix: 0.5 });
    expect(e.transportAt(returnStart)?.unit).toBeUndefined();
    expect(e.frameAt(e.durationMs).frame.textCount).toBe(0);
    e.singlePass = false;
    expect(e.looping).toBe(true);
    expect(e.durationMs).toBe(returnStart);
    e.destroy();
  });
  it("renders no facade text or fireworks before the reveal, and reproduces sought frames", async () => {
    const e = new CityLightEngineImpl(undefined, true);
    const cfg = createDefaultShowConfig();
    await e.load({ ...cfg, scenes: [{ text: "A" }], playback: { ...cfg.playback, mode: "per-char", loop: false } });
    for (const t of [0, 1200, 1500, 1800, 1999]) {
      const frame = e.frameAt(t).frame;
      expect(frame.textCount).toBe(0);
      expect(frame.firework).toBeUndefined();
      expect(e.transportAt(t)?.unit).toBeUndefined();
    }
    const normal = e.frameAt(0).frame.maxAmbientBrightness;
    expect(e.frameAt(1900).frame.maxAmbientBrightness).toBeLessThan(normal);
    const lit = OPENING_MS + e.schedule!.segments[0]!.enterMs + 10;
    expect(e.frameAt(lit).frame.textCount).toBeGreaterThan(0);
    const snapshot = e.frameAt(1500).frame;
    e.seek(lit);
    expect(e.frameAt(1500).frame).toEqual(snapshot);
    expect(e.frameAt(e.durationMs).frame.textCount).toBe(0);
    e.destroy();
  });
});
