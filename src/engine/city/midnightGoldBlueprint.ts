import type { CityBlueprint, CityPlot } from "./cityBlueprint";

function crown(x: number, width: number, height: number): CityPlot {
  return {
    id: "crown", role: "landmark", district: "exchange",
    x, width, height, setback: 128, footprintDepth: 96,
    type: "stepped", material: "metal", facade: "banded", roof: "stepped",
  };
}

function quay(id: string, x: number, width: number, height: number): CityPlot {
  return {
    id, role: "support", district: "quay",
    x, width, height, setback: 36, footprintDepth: 52,
    type: "residential", material: "concrete", facade: "punched", roof: "flat",
  };
}

// 28 world units is a whole number of row pitches at every matrix size.
function tower(id: string, x: number, width: number, courses: number): CityPlot {
  return {
    id, role: "display", district: "exchange",
    x, width, height: 10 + 28 * courses, setback: 16, footprintDepth: 104,
    type: "modern-glass", material: "glass", facade: "curtain-glass", roof: "flat",
  };
}

/** U27a starting compositions. U27b owns visual tuning and product rollout. */
export const MIDNIGHT_GOLD_V1 = {
  version: 1, revision: 1, theme: "midnight-gold", worldHeight: 540,
  atmosphere: { hazeRgb: "224,186,130", hazeAlpha: 0.09, ambientScale: 1 },
  compositions: {
    landscape: {
      worldWidth: 1880, horizon: 0.78,
      camera: { maxZoom: 1.08, maxPanX: 0.04, maxPanY: 0.025 },
      skyline: [
        quay("west", 60, 124, 132), quay("bank", 202, 106, 244),
        crown(326, 148, 458),
        tower("west-hall", 504, 200, 12), tower("atrium", 720, 212, 14),
        tower("east-hall", 948, 200, 13), tower("arcade", 1164, 192, 11),
        quay("pier", 1380, 116, 206), quay("east", 1510, 112, 154),
        quay("ferry", 1690, 128, 106),
      ],
    },
    square: {
      worldWidth: 1060, horizon: 0.8,
      camera: { maxZoom: 1.06, maxPanX: 0.025, maxPanY: 0.02 },
      skyline: [
        quay("west", 28, 104, 162), crown(148, 116, 450),
        tower("west-hall", 282, 184, 12), tower("atrium", 478, 196, 14),
        tower("east-hall", 686, 184, 11), quay("east", 888, 132, 188),
      ],
    },
    portrait: {
      worldWidth: 600, horizon: 0.82,
      camera: { maxZoom: 1.05, maxPanX: 0.015, maxPanY: 0.03 },
      skyline: [
        crown(14, 88, 484), tower("atrium", 116, 186, 15),
        tower("east-hall", 314, 172, 12), quay("east", 498, 86, 152),
      ],
    },
  },
} as const satisfies CityBlueprint;
