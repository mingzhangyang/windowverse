import type { CityBlueprint, CityPlot } from "./cityBlueprint";
import type { NeonRoof } from "./neonArchitecture";

function tower(id: string, x: number, width: number, height: number, facing: -1 | 1,
  role: CityPlot["role"] = "support"): CityPlot {
  const station = role === "landmark";
  const display = role === "display";
  const neonRoof: NeonRoof = {
    kind: station || id === "atrium" ? "split" : "blade",
    rise: station ? 56 : display ? 28 : 38, facing,
  };
  return {
    id, role, district: station ? "interchange" : display ? "plaza" : "arcade",
    x, width, height, setback: station ? 68 : 22, footprintDepth: 72,
    type: "futuristic", material: display ? "glass" : "metal",
    facade: display ? "curtain-glass" : "banded", roof: "flat", neonRoof,
  };
}

// Opposing crowns frame the lower message plaza. The two stations stand
// in front of the guideway so the cars disappear into each interchange.
const camera = { maxZoom: 1.045, maxPanX: 0.014, maxPanY: 0.012 };
export const NEON_FUTURE_V1 = {
  version: 1, revision: 1, theme: "neon-future", worldHeight: 540,
  atmosphere: { hazeRgb: "154,100,213", hazeAlpha: 0.11, ambientScale: 0.76 },
  reflectionAlpha: 0.39,
  compositions: {
    landscape: {
      worldWidth: 1880, horizon: 0.77, camera, rail: { y: 0.225, slope: -0.056 },
      skyline: [
        tower("club", 12, 94, 196, 1), tower("lab", 120, 76, 318, -1),
        tower("west", 228, 116, 408, 1, "landmark"), tower("gate", 360, 92, 226, 1),
        tower("prism", 490, 208, 314, -1, "display"), tower("atrium", 714, 216, 286, 1, "display"),
        tower("forum", 946, 216, 286, -1, "display"), tower("spire", 1178, 208, 314, 1, "display"),
        tower("market", 1420, 90, 212, -1), tower("east", 1532, 100, 448, -1, "landmark"),
        tower("signal", 1654, 68, 354, 1), tower("pier", 1746, 120, 156, -1),
      ],
    },
    square: {
      worldWidth: 1060, horizon: 0.78, camera, rail: { y: 0.26, slope: -0.064 },
      skyline: [
        tower("lab", 12, 66, 240, -1), tower("west", 94, 98, 410, 1, "landmark"),
        tower("prism", 220, 196, 314, -1, "display"), tower("atrium", 432, 196, 286, 1, "display"),
        tower("spire", 644, 196, 314, 1, "display"),
        tower("east", 864, 92, 446, -1, "landmark"), tower("pier", 972, 76, 188, -1),
      ],
    },
    portrait: {
      worldWidth: 600, horizon: 0.80, camera, rail: { y: 0.335, slope: -0.078 },
      skyline: [
        tower("west", 6, 82, 408, 1, "landmark"),
        tower("prism", 102, 192, 286, -1, "display"), tower("spire", 308, 192, 314, 1, "display"),
        tower("east", 516, 78, 458, -1, "landmark"),
      ],
    },
  },
  poster: {
    worldWidth: 840, horizon: 0.79, camera, rail: { y: 0.29, slope: -0.07 },
    skyline: [
      tower("lab", 10, 66, 254, -1), tower("west", 86, 94, 412, 1, "landmark"),
      tower("prism", 206, 204, 286, -1, "display"), tower("spire", 428, 204, 314, 1, "display"),
      tower("east", 652, 98, 450, -1, "landmark"), tower("pier", 762, 68, 208, -1),
    ],
  },
} as const satisfies CityBlueprint;
