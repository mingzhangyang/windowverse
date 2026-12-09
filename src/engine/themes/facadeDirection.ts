// Facade clarity: which material each theme builds its towers from, and how
// its night glass behaves. Visual-only: never moves a mapped window, never
// changes glyph colour or brightness.
import type { ThemeId } from "../config/showConfig";
import type { Material } from "../city/city";

export interface GlassProfile {
  /** Coating tints ("r,g,b"); each tower picks one by seed. */
  coats: readonly string[];
  /** How far the coating pulls the reflected sky toward its tint (0..1). */
  coatMix: number;
  /** Darkness of reflected neighbouring towers (alpha). */
  reflection: number;
  /** Peak alpha of the moon / bright-sky streak. */
  streak: number;
  /** Share of panes with a faint interior light (mid-ground only). */
  interior: number;
  /** Mullion colour ("r,g,b") and alpha. */
  frameRgb: string;
  frameAlpha: number;
}

export interface FacadeDirection {
  /** Material of the towers that carry the message (null = keep the city's). */
  displayMaterial: Material | null;
  /** Material forced on every other tower (null = keep the city's mix). */
  cityMaterial: Material | null;
  glass: GlassProfile;
}

const NIGHT_GLASS: GlassProfile = {
  coats: ["18,58,78", "22,40,92", "26,34,52"],
  coatMix: 0.33,
  reflection: 0.3,
  streak: 0.16,
  interior: 0.065,
  frameRgb: "170,195,220",
  frameAlpha: 0.15,
};

/** Theme direction (B): message towers are glass where the theme is a modern
 *  skyline; Midnight Gold keeps dark Art Deco stone around its glass core;
 *  Winter Letter stays a warm residential stone city; Noir is untouched. */
export const FACADE_DIRECTION: Record<ThemeId, FacadeDirection> = {
  "midnight-gold": {
    displayMaterial: "glass", cityMaterial: "concrete",
    glass: { ...NIGHT_GLASS, coats: ["20,44,72", "24,38,84", "30,36,52"], frameRgb: "206,182,138", frameAlpha: 0.13 },
  },
  "neon-future": {
    displayMaterial: "glass", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["16,58,80", "40,30,84", "20,46,70"], coatMix: 0.38, frameRgb: "125,205,225", frameAlpha: 0.17 },
  },
  "moonlit-city": {
    displayMaterial: "glass", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["30,52,76", "38,50,70", "26,42,64"], coatMix: 0.25, streak: 0.2, frameRgb: "190,206,226" },
  },
  "winter-letter": {
    displayMaterial: "concrete", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["40,50,72", "52,46,62"], coatMix: 0.25, streak: 0.12, frameRgb: "214,203,190", frameAlpha: 0.12 },
  },
  "harbor-lights": {
    displayMaterial: "glass", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["16,62,66", "20,52,72", "26,44,52"], coatMix: 0.36, frameRgb: "152,196,190" },
  },
  "minimal-noir": {
    displayMaterial: null, cityMaterial: null,
    glass: NIGHT_GLASS,
  },
};
