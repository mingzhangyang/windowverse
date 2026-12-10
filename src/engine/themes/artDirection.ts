// U3: composition and architectural finishing, separate from ShowConfig.
import type { ThemeId } from "../config/showConfig";
import { mulberry32 } from "../city/city";

export interface ArtDirection {
  /** Fine, distant architecture only: never moves mapped facade windows. */
  skylineDensity: number;
  skylineHeight: number;
  /** Optional reduction of distant building width within its slot. */
  skylineFill?: number;
  /** Blade/deco replace steps; flat suppresses all distant roof ornaments. */
  skylineRoofStyle?: "blade" | "flat" | "deco";
  distantRgb: string;
  distantAlpha: number;
  skyGlowX: number;
  skyGlowAlpha: number;
  edgeRgb: string;
  edgeAlpha: number;
  distantLightRgb: string;
  distantLightAlpha: number;
  waterRgb: string;
  waterDetail: number;
  weatherRgb: string;
  shoreLight: number;
  /** U8 "the city holds its breath": ambient window level (fraction of
   *  normal) while a unit is lit. 0.45–0.60; busier cities keep more. */
  hush: number;
  /** U18a "灯火通明": the bustling city of the prologue, before it hushes.
   *  occupancy ≈ extra share of facade windows lit (clustered by floor and
   *  suite); brightness = their level (0..1). Restrained themes keep less. */
  bustle: { occupancy: number; brightness: number; cool: string; coolShare: number };
  /** U19a "the city keeps living": share (0..1) of the prologue's lit
   *  suites that stay on, after hours, on the mid-ground towers through the
   *  letter. Their mean brightness follows the hushed ambient windows, so
   *  the letter keeps its ≥3× lead; only the number of lit rooms grows. */
  afterHours: number;
  /** U19a night life around the message, all decorative (never windows):
   *  `distant` = the far city's carpet of lights and `skyGlow` = the light
   *  dome it throws on the sky (fractions of the prologue level);
   *  `street` = waterfront lamps, traffic and their water streaks (alpha);
   *  `edge` = share of mid-ground towers with a lit LED corner or crown. */
  nightLife: { distant: number; skyGlow: number; street: number; traffic: number; edge: number; edgeRgb: string; accentRgb: string };
  /** U8: warm light spilled on the wall around lit text (alpha at full). */
  wallSpill: number;
  /** U12 aerial perspective: peak haze over the farthest mid-ground tower
   *  (alpha of the theme's air colour; display towers get none). */
  atmosphere: number;
  /** U12 facade grain strength (× the per-material base); 0 = none. */
  grain: number;
}

/** Deliberately distinct emotional palettes. RGB triplets are used only
 * for decorative light, never for the glyph color or brightness mapping. */
