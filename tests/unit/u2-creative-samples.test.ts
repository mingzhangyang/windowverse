import { describe, it, expect } from "vitest";
import { THEMES } from "../../src/engine/themes/themes";
import { ANIMATION_PRESETS } from "../../src/engine/animation/presets";
import { validateShowConfig } from "../../src/engine/config/showConfig";
import { HOLD_IDS, safeHoldEffect } from "../../src/engine/animation/effects";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { effectiveTimelineMs, resolveTriple, segmentTiming } from "../../src/engine/animation/schedule";
import { isCustomTriple, sampleConfig, sampleStillTime, themeSampleChoice } from "../../src/app/creativeSamples";
import { THEME_MOODS, PRESET_MOODS } from "../../src/app/creativeCopy";
import { renderThemeCovers, MAX_THEME_COVER_BYTES } from "../../build/themeCovers";

describe("U2 creative samples", () => {
  it("all eight themes and eight presets have bilingual descriptions and valid deterministic samples", () => {
    for (const theme of THEMES) {
      const choice = themeSampleChoice(theme.id);
      const a = sampleConfig(choice), b = sampleConfig(choice);
      expect(a).toEqual(b);
      expect(a.glyphSnapshots?.[0]?.char).toBe("♡");
      expect(a.scenes).toEqual([{ text: "♡" }]);
      expect(a.playback.loop).toBe(false);
      expect(a.weather.kind).toBe("auto");
      expect(a.camera.mode).toBe("auto");
      expect(validateShowConfig(a).ok).toBe(true);
      expect(THEME_MOODS[theme.id].nameEn).not.toBe("");
      const timing = segmentTiming(a, a.scenes[0]);
      expect(sampleStillTime(a)).toBeGreaterThan(timing.enterMs);
      expect(sampleStillTime(a)).toBeLessThan(timing.enterMs + timing.holdMs);
    }
    for (const preset of ANIMATION_PRESETS) {
      expect(PRESET_MOODS[preset.id]?.nameEn).toBeTruthy();
      const choice = { ...themeSampleChoice("midnight-gold"), preset: preset.id, enter: preset.enter, hold: preset.hold, exit: preset.exit };
      expect(isCustomTriple(choice)).toBe(false);
      expect(validateShowConfig(sampleConfig(choice)).ok).toBe(true);
    }
    expect(isCustomTriple({ ...themeSampleChoice("midnight-gold"), enter: "fade-in" })).toBe(true);
  });
  it("preserves each selected hold effect after preset scaling at preview speed", () => {
    for (const preset of ANIMATION_PRESETS) {
      for (const hold of HOLD_IDS) {
        const choice = { ...themeSampleChoice("midnight-gold"), preset: preset.id, enter: preset.enter, hold, exit: preset.exit };
        const cfg = sampleConfig(choice);
        const timing = segmentTiming(cfg, cfg.scenes[0]);
        const effective = resolveTriple(cfg, cfg.scenes[0]);
        expect(cfg.playback.speed).toBe(1);
        expect(effective.hold).toBe(hold);
        expect(safeHoldEffect(effective.hold, timing.holdMs, cfg.playback.speed ?? 1), `${preset.id}/${hold}`).toBe(hold);
      }
    }
  });
  it("morphs the heart into a distinct embedded star in one bounded pass", async () => {
    for (const preset of ANIMATION_PRESETS) {
      const choice = { ...themeSampleChoice("midnight-gold"), preset: preset.id, enter: preset.enter, hold: "heartbeat", exit: "morph" };
      const cfg = sampleConfig(choice);
      expect(validateShowConfig(cfg).ok).toBe(true);
      expect(cfg).toEqual(sampleConfig(choice));
      expect(cfg.playback.loop).toBe(false);
      expect(cfg.scenes.map(s => s.text)).toEqual(["♡", "★"]);
      expect(cfg.glyphSnapshots?.map(s => s.char)).toEqual(["♡", "★"]);
      expect(cfg.glyphSnapshots?.[0]?.data).not.toEqual(cfg.glyphSnapshots?.[1]?.data);
      expect(effectiveTimelineMs(cfg)).toBeLessThanOrEqual(8000);
      expect(resolveTriple(cfg, cfg.scenes[1]).exit).toBe("fade");
    }
    const cfg = sampleConfig({ ...themeSampleChoice("midnight-gold"), hold: "heartbeat", exit: "morph" });
    const engine = new CityLightEngineImpl();
    try {
      await engine.load(cfg);
      expect(engine.units.map(u => u.text)).toEqual(["♡", "★"]);
      const first = engine.schedule!.segments[0]!;
      const [heart, star] = engine.units;
      const keyOf = (p: { buildingId: string; row: number; col: number }) => `${p.buildingId}:${p.row}:${p.col}`;
      const heartKeys = new Set(heart!.map.placements.map(keyOf));
      const nextOnly = star!.map.placements.filter(p => !heartKeys.has(keyOf(p)) && p.brightness > 0.5).map(keyOf);
      expect(nextOnly.length).toBeGreaterThan(0);
      const start = engine.frameAt(first.startMs + first.enterMs + first.holdMs);
      const transition = engine.frameAt(first.startMs + first.enterMs + first.holdMs + first.exitMs * 0.75);
      expect(transition.phase.phase).toBe("exit");
      expect(nextOnly.every(key => !start.frame.lit.get(key)?.isText)).toBe(true);
      expect(nextOnly.some(key => transition.frame.lit.get(key)?.isText)).toBe(true);
      expect(engine.durationMs).toBeLessThanOrEqual(8000);
    } finally { engine.destroy(); }
  });
  it("renders eight distinct bounded JPEGs using the actual engine", async () => {
    const covers = await renderThemeCovers();
    expect(covers.size).toBe(8);
    const signatures = new Set<string>();
    for (const [id, bytes] of covers) {
      expect(bytes.length, id).toBeGreaterThan(1000);
      expect(bytes.length, id).toBeLessThanOrEqual(MAX_THEME_COVER_BYTES);
      expect(Array.from(bytes.slice(0, 2)), id).toEqual([255, 216]);
      // Different themes must not accidentally emit the same encoded cover.
      signatures.add(Array.from(bytes).join(","));
    }
    expect(signatures.size).toBe(8);
  }, 60_000);
});
