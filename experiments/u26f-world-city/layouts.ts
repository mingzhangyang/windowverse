import type { BLUEPRINT_THEMES } from "../../src/engine/city/city";

/** The six blueprint cities, by `?layout=` key. 午夜鎏金 is the default. */
export const LAYOUTS = {
  gold: "midnight-gold-v1", winter: "winter-letter-v1", harbor: "harbor-lights-v1",
  neon: "neon-future-v1", noir: "minimal-noir-v1", moon: "moonlit-city-v1",
} as const satisfies Record<string, keyof typeof BLUEPRINT_THEMES>;
export type LayoutKey = keyof typeof LAYOUTS;

/** Acceptance runs must never silently measure the fallback city. */
export function acceptanceLayout(value = "gold"): LayoutKey {
  if (!Object.hasOwn(LAYOUTS, value)) {
    throw new Error(`Invalid LAYOUT=${JSON.stringify(value)}. Expected one of: ${Object.keys(LAYOUTS).join(", ")}`);
  }
  return value as LayoutKey;
}
