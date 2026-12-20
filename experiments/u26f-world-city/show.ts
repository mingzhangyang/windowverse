// The comparison letter: 鎏金水岸, “我想你了”, lit through a 15 s shot, the
// same show U26e and the U26c bench use for their production reference.
import { BLUEPRINT_THEMES, GOLD_LAYOUT } from "../../src/engine/city/city";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { createLetter, letterConfig } from "../../src/letter/document";

/** The six blueprint cities, by `?layout=` key. 午夜鎏金 is the default. */
export const LAYOUTS = {
  gold: GOLD_LAYOUT, winter: "winter-letter-v1", harbor: "harbor-lights-v1",
  neon: "neon-future-v1", noir: "minimal-noir-v1", moon: "moonlit-city-v1",
} as const satisfies Record<string, keyof typeof BLUEPRINT_THEMES>;
export type LayoutKey = keyof typeof LAYOUTS;

export const ASPECTS = { "16:9": 16 / 9, "1:1": 1, "9:16": 9 / 16, "4:5": 4 / 5 } as const;
export type AspectId = keyof typeof ASPECTS;

/** Canvas for an aspect with the given short side (720 → 1280×720, 720×1280 …). */
export function canvasSize(aspect: AspectId, short = 720): [number, number] {
  const a = ASPECTS[aspect];
  return a >= 1 ? [Math.round(short * a), short] : [short, Math.round(short / a)];
}

/** `aspect` only matters for the production reference; the world city is
 *  always built through worldConfig. */
export function quayShow(aspect: AspectId = "16:9", seedOffset = 0, layout: keyof typeof BLUEPRINT_THEMES = GOLD_LAYOUT): ShowConfig {
  const cfg = createDefaultShowConfig();
  cfg.seed += seedOffset;
  cfg.theme = BLUEPRINT_THEMES[layout];
  cfg.city.layout = layout;
  cfg.scenes = [{ text: "我想你了" }];
  cfg.camera.mode = "fixed";
  cfg.aspectRatio = aspect;
  Object.assign(cfg.playback, { mode: "whole", enter: "fade-in", hold: "static", exit: "fade", holdMs: 11500, loop: false });
  return cfg;
}

/** The U28b letter: “我想你了” from 午夜鎏金, signed 北, on the presentation
 *  clock (camera track 2, text fit 1). `aspect` only matters for the
 *  production reference; the world city always loads it through worldConfig. */
export function letterShow(aspect: AspectId = "16:9", lowMotion = false, layout: keyof typeof BLUEPRINT_THEMES = GOLD_LAYOUT): ShowConfig {
  const letter = createLetter(["我想你了"], 20261129);
  letter.theme = BLUEPRINT_THEMES[layout];
  letter.cityId = layout;
  letter.textFit = "1";
  letter.camera.track = "2";
  letter.sender = "北";
  letter.aspectRatio = aspect;
  letter.lowMotion = lowMotion;
  return letterConfig(letter);
}
