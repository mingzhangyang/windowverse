import type { CityBlueprint, CityPlot } from "./cityBlueprint";

// The broad hip roofs carry text. Narrow gables step down to the station.
function house(id: string, x: number, width: number, height: number, rise: number,
  role: CityPlot["role"] = "support"): CityPlot {
  return {
    id, x, width, height, role, district: role === "display" ? "terrace" : "station",
    setback: role === "display" ? 24 : 56, footprintDepth: 52,
    type: "residential", material: "concrete", facade: "punched", roof: "flat",
    winterRoof: { kind: role === "display" ? "hip" : "gable", rise },
  };
}

const camera = { maxZoom: 1.04, maxPanX: 0.015, maxPanY: 0.012 };
export const WINTER_LETTER_V1 = {
  version: 1, revision: 1, theme: "winter-letter", worldHeight: 540,
  atmosphere: { hazeRgb: "218,198,196", hazeAlpha: 0.09, ambientScale: 1 },
  compositions: {
    landscape: {
      worldWidth: 1880, horizon: 0.735, camera,
      skyline: [
        house("lodge", 20, 108, 106, 38), house("inn", 142, 140, 150, 52),
        house("bakery", 294, 90, 112, 34), house("post", 398, 92, 194, 44),
        house("west", 512, 202, 258, 34, "display"), house("court", 728, 206, 286, 38, "display"),
        house("hall", 948, 208, 314, 42, "display"), house("east", 1170, 202, 258, 34, "display"),
        house("station", 1396, 138, 202, 64, "landmark"), house("cafe", 1544, 90, 142, 36),
        house("mill", 1644, 116, 164, 44), house("shed", 1772, 88, 96, 32),
      ],
    },
    square: {
      worldWidth: 1060, horizon: 0.755, camera,
      skyline: [
        house("inn", 14, 94, 110, 38), house("post", 118, 94, 172, 40),
        house("west", 228, 188, 258, 32, "display"), house("hall", 428, 204, 314, 42, "display"),
        house("east", 644, 188, 286, 34, "display"),
        house("station", 850, 116, 190, 58, "landmark"), house("shed", 974, 76, 104, 30),
      ],
    },
    portrait: {
      worldWidth: 600, horizon: 0.785, camera,
      skyline: [
        house("post", 6, 78, 154, 38), house("west", 96, 192, 286, 36, "display"),
        house("hall", 300, 194, 342, 44, "display"), house("station", 506, 88, 206, 46, "landmark"),
      ],
    },
  },
  poster: {
    worldWidth: 840, horizon: 0.765, camera,
    skyline: [
      house("inn", 10, 90, 108, 34), house("post", 112, 94, 168, 44),
      house("west", 218, 190, 286, 36, "display"), house("hall", 422, 196, 314, 40, "display"),
      house("station", 632, 116, 196, 58, "landmark"), house("shed", 758, 72, 98, 30),
    ],
  },
} as const satisfies CityBlueprint;
