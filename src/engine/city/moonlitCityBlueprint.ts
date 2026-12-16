import type { CityBlueprint, CityPlot } from "./cityBlueprint";
import type { MoonlitRoof } from "./moonlitArchitecture";

function ridge(id: string, x: number, width: number, height: number, kind: MoonlitRoof["kind"] = "terrace"): CityPlot {
  const summit = kind === "needle";
  return {
    id, role: summit ? "landmark" : "support", district: summit ? "summit" : "hillside",
    x, width, height, setback: summit ? 120 : 56, footprintDepth: 52,
    type: "office", material: "concrete", facade: "grid", roof: "flat",
    moonlitRoof: { kind, rise: summit ? 62 : kind === "chamfer" ? 24 : 9 },
  };
}

// Drop by whole courses so one line of light can span the entire slope.
function step(id: string, x: number, width: number, courses: number): CityPlot {
  return {
    id, role: "display", district: "stairs", x, width, height: 10 + 28 * courses,
    setback: 18, footprintDepth: 80, type: "office", material: "glass", facade: "grid", roof: "flat",
    moonlitRoof: { kind: "terrace", rise: 12 },
  };
}

const camera = { maxZoom: 1.045, maxPanX: 0.018, maxPanY: 0.012 };
export const MOONLIT_CITY_V1 = {
  version: 1, revision: 1, theme: "moonlit-city", worldHeight: 540,
  atmosphere: { hazeRgb: "166,192,223", hazeAlpha: 0.105, ambientScale: 0.85 },
  compositions: {
    landscape: {
      worldWidth: 1880, horizon: 0.76, camera, moon: { x: 0.742, y: 0.255, radius: 2.95 },
      skyline: [
        ridge("west", 12, 96, 180), ridge("arch", 118, 74, 260, "chamfer"),
        ridge("gate", 207, 60, 328), ridge("spire", 288, 92, 402, "needle"),
        ridge("court", 390, 76, 368, "chamfer"),
        step("upper", 486, 198, 13), step("library", 698, 194, 12),
        step("arcade", 906, 194, 10), step("lower", 1114, 190, 9),
        ridge("steps", 1316, 88, 184), ridge("quay", 1412, 92, 124),
        ridge("pier", 1512, 74, 96), ridge("east", 1640, 82, 136),
        ridge("watch", 1738, 64, 205, "chamfer"), ridge("end", 1814, 58, 142),
      ],
    },
    square: {
      worldWidth: 1060, horizon: 0.77, camera, moon: { x: 0.768, y: 0.225, radius: 2.75 },
      skyline: [
        ridge("west", 10, 64, 254), ridge("spire", 92, 76, 394, "needle"),
        ridge("court", 180, 56, 342, "chamfer"),
        step("upper", 248, 188, 12), step("arcade", 446, 186, 10), step("lower", 646, 188, 9),
        ridge("steps", 842, 74, 176), ridge("quay", 924, 60, 122), ridge("pier", 992, 60, 94),
      ],
    },
    portrait: {
      worldWidth: 600, horizon: 0.795, camera, moon: { x: 0.717, y: 0.232, radius: 2.28 },
      skyline: [
        ridge("spire", 12, 66, 404, "needle"), ridge("court", 84, 46, 352, "chamfer"),
        step("upper", 140, 190, 12), step("lower", 342, 188, 9),
        ridge("quay", 540, 52, 150),
      ],
    },
  },
  poster: {
    worldWidth: 840, horizon: 0.78, camera, moon: { x: 0.726, y: 0.234, radius: 2.6 },
    skyline: [
      ridge("west", 10, 64, 226), ridge("spire", 86, 76, 396, "needle"),
      ridge("court", 172, 56, 338, "chamfer"),
      step("upper", 240, 186, 12), step("lower", 438, 184, 9),
      ridge("steps", 636, 74, 186), ridge("quay", 718, 58, 132), ridge("pier", 784, 48, 94),
    ],
  },
} as const satisfies CityBlueprint;
