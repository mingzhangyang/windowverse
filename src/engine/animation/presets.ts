// Animation combination presets (spec §7.4) — pure data. A preset fully
// determines the enter/hold/exit triple plus colorway hints and a timing
// scale (multiplies the configured phase durations). Per-scene or
// per-config explicit effect ids override the preset (see schedule.ts
// resolveTriple).
import type { AnimationTriple } from "./effects";

export interface AnimationPreset extends AnimationTriple {
  id: string;
  nameZh: string;
  nameEn: string;
  /** warm-gold default text color hint for the theme palette */
  colorway: string;
  /** multiplier applied to enter/hold/exit durations */
  timingScale: number;
}

export const ANIMATION_PRESETS: AnimationPreset[] = [
  { id: "romantic-letter", nameZh: "浪漫来信", nameEn: "Romantic Letter", enter: "random-converge", hold: "breathe", exit: "fade", colorway: "#ffe9b0", timingScale: 1 },
  { id: "city-awakens", nameZh: "城市苏醒", nameEn: "City Awakens", enter: "city-awakens", hold: "building-wave", exit: "layer-off", colorway: "#ffd98a", timingScale: 1.1 },
  { id: "future-pulse", nameZh: "未来脉冲", nameEn: "Future Pulse", enter: "radar-scan", hold: "stroke-flow", exit: "reverse-scan", colorway: "#b0f3ff", timingScale: 0.8 },
  { id: "midnight-confession", nameZh: "午夜告白", nameEn: "Midnight Confession", enter: "starfall", hold: "heartbeat", exit: "random-dissolve", colorway: "#ffc4d6", timingScale: 1.15 },
  { id: "starlight-blessing", nameZh: "星光祝福", nameEn: "Starlight Blessing", enter: "ripple", hold: "twinkle", exit: "ripple-contract", colorway: "#fff3d6", timingScale: 1 },
  { id: "festival", nameZh: "节日庆典", nameEn: "Festival", enter: "domino", hold: "color-cycle", exit: "particle-disintegrate", colorway: "#ffd166", timingScale: 0.9 },
  { id: "silent-memorial", nameZh: "静默纪念", nameEn: "Silent Memorial", enter: "sunrise", hold: "static", exit: "fade", colorway: "#dfe8ff", timingScale: 1.35 },
  { id: "poetic-night", nameZh: "诗意夜晚", nameEn: "Poetic Night", enter: "current", hold: "gradient-flow", exit: "gravity-fall", colorway: "#ffe4b3", timingScale: 1.2 },
];

export const PRESET_IDS = ANIMATION_PRESETS.map((p) => p.id);
export function getPreset(id: string | undefined): AnimationPreset {
  return ANIMATION_PRESETS.find((p) => p.id === id) ?? ANIMATION_PRESETS[0]!;
}
