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
    skylineDensity: 1, skylineHeight: 1, skylineRoofStyle: "deco", distantRgb: "40,55,79", distantAlpha: 0.48,
    skyGlowX: 0.46, skyGlowAlpha: 0.13, edgeRgb: "159,183,214", edgeAlpha: 0.13,
    distantLightRgb: "236,192,119", distantLightAlpha: 0.16,
    waterRgb: "185,179,161", waterDetail: 0.64, weatherRgb: "171,193,222", shoreLight: 0.48,
    hush: 0.5, wallSpill: 0.28,
    atmosphere: 0.15, grain: 1,
  },
  "neon-future": {
    skylineDensity: 1.22, skylineHeight: 1.12, skylineRoofStyle: "blade", distantRgb: "65,40,96", distantAlpha: 0.52,
    skyGlowX: 0.62, skyGlowAlpha: 0.18, edgeRgb: "105,193,222", edgeAlpha: 0.18,
    distantLightRgb: "119,202,230", distantLightAlpha: 0.20,
    waterRgb: "140,150,222", waterDetail: 0.82, weatherRgb: "161,190,241", shoreLight: 0.38,
    hush: 0.58, wallSpill: 0.25,
    atmosphere: 0.16, grain: 0.85,
  },
  "moonlit-city": {
    skylineDensity: 0.74, skylineHeight: 0.98, skylineFill: 0.56, distantRgb: "61,76,99", distantAlpha: 0.44,
    skyGlowX: 0.70, skyGlowAlpha: 0.085, edgeRgb: "188,206,232", edgeAlpha: 0.13,
    distantLightRgb: "182,197,217", distantLightAlpha: 0.10,
    waterRgb: "166,190,222", waterDetail: 0.43, weatherRgb: "196,211,234", shoreLight: 0.23,
    hush: 0.5, wallSpill: 0.2,
    atmosphere: 0.17, grain: 1,
  },
  "winter-letter": {
    skylineDensity: 0.94, skylineHeight: 0.84, distantRgb: "79,65,85", distantAlpha: 0.45,
    skyGlowX: 0.37, skyGlowAlpha: 0.16, edgeRgb: "209,206,219", edgeAlpha: 0.14,
    distantLightRgb: "246,190,125", distantLightAlpha: 0.17,
    waterRgb: "165,187,216", waterDetail: 0.38, weatherRgb: "210,220,236", shoreLight: 0.43,
    hush: 0.55, wallSpill: 0.28,
    atmosphere: 0.19, grain: 0.9,
  },
  "harbor-lights": {
    skylineDensity: 0.78, skylineHeight: 0.79, distantRgb: "34,77,93", distantAlpha: 0.50,
    skyGlowX: 0.55, skyGlowAlpha: 0.17, edgeRgb: "143,188,207", edgeAlpha: 0.15,
    distantLightRgb: "230,200,145", distantLightAlpha: 0.16,
    waterRgb: "137,198,210", waterDetail: 1, weatherRgb: "154,196,218", shoreLight: 0.58,
    hush: 0.6, wallSpill: 0.25,
    atmosphere: 0.16, grain: 1,
  },
  "minimal-noir": {
    skylineDensity: 0.52, skylineHeight: 0.70, skylineFill: 0.48, skylineRoofStyle: "flat", distantRgb: "25,25,25", distantAlpha: 0.50,
    skyGlowX: 0.5, skyGlowAlpha: 0, edgeRgb: "146,146,146", edgeAlpha: 0.04,
    distantLightRgb: "160,160,160", distantLightAlpha: 0,
    waterRgb: "132,132,132", waterDetail: 0.13, weatherRgb: "177,177,177", shoreLight: 0.12,
    hush: 0.45, wallSpill: 0.14,
    atmosphere: 0.06, grain: 0,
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
