import type { CityBlueprint, CityPlot } from "./cityBlueprint";

function mass(id: string, x: number, width: number, height: number, role: CityPlot["role"] = "support"): CityPlot {
  return {
    id, role, x, width, height, district: role === "display" ? "court" : "shore",
    setback: role === "display" ? 24 : 72, footprintDepth: 64,
    type: role === "support" ? "low-rise" : "office",
    material: "concrete", facade: "grid", roof: "flat",
    noirVolume: role === "display" ? undefined : role === "landmark" ? "monolith" : "plinth",
  };
}

// A single vertical accent balances the long, low reading line. Keep the
// camera still so the narrow slits of sky remain visible at every size.
const camera = { maxZoom: 1, maxPanX: 0, maxPanY: 0 };
export const MINIMAL_NOIR_V1 = {
  version: 1, revision: 1, theme: "minimal-noir", worldHeight: 540,
  atmosphere: { hazeRgb: "160,160,160", hazeAlpha: 0.025, ambientScale: 0.13 },
  sky: { upper: "#17181b", horizon: "#404248" },
  reflectionAlpha: 0.18,
  compositions: {
    landscape: {
      worldWidth: 2040, horizon: 0.765, camera,
      skyline: [
        mass("west", 50, 184, 34), mass("obelisk", 330, 68, 402, "landmark"),
        mass("one", 602, 200, 258, "display"), mass("two", 816, 200, 258, "display"),
        mass("three", 1030, 200, 258, "display"), mass("four", 1244, 200, 258, "display"),
        mass("east", 1630, 288, 54),
      ],
    },
    square: {
      worldWidth: 1140, horizon: 0.78, camera,
      skyline: [
        mass("obelisk", 94, 50, 392, "landmark"),
        mass("one", 256, 198, 258, "display"), mass("two", 472, 198, 258, "display"),
        mass("three", 688, 198, 258, "display"), mass("east", 968, 154, 46),
      ],
    },
    portrait: {
      worldWidth: 660, horizon: 0.79, camera,
      skyline: [
        mass("obelisk", 16, 38, 410, "landmark"),
        mass("one", 126, 196, 258, "display"), mass("two", 338, 196, 258, "display"),
        mass("east", 584, 72, 38),
      ],
    },
  },
  poster: {
    worldWidth: 868, horizon: 0.775, camera,
    skyline: [
      mass("west", 4, 54, 24), mass("obelisk", 88, 46, 402, "landmark"),
      mass("one", 220, 204, 258, "display"), mass("two", 444, 204, 258, "display"),
      mass("east", 736, 120, 48),
    ],
  },
} as const satisfies CityBlueprint;
