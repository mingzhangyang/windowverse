import type { Building } from "./city";
import type { DecorativeBuildingSpec } from "./layoutPlan";

export type HarborRoof =
  | { kind: "warehouse"; rise: number; bays: 2 | 3 }
  | { kind: "lighthouse"; rise: number; striped?: boolean };

const eligible = (b: Building) => !b.isDisplay && b.stratum !== "display" && b.width >= 41 && b.height >= 99;
const canHostLight = (b: Building) => eligible(b) && b.width >= 45 && b.height >= 130;

/** One landmark at most, chosen after aspect trimming. Prefer the taller
 * of the two outermost suitable plots; ties go to the leftmost. */
export function selectLighthousePlot(buildings: readonly Building[]): string | undefined {
  const candidates = buildings.filter(canHostLight);
  const left = candidates[0], right = candidates[candidates.length - 1];
  if (!left || !right) return undefined;
  return right.height > left.height ? right.id : left.id;
}

/** Rebuild only decorative plots. Keep their footprint and the previous
 * conservative firework envelope; the new structure fits below the old top.
 * Four columns and six rows require at least 41 x 85 world units. */
export function planHarborPlot(b: Building, lighthouse: boolean, rnd: () => number): {
  spec: DecorativeBuildingSpec; roof: HarborRoof; envelope: number;
} | null {
  if (!eligible(b)) return null;
  const light = lighthouse && canHostLight(b);
  const rise = light
    ? Math.min(86, b.height - 85, Math.max(42, Math.round(b.height * 0.42)))
    : Math.min(16, b.height - 85, Math.max(9, Math.round(b.width * 0.18)));
  const height = Math.min(b.height - rise, 90 + Math.floor(rnd() * (light ? 15 : 36)));
  const roof: HarborRoof = light ? { kind: "lighthouse", rise }
    : { kind: "warehouse", rise, bays: b.width >= 68 ? 3 : 2 };
  return {
    spec: { type: "low-rise", width: b.width, height, isDisplay: false, stratum: b.stratum as DecorativeBuildingSpec["stratum"] },
    roof,
    envelope: b.height + b.antennaHeight,
  };
}
