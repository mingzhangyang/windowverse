// The classic per-character show: the engine default before scroll became
// the default playback mode (我 · 想 · 你 · 了 · ♡, one grapheme per scene,
// per-char). Tests of per-character mechanics — morphs, word units,
// fireworks, hush, sound cues, the camera's text guarantee — use it so they
// keep exercising what they were written for, whatever the default is.
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";

export function classicShowConfig(): ShowConfig {
  const cfg = createDefaultShowConfig();
  return {
    ...cfg,
    scenes: [..."我想你了♡"].map((text) => ({ text })),
    playback: { ...cfg.playback, mode: "per-char" },
  };
}
