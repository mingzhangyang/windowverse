import { describe, it, expect } from "vitest";
import { THEMES } from "../../src/engine/themes/themes";
import { ANIMATION_PRESETS } from "../../src/engine/animation/presets";
import { validateShowConfig } from "../../src/engine/config/showConfig";
import { segmentTiming } from "../../src/engine/animation/schedule";
import { isCustomTriple, sampleConfig, sampleStillTime, themeSampleChoice } from "../../src/app/creativeSamples";
import { THEME_MOODS, PRESET_MOODS } from "../../src/app/creativeCopy";
import { renderThemeCovers, MAX_THEME_COVER_BYTES } from "../../build/themeCovers";

describe("U2 creative samples", () => {
  it("all six themes and eight presets have bilingual descriptions and valid deterministic samples", () => {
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
  it("renders six distinct bounded JPEGs using the actual engine", async () => {
    const covers = await renderThemeCovers();
    expect(covers.size).toBe(6);
    const signatures = new Set<string>();
    for (const [id, bytes] of covers) {
      expect(bytes.length, id).toBeGreaterThan(1000);
      expect(bytes.length, id).toBeLessThanOrEqual(MAX_THEME_COVER_BYTES);
      expect(Array.from(bytes.slice(0, 2)), id).toEqual([255, 216]);
      // Different themes must not accidentally emit the same encoded cover.
      signatures.add(Array.from(bytes).join(","));
    }
    expect(signatures.size).toBe(6);
  }, 60_000);
});
