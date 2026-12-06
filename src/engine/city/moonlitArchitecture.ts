import type { Building } from "./city";
import type { DecorativeBuildingSpec } from "./layoutPlan";

export interface MoonlitRoof {
  kind: "needle" | "chamfer" | "terrace";
  rise: number;
}

/** A narrower tower in its original plot. Keep the old firework obstacle
 * rectangle (including height) even where the actual silhouette recedes.
 * This changes negative space, not the display grid or world scale. */
export function planMoonlitTower(b: Building, rnd: () => number): {
  spec: DecorativeBuildingSpec; x: number; roof: MoonlitRoof;
  envelope: number; span: { x: number; width: number };
} | null {
  if (b.isDisplay || b.stratum === "display" || b.width < 41 || b.height < 99) return null;
  // A decorative facade must still fit at least four columns and six rows.
  const width = Math.min(b.width, Math.max(41, Math.round(b.width * (0.60 + rnd() * 0.14))));
  const tall = b.height >= 155 && (b.height >= 220 || rnd() < 0.74);
  const kind = tall ? (rnd() < 0.55 ? "needle" : "chamfer") : "terrace";
  const rise = Math.min(b.height - 85, tall ? Math.min(28, Math.round(width * 0.40)) : 8);
  const height = Math.max(85, Math.min(b.height - rise, Math.round(tall
    ? b.height * (0.80 + rnd() * 0.16)
    : 85 + (b.height - 85) * (0.18 + rnd() * 0.16))));
  return {
    spec: { type: "office", width, height, isDisplay: false, stratum: b.stratum },
    x: b.x + (b.width - width) / 2,
    roof: { kind, rise },
    envelope: b.height + b.antennaHeight,
    span: { x: b.x, width: b.width },
  };
}
