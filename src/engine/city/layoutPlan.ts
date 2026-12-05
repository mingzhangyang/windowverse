import type { BuildingType, LayoutMode, Stratum } from "./city";

/** The display role is a geometry contract, not an architectural style.
 * Future theme planners may change decorative specs without inheriting the
 * glyph capacity requirement. Preserve original ordering and RNG consumption. */
interface BuildingDimensions {
  type: BuildingType;
  width: number;
  height: number;
}
export type DisplayBuildingSpec = BuildingDimensions & { isDisplay: true; stratum: "display" };
export type DecorativeBuildingSpec = BuildingDimensions & { isDisplay: false; stratum: Exclude<Stratum, "display"> };
export type BuildingSpec = DisplayBuildingSpec | DecorativeBuildingSpec;

export function planLayout(
    rnd: () => number,
    count: number,
    layout: LayoutMode,
  ): BuildingSpec[] {
    const types: BuildingType[] = [
      "modern-glass", "office", "residential", "twin",
      "stepped", "tower", "low-rise", "futuristic",
    ];
    const pick = () => types[Math.floor(rnd() * types.length)]!;
    const bg = (hMin = 90, hMax = 300): BuildingSpec => ({
      type: pick(),
      width: 40 + Math.floor(rnd() * 50),
      height: hMin + Math.floor(rnd() * (hMax - hMin)),
      isDisplay: false,
      stratum: "mid",
    });
    const display = (
      type: BuildingType,
      width: number,
      height: number,
    ): BuildingSpec => ({ type, width, height, isDisplay: true, stratum: "display" });

    switch (layout) {
      case "single-tower": {
        const specs: BuildingSpec[] = [];
        const nBg = Math.max(4, Math.floor(count / 3));
        for (let i = 0; i < nBg; i++) specs.push(bg(80, 240));
        specs.push(display("tower", 210, 470));
        for (let i = 0; i < nBg; i++) specs.push(bg(80, 240));
        return specs;
      }
      case "twin-towers": {
        const specs: BuildingSpec[] = [bg(80, 220)];
        const h = 420 + Math.floor(rnd() * 40);
        specs.push(display("twin", 128, h));
        specs.push(display("twin", 128, h - Math.floor(rnd() * 24)));
        specs.push(bg(80, 220), bg(80, 260));
        return specs;
      }
      case "continuous-group": {
        const specs: BuildingSpec[] = [bg(90, 260)];
        const n = 4 + Math.floor(rnd() * 2); // 4-5 display buildings
        for (let i = 0; i < n; i++)
          specs.push(display(pick(), 104 + Math.floor(rnd() * 16), 330 + Math.floor(rnd() * 90)));
        specs.push(bg(90, 260));
        return specs;
      }
      case "skyline":
      default: {
        const specs: BuildingSpec[] = [];
        const displayStart = Math.floor(count / 3);
        const displayCount = Math.max(3, Math.floor(count / 4));
        for (let i = 0; i < count; i++) {
          const isDisplay = i >= displayStart && i < displayStart + displayCount;
          if (isDisplay) {
            // Hero towers: wide enough (>=16 window cols) to carry a full
            // 16x16 glyph on ONE facade, so strokes are never split by a
            // building gap (spec §5.2).
            const width = 168 + Math.floor(rnd() * 40);
            const height = Math.max(320, 120 + Math.floor(rnd() * 260));
            specs.push(display(pick(), width, height));
          } else {
            specs.push(bg());
          }
        }
        return specs;
      }
    }
}