export const ART_DIRECTION: Record<ThemeId, ArtDirection> = {
  "midnight-gold": {
    skylineDensity: 1, skylineHeight: 1, skylineRoofStyle: "deco", distantRgb: "47,61,82", distantAlpha: 0.48,
    skyGlowX: 0.46, skyGlowAlpha: 0.13, edgeRgb: "194,177,146", edgeAlpha: 0.13,
    distantLightRgb: "225,181,111", distantLightAlpha: 0.16,
    waterRgb: "177,177,172", waterDetail: 0.64, weatherRgb: "164,184,211", shoreLight: 0.48,
    hush: 0.5, wallSpill: 0.17,
    bustle: { occupancy: 0.46, brightness: 0.9, cool: "#eef3ff", coolShare: 0.45 },
    afterHours: 0.5, nightLife: { distant: 0.62, skyGlow: 0.45, street: 0.9, traffic: 0.8, edge: 0.34, edgeRgb: "255,214,150", accentRgb: "255,190,110" },
    atmosphere: 0.15, grain: 1,
  },
  "neon-future": {
    skylineDensity: 1.22, skylineHeight: 1.12, skylineRoofStyle: "blade", distantRgb: "65,51,90", distantAlpha: 0.52,
    skyGlowX: 0.62, skyGlowAlpha: 0.18, edgeRgb: "127,188,205", edgeAlpha: 0.18,
    distantLightRgb: "133,193,208", distantLightAlpha: 0.20,
    waterRgb: "132,163,193", waterDetail: 0.82, weatherRgb: "163,185,216", shoreLight: 0.38,
    hush: 0.58, wallSpill: 0.16,
    bustle: { occupancy: 0.5, brightness: 0.92, cool: "#c9f4ff", coolShare: 0.6 },
    afterHours: 0.55, nightLife: { distant: 0.7, skyGlow: 0.55, street: 0.85, traffic: 0.9, edge: 0.5, edgeRgb: "120,230,255", accentRgb: "236,120,220" },
    atmosphere: 0.16, grain: 0.85,
  },
  "moonlit-city": {
    skylineDensity: 0.74, skylineHeight: 0.98, skylineFill: 0.56, distantRgb: "71,87,108", distantAlpha: 0.44,
    skyGlowX: 0.70, skyGlowAlpha: 0.085, edgeRgb: "180,199,220", edgeAlpha: 0.13,
    distantLightRgb: "174,190,208", distantLightAlpha: 0.10,
    waterRgb: "165,186,208", waterDetail: 0.43, weatherRgb: "190,207,225", shoreLight: 0.23,
    hush: 0.5, wallSpill: 0.13,
    bustle: { occupancy: 0.34, brightness: 0.8, cool: "#e4edff", coolShare: 0.55 },
    afterHours: 0.38, nightLife: { distant: 0.5, skyGlow: 0.32, street: 0.7, traffic: 0.5, edge: 0.24, edgeRgb: "214,228,255", accentRgb: "190,210,240" },
    atmosphere: 0.17, grain: 1,
  },
  "winter-letter": {
    skylineDensity: 0.94, skylineHeight: 0.84, distantRgb: "95,77,87", distantAlpha: 0.45,
    skyGlowX: 0.37, skyGlowAlpha: 0.16, edgeRgb: "214,203,190", edgeAlpha: 0.14,
    distantLightRgb: "236,184,126", distantLightAlpha: 0.17,
    waterRgb: "177,190,204", waterDetail: 0.38, weatherRgb: "216,222,231", shoreLight: 0.43,
    hush: 0.55, wallSpill: 0.18,
    bustle: { occupancy: 0.48, brightness: 0.88, cool: "#fff0da", coolShare: 0.15 },
    afterHours: 0.5, nightLife: { distant: 0.58, skyGlow: 0.4, street: 0.85, traffic: 0.55, edge: 0.12, edgeRgb: "255,214,160", accentRgb: "255,196,130" },
    atmosphere: 0.19, grain: 0.9,
  },
  "harbor-lights": {
    skylineDensity: 0.78, skylineHeight: 0.79, distantRgb: "45,86,87", distantAlpha: 0.50,
    skyGlowX: 0.55, skyGlowAlpha: 0.17, edgeRgb: "152,184,179", edgeAlpha: 0.15,
    distantLightRgb: "227,189,128", distantLightAlpha: 0.16,
    waterRgb: "142,190,183", waterDetail: 1, weatherRgb: "163,194,197", shoreLight: 0.58,
    hush: 0.6, wallSpill: 0.16,
    bustle: { occupancy: 0.42, brightness: 0.88, cool: "#e8f4ff", coolShare: 0.4 },
    afterHours: 0.48, nightLife: { distant: 0.62, skyGlow: 0.45, street: 1, traffic: 0.7, edge: 0.26, edgeRgb: "170,240,225", accentRgb: "255,206,140" },
    atmosphere: 0.16, grain: 1,
  },
  "minimal-noir": {
    skylineDensity: 0.52, skylineHeight: 0.70, skylineFill: 0.48, skylineRoofStyle: "flat", distantRgb: "29,29,29", distantAlpha: 0.50,
    skyGlowX: 0.5, skyGlowAlpha: 0, edgeRgb: "136,136,136", edgeAlpha: 0.04,
    distantLightRgb: "160,160,160", distantLightAlpha: 0,
    waterRgb: "146,146,146", waterDetail: 0.13, weatherRgb: "177,177,177", shoreLight: 0.12,
    hush: 0.45, wallSpill: 0.14,
    bustle: { occupancy: 0.12, brightness: 0.72, cool: "#f0f0f0", coolShare: 0.5 },
    afterHours: 0.2, nightLife: { distant: 0.18, skyGlow: 0, street: 0.35, traffic: 0, edge: 0, edgeRgb: "200,200,200", accentRgb: "200,200,200" },
    atmosphere: 0.06, grain: 0,
  },
  "painted-night": {
    skylineDensity: 0.86, skylineHeight: 0.80, distantRgb: "34,96,112", distantAlpha: 0.46,
    skyGlowX: 0.40, skyGlowAlpha: 0.15, edgeRgb: "176,214,212", edgeAlpha: 0.16,
    distantLightRgb: "246,178,92", distantLightAlpha: 0.20,
    waterRgb: "160,206,204", waterDetail: 0.86, weatherRgb: "184,220,222", shoreLight: 0.66,
    hush: 0.55, wallSpill: 0.15,
    bustle: { occupancy: 0.42, brightness: 0.84, cool: "#ffd98a", coolShare: 0 },
    afterHours: 0.45, nightLife: { distant: 0.45, skyGlow: 0.3, street: 0.8, traffic: 0, edge: 0, edgeRgb: "255,200,120", accentRgb: "255,190,100" },
    atmosphere: 0.14, grain: 1.15,
  },
  "starry-night": {
    skylineDensity: 0.70, skylineHeight: 0.62, skylineFill: 0.7, distantRgb: "26,44,98", distantAlpha: 0.55,
    skyGlowX: 0.5, skyGlowAlpha: 0.10, edgeRgb: "150,186,226", edgeAlpha: 0.14,
    distantLightRgb: "250,210,90", distantLightAlpha: 0.24,
    waterRgb: "150,180,226", waterDetail: 0.9, weatherRgb: "170,196,230", shoreLight: 0.6,
    hush: 0.55, wallSpill: 0.16,
    bustle: { occupancy: 0.42, brightness: 0.84, cool: "#ffd98a", coolShare: 0 },
    afterHours: 0.42, nightLife: { distant: 0.42, skyGlow: 0.25, street: 0.75, traffic: 0, edge: 0, edgeRgb: "255,220,120", accentRgb: "255,210,100" },
    atmosphere: 0.12, grain: 1.1,
  },
};

