import type { Building } from "./city";
import type { DecorativeBuildingSpec } from "./layoutPlan";

export interface NeonRoof {
  kind: "cantilever" | "blade" | "split";
  rise: number;
  facing: -1 | 1;
}

/** Offset a decorative core inside its existing plot. A cantilever may
 * use the entire original plot above the core, but not the next building's
 * space. Preserve the old obstacle span and height for firework placement. */
export function planNeonTower(b: Building, rnd: () => number): {
  spec: DecorativeBuildingSpec; x: number; roof: NeonRoof;
  envelope: number; span: { x: number; width: number };
} | null {
  if (b.isDisplay || b.stratum === "display" || b.width < 41 || b.height < 99) return null;
  const facing = rnd() < 0.5 ? -1 : 1;
  const style = rnd();
  const kind = b.width >= 55 && b.height >= 150 && style < 0.48 ? "cantilever"
    : style < 0.76 ? "blade" : "split";
  const fraction = kind === "cantilever" ? 0.64 + rnd() * 0.08 : 0.82 + rnd() * 0.12;
  const width = Math.min(b.width, Math.max(41, Math.round(b.width * fraction)));
  const slack = b.width - width;
  // Low caps: a crown is a finish on the tower, not a second volume.
  const rise = Math.min(b.height - 85, kind === "cantilever"
    ? Math.min(24, Math.max(14, Math.round(b.height * 0.10)))
    : kind === "blade" ? Math.min(22, Math.max(10, Math.round(b.width * 0.26)))
      : Math.min(20, Math.max(10, Math.round(b.height * 0.09))));
  const height = Math.max(85, Math.min(b.height - rise, Math.round(b.height * (0.78 + rnd() * 0.20))));
  return {
    spec: { type: "futuristic", width, height, isDisplay: false, stratum: b.stratum },
    x: b.x + Math.round(slack * (facing === 1 ? 0.20 : 0.80)),
    roof: { kind, rise, facing },
    envelope: b.height + b.antennaHeight,
    span: { x: b.x, width: b.width },
  };
}
