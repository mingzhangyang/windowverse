import type { CityBlueprint, CityPlot } from "./cityBlueprint";

function shed(id: string, x: number, width: number, height: number, display = false): CityPlot {
  return {
    id, x, width, height, district: display ? "terminal" : "docks",
    role: display ? "display" : "support", setback: display ? 38 : 12, footprintDepth: 92,
    type: display ? "office" : "low-rise", material: "metal", facade: "banded", roof: "flat",
    harborRoof: { kind: "warehouse", rise: display ? 28 : 18, bays: width >= 140 ? 3 : 2 },
  };
}

// Keep the gallery above even the tallest terminal and its clerestories.
// The empty strip to the west of the beacon is the harbour entrance.
function beacon(x: number, width: number, rise: number): CityPlot {
  return {
    id: "beacon", role: "landmark", district: "breakwater",
    x, width, height: 96, setback: 8, footprintDepth: 64,
    type: "low-rise", material: "concrete", facade: "punched", roof: "flat",
    harborRoof: { kind: "lighthouse", striped: true, rise },
  };
}

const camera = { maxZoom: 1.04, maxPanX: 0.02, maxPanY: 0.014 };
export const HARBOR_LIGHTS_V1 = {
  version: 1, revision: 1, theme: "harbor-lights", worldHeight: 540,
  reflectionAlpha: 0.36,
  atmosphere: { hazeRgb: "201,181,135", hazeAlpha: 0.11, ambientScale: 0.94 },
  compositions: {
    landscape: {
      worldWidth: 1880, horizon: 0.66, camera,
      skyline: [
        shed("drydock", 10, 152, 102), shed("customs", 176, 116, 154),
        shed("market", 304, 108, 126),
        shed("west", 440, 208, 258, true), shed("exchange", 660, 202, 286, true),
        shed("hall", 874, 202, 286, true), shed("east", 1088, 208, 258, true),
        shed("ferry", 1314, 114, 102), beacon(1546, 154, 318),
        shed("pilot", 1712, 150, 96),
      ],
    },
    square: {
      worldWidth: 1060, horizon: 0.68, camera,
      skyline: [
        shed("drydock", 12, 100, 110), shed("customs", 124, 72, 152),
        shed("west", 212, 192, 258, true), shed("hall", 416, 194, 286, true),
        shed("east", 622, 192, 258, true), beacon(902, 138, 322),
      ],
    },
    portrait: {
      worldWidth: 600, horizon: 0.72, camera,
      skyline: [
        shed("customs", 6, 62, 128), shed("west", 78, 188, 286, true),
        shed("east", 278, 188, 258, true), beacon(496, 98, 340),
      ],
    },
  },
  poster: {
    worldWidth: 840, horizon: 0.70, camera,
    skyline: [
      shed("drydock", 12, 86, 96), shed("customs", 108, 82, 150),
      shed("west", 204, 196, 286, true), shed("east", 412, 196, 258, true),
      beacon(684, 136, 330),
    ],
  },
} as const satisfies CityBlueprint;