export type SkylineRoof = "flat" | "step" | "mast" | "blade" | "deco";
export interface DistantBuilding {
  /** All coordinates are normalized to the viewport, not CSS pixels. */
  x: number;
  width: number;
  height: number;
  roof: SkylineRoof;
  tier: 0 | 1;
  /** Sparse decorative lamps, unrelated to the show's text. */
  lamps: number;
  /** Position within the facade, used for the rooftop/lamp details. */
  detail: number;
}

/** A bounded, two-tier skyline plan. Depends on aspect, not resolution,
 * and consumes an independent seeded RNG: it cannot perturb city geometry.
 * The background is composed in height-relative units so a 384px cover,
 * a portrait stage, and a 4K export have the same visual scale. */
export function planDistantSkyline(seed: number, aspect: number, art: ArtDirection): DistantBuilding[] {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const result: DistantBuilding[] = [];
  for (const tier of [0, 1] as const) {
    const rand = mulberry32(`${seed}|u3-distant|${tier}`);
    const count = Math.max(5, Math.min(38, Math.round(ratio * art.skylineDensity * (tier === 0 ? 13 : 9))));
    const weights = Array.from({ length: count }, () => 0.65 + rand() * 0.7);
    const sum = weights.reduce((a, b) => a + b, 0);
    let left = -0.018;
    for (let i = 0; i < count; i++) {
      const slot = weights[i]! / sum * 1.036;
      const width = slot * (0.76 + rand() * 0.21) * (art.skylineFill ?? 1);
      const cluster = 0.72 + 0.28 * Math.sin((i / Math.max(1, count - 1)) * Math.PI);
      const height = (tier === 0 ? 0.095 + rand() * 0.10 : 0.125 + rand() * 0.13) * art.skylineHeight * cluster;
      const roofPick = rand();
      result.push({
        x: art.skylineFill === undefined ? left : left + (slot - width) / 2, width, height, tier,
        roof: art.skylineRoofStyle === "flat" ? "flat" : roofPick < 0.16 ? "mast" : roofPick < 0.46 ? (art.skylineRoofStyle ?? "step") : "flat",
        lamps: tier === 1 && art.distantLightAlpha > 0 ? Math.floor(rand() * 3) : 0,
        detail: rand(),
      });
      left += slot;
    }
  }
  return result;
}
