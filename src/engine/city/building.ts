import type { Building, BuildingType, Material, FacadeType, RoofType, WindowCell } from "./city";
import type { BuildingSpec } from "./layoutPlan";
import { WIN_W, WIN_H, GAP_X, GAP_Y, MARGIN_X, MARGIN_Y, PITCH_X, PITCH_Y, planWindowGrid } from "./windowGrid";

export const AMBIENT_COLORS = ["#ffd9a0", "#ffc98a", "#fff0c8", "#f7b267", "#ffe4b3"];

const TYPE_STYLE: Record<
  BuildingType,
  { material: Material; facade: FacadeType; roofs: RoofType[]; ambientLit: number }
> = {
  "modern-glass": { material: "glass", facade: "curtain-glass", roofs: ["flat", "crown", "antenna"], ambientLit: 0.16 },
  office: { material: "metal", facade: "grid", roofs: ["flat", "antenna"], ambientLit: 0.12 },
  residential: { material: "concrete", facade: "punched", roofs: ["flat"], ambientLit: 0.3 },
  twin: { material: "glass", facade: "curtain-glass", roofs: ["crown", "flat", "spire"], ambientLit: 0.16 },
  stepped: { material: "metal", facade: "banded", roofs: ["stepped"], ambientLit: 0.14 },
  tower: { material: "glass", facade: "curtain-glass", roofs: ["spire", "antenna"], ambientLit: 0.15 },
  "low-rise": { material: "concrete", facade: "punched", roofs: ["flat"], ambientLit: 0.32 },
  futuristic: { material: "metal", facade: "banded", roofs: ["crown", "spire"], ambientLit: 0.18 },
};

export function buildBuilding(
    rnd: () => number,
    id: string,
    x: number,
    spec: BuildingSpec,
  ): Building {
    const style = TYPE_STYLE[spec.type];
    const { width } = spec;
    const { cols, rows, height } = planWindowGrid(width, spec.height, spec.isDisplay);
    const roof =
      spec.type === "stepped"
        ? "stepped"
        : style.roofs[Math.floor(rnd() * style.roofs.length)]!;
    const antennaHeight =
      roof === "antenna" ? 26 + Math.floor(rnd() * 22) : roof === "spire" ? 20 + Math.floor(rnd() * 14) : 0;
    const depth =
      spec.stratum === "display" ? 0.55 + rnd() * 0.15 : spec.stratum === "foreground" ? 0.95 : 0.25 + rnd() * 0.3;
    const windows: WindowCell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = rnd() < style.ambientLit;
        windows.push({
          row: r,
          col: c,
          x: MARGIN_X + c * PITCH_X,
          y: MARGIN_Y + r * PITCH_Y,
          width: WIN_W,
          height: WIN_H,
          baseBrightness: lit ? 0.3 + rnd() * 0.45 : 0,
          currentBrightness: 0,
          targetBrightness: 0,
          color: AMBIENT_COLORS[Math.floor(rnd() * AMBIENT_COLORS.length)]!,
          animState: lit ? "ambient" : "off",
          isText: false,
          isDisplayCandidate: spec.isDisplay,
          ambientSeed: rnd(),
          ambientPeriodSec: 24 + rnd() * 66,
          ambientPhase: rnd() * Math.PI * 2,
        });
      }
    }
    return {
      id,
      x,
      y: 0,
      width,
      height,
      floors: rows,
      windowRows: rows,
      windowCols: cols,
      windowWidth: WIN_W,
      windowHeight: WIN_H,
      windowGapX: GAP_X,
      windowGapY: GAP_Y,
      type: spec.type,
      material: style.material,
      facade: style.facade,
      roof,
      antennaHeight,
      depth,
      stratum: spec.stratum,
      ambientLight: { level: style.ambientLit, tint: "#ffca7a" },
      isDisplay: spec.isDisplay,
      windows,
    };
}
