// Facade clarity: which material each theme builds its towers from, and how
// its night glass behaves. Visual-only: never moves a mapped window, never
// changes glyph colour or brightness.
import type { ThemeId } from "../config/showConfig";
import type { Building, City, Material } from "../city/city";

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
  /** Overall value of the reflected sky (1 = as reflected). */
  value: number;
  /** U19a: extra value on the message towers. Night curtain walls read
   *  near-black in photographs; a pale shaft read as grey graph paper and
   *  took contrast from the letter. */
  displayValue: number;
  /** U19a: mullion strength on the message towers (× frameAlpha). At the
   *  finer glyph pitch a light line in every pane gap became a texture. */
  displayFrame: number;
  /** Mullion colour ("r,g,b") and alpha. */
  frameRgb: string;
  frameAlpha: number;
}

/** Non-glass (stone / metal) walls at night: pulled toward the sky's own
 *  hue and value so they sit in the scene instead of reading as grey card,
 *  warmed at the foot by street light, with recessed (dark) windows. */
export interface StoneProfile {
  /** Alpha of the sky-upper tone laid over the wall (hue cohesion). */
  cool: number;
  /** Alpha of black laid over the wall (night value). */
  darken: number;
  /** Peak alpha of the warm street bounce at the foot of the wall. */
  bounce: number;
}

/** Floodlight on crowns, from below: colour ("r,g,b") and strength on the
 *  message towers; `city` scales it for every other tower. */
export interface CrownLight { rgb: string; amount: number; city: number }

export interface FacadeDirection {
  /** Material of the towers that carry the message (null = keep the city's). */
  displayMaterial: Material | null;
  /** Material forced on every other tower (null = keep the city's mix). */
  cityMaterial: Material | null;
  glass: GlassProfile;
  stone: StoneProfile;
  crown: CrownLight;
}

const NIGHT_GLASS: GlassProfile = {
  coats: ["18,58,78", "22,40,92", "26,34,52"],
  coatMix: 0.33,
  reflection: 0.3,
  streak: 0.16,
  interior: 0.065,
  value: 1,
  displayValue: 0.66,
  displayFrame: 0.55,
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
    // U19a: darker night stone so lit rooms read, and Art Deco crowns
    // floodlit gold across the whole skyline, as on Manhattan's.
    stone: { cool: 0.2, darken: 0.4, bounce: 0.12 },
    crown: { rgb: "222,172,96", amount: 0.5, city: 0.9 },
  },
  "neon-future": {
    displayMaterial: "glass", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["16,58,80", "40,30,84", "20,46,70"], coatMix: 0.38, frameRgb: "125,205,225", frameAlpha: 0.17 },
    stone: { cool: 0.22, darken: 0.22, bounce: 0.06 },
    crown: { rgb: "104,210,232", amount: 0.3, city: 0.5 },
  },
  "moonlit-city": {
    displayMaterial: "glass", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["30,52,76", "38,50,70", "26,42,64"], coatMix: 0.25, streak: 0.2, value: 0.8, frameRgb: "190,206,226" },
    stone: { cool: 0.18, darken: 0.2, bounce: 0.04 },
    crown: { rgb: "186,204,226", amount: 0.2, city: 0.6 },
  },
  "winter-letter": {
    displayMaterial: "concrete", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["40,50,72", "52,46,62"], coatMix: 0.25, streak: 0.12, frameRgb: "214,203,190", frameAlpha: 0.12 },
    stone: { cool: 0.12, darken: 0.22, bounce: 0.12 },
    crown: { rgb: "236,184,126", amount: 0.24, city: 0.6 },
  },
  "harbor-lights": {
    displayMaterial: "glass", cityMaterial: null,
    glass: { ...NIGHT_GLASS, coats: ["16,62,66", "20,52,72", "26,44,52"], coatMix: 0.36, frameRgb: "152,196,190" },
    stone: { cool: 0.2, darken: 0.24, bounce: 0.09 },
    crown: { rgb: "227,189,128", amount: 0.26, city: 0.55 },
  },
  "minimal-noir": {
    displayMaterial: null, cityMaterial: null,
    glass: NIGHT_GLASS,
    stone: { cool: 0, darken: 0, bounce: 0 },
    crown: { rgb: "0,0,0", amount: 0, city: 0 },
  },
  "painted-night": {
    // Old-town stucco walls, painted in the night's own teal, warm at the foot.
    displayMaterial: "concrete", cityMaterial: "concrete",
    glass: { ...NIGHT_GLASS, coats: ["24,84,98", "30,70,92"], coatMix: 0.3, frameRgb: "176,214,212", frameAlpha: 0.12 },
    stone: { cool: 0.66, darken: 0.1, bounce: 0.2 },
    crown: { rgb: "240,170,90", amount: 0.08, city: 0.5 },
  },
  "starry-night": {
    // A village under the swirling sky: blue-washed walls, warm at the foot.
    displayMaterial: "concrete", cityMaterial: "concrete",
    glass: { ...NIGHT_GLASS, coats: ["24,40,96", "30,50,110"], coatMix: 0.3, frameRgb: "150,186,226", frameAlpha: 0.12 },
    stone: { cool: 0.6, darken: 0.2, bounce: 0.05 },
    crown: { rgb: "246,206,96", amount: 0.06, city: 0.5 },
  },
};

/** Authored plots own their finish; procedural layouts retain theme overrides. */
export function resolveFacadeStyle(city: City, b: Building, theme: ThemeId) {
  const direction = FACADE_DIRECTION[theme];
  const material = city.blueprint ? b.material
    : (b.isDisplay ? direction.displayMaterial : direction.cityMaterial) ?? b.material;
  // Legacy Deco ornament is deliberately unchanged. Authored curtain walls
  // keep their glass frame, punched walls their recesses, and banded walls
  // receive horizontal spandrels without unrelated vertical pilasters.
  const decoTreatment = !city.blueprint ? "full"
    : b.facade === "banded" ? "bands" : "none";
  return { material, decoTreatment } as const;
}
