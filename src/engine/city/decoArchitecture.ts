import type { Building } from "./city";
import type { DecorativeBuildingSpec } from "./layoutPlan";

export interface DecoRoof {
  kind: "setback" | "lantern" | "finial";
  rise: number;
}

/** Carve a crown out of the old decorative facade envelope. The plot,
 * display layout, world scale and conservative firework obstacle stay fixed. */
export function planDecoTower(b: Building, rnd: () => number): {
  spec: DecorativeBuildingSpec; roof: DecoRoof; envelope: number;
} | null {
  if (b.isDisplay || b.stratum === "display" || b.width < 41 || b.height < 99) return null;
  const tall = b.height >= 155;
  const pick = rnd();
  const kind = !tall ? "setback" : pick < 0.40 ? "setback" : pick < 0.73 ? "lantern" : "finial";
  const rise = Math.min(b.height - 85, Math.round(Math.min(tall ? 52 : 20, b.width * (tall ? 0.48 : 0.24), b.height * 0.25)));
  const height = Math.min(b.height - rise, Math.max(85, Math.round(b.height * (0.80 + rnd() * 0.16))));
  return {
    spec: { type: "office", width: b.width, height, isDisplay: false, stratum: b.stratum },
    roof: { kind, rise },
    envelope: b.height + b.antennaHeight,
  };
}
