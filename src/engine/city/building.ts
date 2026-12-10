import type { Building, BuildingType, Material, FacadeType, RoofType, WindowCell } from "./city";
import { mulberry32 } from "./city";
import type { BuildingSpec } from "./layoutPlan";
import { MARGIN_X, MARGIN_Y, CLASSIC_WINDOWS, planWindowGrid, type WindowMetrics } from "./windowGrid";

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
    m: WindowMetrics = CLASSIC_WINDOWS,
    /** U18d: window count of the classic grid this building replaces */
    classicCells?: number,
  ): Building {
    const style = TYPE_STYLE[spec.type];
    const { width } = spec;
    const { cols, rows, height } = planWindowGrid(width, spec.height, spec.isDisplay, m);
    const roof =
      spec.type === "stepped"
        ? "stepped"
        : style.roofs[Math.floor(rnd() * style.roofs.length)]!;
    const antennaHeight =
      roof === "antenna" ? 26 + Math.floor(rnd() * 22) : roof === "spire" ? 20 + Math.floor(rnd() * 14) : 0;
    const depth =
      spec.stratum === "display" ? 0.55 + rnd() * 0.15 : spec.stratum === "foreground" ? 0.95 : 0.25 + rnd() * 0.3;
    // U18d: finer panes draw from their own per-building stream. The city
    // stream is advanced exactly as the classic 16-matrix grid would advance
    // it, so roofs, depths, gaps and every later building are identical at
    // every matrix size: the same seed gives the same skyline.
    let winRnd = rnd;
    if (m.scale !== 1) {
      const grid = planWindowGrid(width, spec.height, spec.isDisplay);
      const cells = classicCells ?? grid.rows * grid.cols;
      let key = 0;
      for (let i = 0; i < cells; i++) {
        const v = rnd();
        if (i === 0) key = Math.floor(v * 4294967296);
        if (v < style.ambientLit) rnd();
        rnd(); rnd(); rnd(); rnd();
      }
      winRnd = mulberry32(`${id}|u18d-panes|${key}`);
    }
    const windows: WindowCell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = winRnd() < style.ambientLit;
        windows.push({
          row: r,
          col: c,
          x: MARGIN_X + c * m.pitchX,
          y: MARGIN_Y + r * m.pitchY,
          width: m.winW,
          height: m.winH,
          baseBrightness: lit ? 0.3 + winRnd() * 0.45 : 0,
          currentBrightness: 0,
          targetBrightness: 0,
          color: AMBIENT_COLORS[Math.floor(winRnd() * AMBIENT_COLORS.length)]!,
          animState: lit ? "ambient" : "off",
          isText: false,
          isDisplayCandidate: spec.isDisplay,
          ambientSeed: winRnd(),
          ambientPeriodSec: 24 + winRnd() * 66,
          ambientPhase: winRnd() * Math.PI * 2,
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
      windowWidth: m.winW,
      windowHeight: m.winH,
      windowGapX: m.gapX,
      windowGapY: m.gapY,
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
