import { describe, expect, it } from "vitest";
import { OPENING_MS, CITY_MS, HUSH_END_MS, CLOSING_MS, presentationAt, presentationDuration, presentationSeek } from "../../src/engine/animation/presentation";
import { bustleWeight, OFFICE_TYPES } from "../../src/engine/renderer/renderer";
import { ART_DIRECTION } from "../../src/engine/themes/artDirection";
import type { ThemeId } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";

describe("U18a city holds its breath", () => {
  it("separates the bustling city, hush, silence, text and return", () => {
    const at = (t: number) => presentationAt(t, 3000, false, true);
    const mid = (CITY_MS + HUSH_END_MS) / 2;
    expect(at(0)).toMatchObject({ phase: "city", ambientMix: 0, bustle: 1 });
    expect(at(CITY_MS)).toMatchObject({ phase: "hush", ambientMix: 0, bustle: 1 });
    expect(at(mid).ambientMix).toBeCloseTo(0.5);
    expect(at(mid).bustle).toBeCloseTo(0.5);
    expect(at(HUSH_END_MS)).toMatchObject({ phase: "silence", ambientMix: 1, bustle: 0 });
    expect(at(OPENING_MS)).toMatchObject({ phase: "letter", ambientMix: 1, contentMs: 0, bustle: 0 });
    expect(at(OPENING_MS + 3000)).toMatchObject({ phase: "return", ambientMix: 1, bustle: 0 });
    expect(at(OPENING_MS + 3000 + CLOSING_MS / 2).ambientMix).toBeCloseTo(0.5);
    expect(at(OPENING_MS + 3000 + CLOSING_MS)).toMatchObject({ phase: "done", ambientMix: 0, bustle: 0 });
    expect(presentationDuration(3000, false, true)).toBe(3000 + OPENING_MS + CLOSING_MS);
  });
  it("loops content without repeating the prologue and scrubs within the current pass", () => {
    const O = OPENING_MS;
    expect(presentationAt(O + 3000, 3000, true, true)).toMatchObject({ phase: "letter", cycle: 1, positionMs: O, ambientMix: 1, bustle: 0 });
    expect(presentationAt(O + 6000, 3000, true, true).cycle).toBe(2);
    expect(presentationSeek(0, O + 3100, 3000, true, true)).toBe(O + 3000);
    expect(presentationSeek(O + 500, O + 6100, 3000, true, true)).toBe(O + 6500);
    expect(presentationSeek(0, 1000, 3000, true, true)).toBe(0);
  });
  it("keeps a stable time axis for reduced motion and raw frame tools", () => {
    expect(presentationAt(HUSH_END_MS / 2, 3000, false, true, true).ambientMix).toBeCloseTo(0.5);
    expect(presentationAt(HUSH_END_MS, 3000, false, true, true)).toMatchObject({ ambientMix: 1, bustle: 0 });
    expect(presentationAt((CITY_MS + HUSH_END_MS) / 2, 3000, false, true, true).bustle).toBeCloseTo(0.5);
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
    for (const t of [0, CITY_MS, (CITY_MS + HUSH_END_MS) / 2, HUSH_END_MS, OPENING_MS - 1]) {
      const frame = e.frameAt(t).frame;
      expect(frame.textCount).toBe(0);
      expect(frame.firework).toBeUndefined();
      expect(e.transportAt(t)?.unit).toBeUndefined();
    }
    const normal = e.frameAt(0).frame.maxAmbientBrightness;
    expect(e.frameAt(HUSH_END_MS + 100).frame.maxAmbientBrightness).toBeLessThan(normal);
    const lit = OPENING_MS + e.schedule!.segments[0]!.enterMs + 10;
    expect(e.frameAt(lit).frame.textCount).toBeGreaterThan(0);
    const snapshot = e.frameAt(CITY_MS + 300).frame;
    e.seek(lit);
    expect(e.frameAt(CITY_MS + 300).frame).toEqual(snapshot);
    expect(e.frameAt(e.durationMs).frame.textCount).toBe(0);
    e.destroy();
  });

  const THEMES: ThemeId[] = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night"];
  const ambientLight = (f: { lit: Map<string, { brightness: number; isText: boolean }> }) => {
    let n = 0, sum = 0;
    for (const w of f.lit.values()) if (!w.isText && w.brightness > 0.01) { n++; sum += w.brightness; }
    return { n, sum };
  };
  it("opens on a brightly lit city in every theme, then the lights go out", async () => {
    for (const theme of THEMES) {
      const e = new CityLightEngineImpl(undefined, true);
      const cfg = createDefaultShowConfig();
      await e.load({ ...cfg, theme, scenes: [{ text: "A" }], playback: { ...cfg.playback, mode: "per-char", loop: false } });
      const busy = ambientLight(e.frameAt(0).frame);
      const hushed = ambientLight(e.frameAt(HUSH_END_MS).frame);
      expect(e.frameAt(0).frame.bustle, theme).toBe(1);
      expect(busy.n, theme).toBeGreaterThan(hushed.n * 1.5);
      expect(busy.sum, theme).toBeGreaterThan(hushed.sum * 4);
      // Lights go out one by one: the lit count never rises during the hush.
      let previous = Infinity;
      for (let t = CITY_MS; t <= HUSH_END_MS; t += 35) {
        const n = ambientLight(e.frameAt(t).frame).n;
        expect(n, `${theme} @${t}`).toBeLessThanOrEqual(previous);
        previous = n;
      }
      // Silence and the letter carry no prologue lights.
      expect(e.frameAt(HUSH_END_MS).frame.bustle).toBeUndefined();
      expect(e.frameAt(OPENING_MS + 10).frame.bustle).toBeUndefined();
      e.destroy();
    }
  });
  it("leaves raw content engines (poster, samples) without the prologue city", async () => {
    const e = new CityLightEngineImpl();
    await e.load(createDefaultShowConfig());
    expect(e.frameAt(0).frame.bustle).toBeUndefined();
    e.destroy();
  });
  it("reduced motion dims the extra lights together instead of switching them", () => {
    const opts = { occupancy: 1, brightness: 1 };
    let switched = 0;
    for (let c = 0; c < 200; c++) {
      const on = bustleWeight(0, 3, c, true, { ...opts, level: 1 });
      expect(on).toBe(1);
      expect(bustleWeight(0, 3, c, true, { ...opts, level: 0 })).toBe(0);
      expect(bustleWeight(0, 3, c, true, { ...opts, level: 0.4, fade: true })).toBeCloseTo(0.4);
      const half = bustleWeight(0, 3, c, true, { ...opts, level: 0.5 });
      if (half === 0 || half === 1) switched++;
      expect(half).toBeLessThanOrEqual(bustleWeight(0, 3, c, true, { ...opts, level: 0.6 }));
    }
    expect(switched).toBeGreaterThan(150); // most lamps are simply on or off
  });
  it("lights whole office floors in cool white, homes in warm rooms, like a night skyline", async () => {
    const e = new CityLightEngineImpl(undefined, true);
    const cfg = createDefaultShowConfig();
    await e.load({ ...cfg, theme: "midnight-gold", scenes: [{ text: "A" }], playback: { ...cfg.playback, mode: "per-char", loop: false } });
    const frame = e.frameAt(0).frame;
    const cool = ART_DIRECTION["midnight-gold"].bustle.cool;
    let fullFloors = 0, coolLit = 0, warmLit = 0;
    for (const b of e.city!.buildings) {
      for (let r = 0; r < b.windowRows; r++) {
        let lit = 0;
        for (let c = 0; c < b.windowCols; c++) {
          const w = frame.lit.get(`${b.id}:${r}:${c}`);
          if (!w || w.isText) continue;
          lit++;
          if (w.color === cool) coolLit++; else warmLit++;
        }
        if (OFFICE_TYPES.has(b.type) && b.windowCols >= 6 && lit >= b.windowCols * 0.9) fullFloors++;
      }
    }
    expect(fullFloors).toBeGreaterThan(10);
    expect(coolLit).toBeGreaterThan(100);
    expect(warmLit).toBeGreaterThan(coolLit * 0.5);
    // Painterly themes keep to warm gold.
    expect(ART_DIRECTION["starry-night"].bustle.coolShare).toBe(0);
    e.destroy();
  });
});
