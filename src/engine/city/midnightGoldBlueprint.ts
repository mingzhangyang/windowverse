import type { CityBlueprint, CityPlot } from "./cityBlueprint";

function crown(x: number, width: number, height: number): CityPlot {
  return {
    id: "crown", role: "landmark", district: "exchange",
    x, width, height, setback: 128, footprintDepth: 96,
    type: "stepped", material: "metal", facade: "banded", roof: "stepped",
    decoRoof: { kind: "finial", rise: 82 },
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
    decoRoof: id === "atrium" ? { kind: "setback", rise: 46 } : { kind: "lantern", rise: 18 },
  };
}

// The stepped atrium carries text. Its taller, narrower neighbour is always
// clear of it, leaving an open stretch of sky below the moon on the right.
export const MIDNIGHT_GOLD_V1 = {
  version: 1, revision: 1, theme: "midnight-gold", worldHeight: 540,
  atmosphere: { hazeRgb: "224,186,130", hazeAlpha: 0.09, ambientScale: 1 },
  poster: {
    worldWidth: 840, horizon: 0.79,
    camera: { maxZoom: 1.06, maxPanX: 0.02, maxPanY: 0.025 },
    skyline: [
      quay("west", 24, 76, 116), crown(119, 108, 398),
      tower("west-hall", 245, 176, 11), tower("atrium", 439, 188, 14),
      quay("pier", 648, 72, 184), quay("east", 730, 84, 106),
    ],
  },
  compositions: {
    landscape: {
      worldWidth: 1880, horizon: 0.755,
      camera: { maxZoom: 1.08, maxPanX: 0.04, maxPanY: 0.025 },
      skyline: [
        quay("west", 22, 96, 102), quay("bank", 132, 78, 192),
        quay("annex", 218, 84, 268),
        crown(326, 148, 392),
        tower("west-hall", 504, 200, 11), tower("gallery", 720, 196, 13),
        tower("atrium", 932, 216, 14), tower("east-hall", 1164, 192, 10),
        quay("pier", 1380, 116, 206), quay("east", 1510, 112, 154),
        quay("ferry", 1690, 110, 104), quay("boathouse", 1808, 68, 96),
      ],
    },
    square: {
      worldWidth: 1060, horizon: 0.775,
      camera: { maxZoom: 1.06, maxPanX: 0.025, maxPanY: 0.02 },
      skyline: [
        quay("west", 26, 88, 140), crown(128, 120, 394),
        tower("west-hall", 264, 178, 11), tower("atrium", 454, 196, 14),
        tower("east-hall", 662, 176, 10), quay("east", 892, 126, 138),
      ],
    },
    portrait: {
      worldWidth: 600, horizon: 0.805,
      camera: { maxZoom: 1.05, maxPanX: 0.015, maxPanY: 0.03 },
      skyline: [
        crown(8, 86, 426), tower("west-hall", 108, 172, 11),
        tower("atrium", 292, 188, 15), quay("east", 508, 82, 130),
      ],
    },
  },
} as const satisfies CityBlueprint;
