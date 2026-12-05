import type { Building } from "./city";
import type { DecorativeBuildingSpec } from "./layoutPlan";

export interface WinterRoof {
  kind: "gable" | "hip";
  rise: number;
}

/** Recompose only the non-message buildings inside their existing plots.
 * Keep the old roof obstacle envelope for the firework layout: the new roof
 * never reaches above it, so the same words retain their exact sky targets. */
export function planWinterHouse(b: Building, rnd: () => number): {
  spec: DecorativeBuildingSpec; roof: WinterRoof; envelope: number;
} | null {
  // Six decorative rows need 85 world units; four columns need 41.
  // Leave undersized legacy plots alone rather than drawing outside them.
  if (b.isDisplay || b.stratum === "display" || b.width < 41 || b.height < 98) return null;
  const rise = Math.min(28, Math.round(b.width * 0.30), b.height - 85);
  const height = Math.min(b.height - rise, Math.round(85 + (b.height - 85) * (0.34 + rnd() * 0.29)));
  const kind = rnd() < 0.58 ? "gable" : "hip";
  return {
    spec: { type: height < 126 ? "low-rise" : "residential", width: b.width, height, isDisplay: false, stratum: b.stratum },
    roof: { kind, rise },
    envelope: b.height + b.antennaHeight,
  };
}
