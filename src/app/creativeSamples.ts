// U2: fixed, language-independent samples for the editor's theme covers
// and preset preview. Never include the user's message, seed or draft.
import { createDefaultShowConfig, type ShowConfig, type ThemeId } from "../engine/config/showConfig";
import { createGlyphSnapshot, EmbeddedGlyphSource } from "../engine/glyph/glyph";
import { getPreset } from "../engine/animation/presets";
import { getTheme } from "../engine/themes/themes";
import { segmentTiming } from "../engine/animation/schedule";

export const SAMPLE_WIDTH = 384;
export const SAMPLE_HEIGHT = 216;

export interface SampleChoice {
  theme: ThemeId;
  preset: string;
  enter: string;
  hold: string;
  exit: string;
  lowMotion: boolean;
}

export function themeSampleChoice(theme: ThemeId): SampleChoice {
  const p = getPreset(getTheme(theme).preset);
  return { theme, preset: p.id, enter: p.enter, hold: p.hold, exit: p.exit, lowMotion: false };
}

export function sampleConfig(choice: SampleChoice): ShowConfig {
  const cfg = createDefaultShowConfig();
  const heart = "♡";
  // Morph needs a real, distinct successor. Give it a short static landing
  // and a final fade, rather than repeating a morph with no next unit.
  const scenes: ShowConfig["scenes"] = [{ text: heart }];
  if (choice.exit === "morph") scenes.push({ text: "★", durationMs: 500, hold: "static", exit: "fade" });
  const source = new EmbeddedGlyphSource();
  // At preview speed 1, even the fastest preset (0.8x phase duration)
  // needs at least 1667ms of effective hold for a safe heartbeat.
  // 2200ms * 0.8 = 1760ms; keep the engine's flash guard unchanged.
  const holdMs = choice.hold === "heartbeat" ? 2200 : 1400;
  return {
    ...cfg,
    seed: 42, title: heart, scenes,
    theme: choice.theme, aspectRatio: "16:9",
    city: { layout: "skyline", buildingCount: 18 },
    weather: { kind: "auto", intensity: 0 }, camera: { mode: "auto" },
    // Explicit snapshot avoids any dependency on the installed system font.
    glyphSnapshots: scenes.map(({ text }) => createGlyphSnapshot(source, text, cfg.typography.matrixSize, "embedded", cfg.glyphVersion)),
    playback: {
      ...cfg.playback, mode: "per-char", loop: false, speed: 1,
      preset: choice.preset, enter: choice.enter, hold: choice.hold, exit: choice.exit,
      enterMs: 900, holdMs, exitMs: 700, lowMotion: choice.lowMotion,
    },
  };
}

export function sampleStillTime(cfg: ShowConfig): number {
  const timing = segmentTiming(cfg, cfg.scenes[0]);
  return timing.enterMs + timing.holdMs * 0.5;
}

export function isCustomTriple(choice: SampleChoice): boolean {
  const p = getPreset(choice.preset);
  return choice.enter !== p.enter || choice.hold !== p.hold || choice.exit !== p.exit;
}
