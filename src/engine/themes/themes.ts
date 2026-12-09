// Visual themes (spec §9). A theme is a COMPLETE configuration — sky,
// celestial bodies, building-material treatment, window palettes, water,
// weather default, camera default, default animation preset and post
// processing — not a color swap. All eight themes run on the same engine;
// switching a theme only changes this data (plus cache invalidation keyed
// by theme id in the renderer).
//
// Field-by-field mapping to engine parameters: docs/THEMES.md.

import type { Material } from "../city/city";
import type { ThemeId } from "../config/showConfig";
import type { CameraMode } from "../renderer/camera";
import type { WeatherKind } from "../renderer/weather";

export interface SkySpec {
  variant: "deep-night" | "dusk" | "midnight";
  top: string;
  upper: string;
  horizon: string;
  bottom: string;
}
export interface MoonSpec {
  visible: boolean;
  /** center position, fraction of viewport */
  x: number;
  y: number;
  /** radius scale relative to the renderer's base moon radius */
  radius: number;
  color: string;
  /** halo strength 0..1 */
  haloAlpha: number;
  /** phase: shadow disc offset as a fraction of the radius (0 = full moon) */
  phase: number;
}
export interface MaterialTreatment {
  top: string;
  bottom: string;
  /** unlit window glass tint */
  glass: string;
  /** facade overlay (mullions / banding) tint */
  overlay: string;
}
export interface Theme {
  id: ThemeId;
  nameZh: string;
  nameEn: string;
  sky: SkySpec;
  stars: { count: number; maxAlpha: number };
  moon: MoonSpec;
  clouds: { count: number; alpha: number; tint: string };
  /** horizon light-pollution / haze: rgb triplet + peak alpha */
  haze: { rgb: string; alpha: number };
  farSkyline: string;
  water: {
    top: string;
    bottom: string;
    /** water band as a fraction of viewport height (horizon = 1 - band) */
    band: number;
    reflectionAlpha: number;
    /** vertical squash of reflections 0..1 */
    squash: number;
  };
  materials: Record<Material, MaterialTreatment>;
  /** noir treatment: buildings render as flat silhouettes, windows only */
  silhouette: boolean;
  textColor: string;
  /** ambient window palette (remaps the city's seeded ambient colors) */
  ambientPalette: string[];
  /** multiplier on ambient brightness (restraint ↔ liveliness) */
  ambientScale: number;
  glowColor: string;
  aviationColor: string;
  weather: { kind: WeatherKind; intensity: number };
  camera: { mode: CameraMode; amount: number };
  /** default animation preset id (§7.4) */
  preset: string;
  post: { bloom: number; vignette: number; grain: number };
  foreground: { fill: string; shore: string };
}

// U14f grades the physical environment at its source: sky, material, water
// and decorative trim. Emissive text colors, ambient window palette/levels,
// geometry, and bloom calibration are intentionally unchanged.
const WARM_AMBIENT = ["#ffd9a0", "#ffc98a", "#fff0c8", "#f7b267", "#ffe4b3"];

export const THEMES: Theme[] = [
  {
    id: "midnight-gold",
    nameZh: "午夜鎏金",
    nameEn: "Midnight Gold",
    sky: { variant: "deep-night", top: "#020817", upper: "#101d35", horizon: "#34445b", bottom: "#081222" },
    stars: { count: 104, maxAlpha: 0.75 },
    moon: { visible: true, x: 0.82, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0.35, phase: 0.15 },
    clouds: { count: 10, alpha: 0.05, tint: "#9daec8" },
    haze: { rgb: "224,186,130", alpha: 0.09 },
    farSkyline: "rgba(10,17,32,0.85)",
    water: { top: "#101f32", bottom: "#050c19", band: 0.22, reflectionAlpha: 0.42, squash: 0.55 },
    materials: {
      glass: { top: "#233951", bottom: "#101c2c", glass: "rgba(153,178,209,0.08)", overlay: "rgba(170,195,222,0.055)" },
      concrete: { top: "#38333a", bottom: "#1a1923", glass: "rgba(197,175,145,0.075)", overlay: "rgba(215,188,143,0.045)" },
      metal: { top: "#30303e", bottom: "#151824", glass: "rgba(169,176,200,0.08)", overlay: "rgba(207,192,160,0.045)" },
    },
    silhouette: false,
    textColor: "#ffe9b0",
    ambientPalette: WARM_AMBIENT,
    ambientScale: 1,
    glowColor: "#ffd98a",
    aviationColor: "#ff4444",
    weather: { kind: "clear", intensity: 0 },
    camera: { mode: "slow-zoom-out", amount: 1 },
    preset: "romantic-letter",
    post: { bloom: 0.8, vignette: 0.35, grain: 0.05 },
    foreground: { fill: "rgba(3,6,14,0.92)", shore: "#0a1424" },
  },
  {
    id: "neon-future",
    nameZh: "未来霓虹",
    nameEn: "Neon Future",
    sky: { variant: "midnight", top: "#060713", upper: "#17152e", horizon: "#392c4e", bottom: "#0a0a1b" },
    stars: { count: 70, maxAlpha: 0.5 },
    moon: { visible: false, x: 0.82, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0, phase: 0 },
    clouds: { count: 12, alpha: 0.07, tint: "#8b83bf" },
    haze: { rgb: "192,107,177", alpha: 0.12 },
    farSkyline: "rgba(15,12,30,0.9)",
    water: { top: "#172039", bottom: "#070a19", band: 0.24, reflectionAlpha: 0.52, squash: 0.6 },
    materials: {
      glass: { top: "#193a4e", bottom: "#101a2b", glass: "rgba(112,213,225,0.085)", overlay: "rgba(124,205,221,0.065)" },
      concrete: { top: "#2c243c", bottom: "#160f26", glass: "rgba(191,143,210,0.075)", overlay: "rgba(211,149,195,0.05)" },
      metal: { top: "#253444", bottom: "#101826", glass: "rgba(135,200,218,0.08)", overlay: "rgba(132,192,209,0.055)" },
    },
    silhouette: false,
    textColor: "#7df9ff",
    ambientPalette: ["#78c8df", "#d98bbf", "#a48ce1", "#9bbacb"],
    ambientScale: 0.8,
    glowColor: "#59f7ff",
    aviationColor: "#ff71ce",
    weather: { kind: "light-rain", intensity: 0.6 },
    camera: { mode: "push-in", amount: 0.8 },
    preset: "future-pulse",
    post: { bloom: 1.05, vignette: 0.38, grain: 0.05 },
    foreground: { fill: "rgba(2,2,10,0.95)", shore: "#100d20" },
  },
  {
    id: "moonlit-city",
    nameZh: "月下之城",
    nameEn: "Moonlit City",
    sky: { variant: "midnight", top: "#060c18", upper: "#202d40", horizon: "#4a5c72", bottom: "#101824" },
    stars: { count: 146, maxAlpha: 0.78 },
    moon: { visible: true, x: 0.68, y: 0.16, radius: 1.5, color: "#f1f4ff", haloAlpha: 0.38, phase: 0.3 },
    clouds: { count: 16, alpha: 0.1, tint: "#c5d2e0" },
    haze: { rgb: "181,200,221", alpha: 0.08 },
    farSkyline: "rgba(13,21,33,0.85)",
    water: { top: "#172638", bottom: "#080f19", band: 0.22, reflectionAlpha: 0.46, squash: 0.55 },
    materials: {
      glass: { top: "#1c2530", bottom: "#0b1017", glass: "rgba(190,207,225,0.065)", overlay: "rgba(186,204,222,0.045)" },
      concrete: { top: "#1e232a", bottom: "#10141b", glass: "rgba(188,201,215,0.065)", overlay: "rgba(185,198,210,0.04)" },
      metal: { top: "#181f27", bottom: "#0a0f16", glass: "rgba(185,203,220,0.065)", overlay: "rgba(181,199,216,0.045)" },
    },
    silhouette: false,
    textColor: "#eef2ff",
    ambientPalette: ["#cdd8ea", "#aebdd4", "#e8eefc"],
    ambientScale: 0.7,
    glowColor: "#dfe8ff",
    aviationColor: "#ff5555",
    weather: { kind: "fog", intensity: 0.3 },
    camera: { mode: "rise", amount: 0.6 },
    preset: "silent-memorial",
    post: { bloom: 0.6, vignette: 0.4, grain: 0.06 },
    foreground: { fill: "rgba(2,4,9,0.94)", shore: "#0c131e" },
  },
  {
    id: "winter-letter",
    nameZh: "雪夜来信",
    nameEn: "Winter Letter",
    sky: { variant: "dusk", top: "#10192b", upper: "#343f56", horizon: "#80666b", bottom: "#172334" },
    stars: { count: 90, maxAlpha: 0.6 },
    moon: { visible: true, x: 0.2, y: 0.12, radius: 0.8, color: "#f7f3e8", haloAlpha: 0.25, phase: 0.1 },
    clouds: { count: 14, alpha: 0.09, tint: "#dfdbe1" },
    haze: { rgb: "229,182,148", alpha: 0.10 },
    farSkyline: "rgba(24,24,36,0.88)",
    water: { top: "#19273a", bottom: "#0a1321", band: 0.24, reflectionAlpha: 0.4, squash: 0.5 },
    materials: {
      glass: { top: "#212a37", bottom: "#0e151e", glass: "rgba(199,210,229,0.075)", overlay: "rgba(199,211,225,0.05)" },
      concrete: { top: "#2a2022", bottom: "#171217", glass: "rgba(245,202,157,0.08)", overlay: "rgba(228,185,151,0.045)" },
      metal: { top: "#222229", bottom: "#10131a", glass: "rgba(203,211,226,0.07)", overlay: "rgba(204,210,224,0.045)" },
    },
    silhouette: false,
    textColor: "#ffd9a0",
    ambientPalette: ["#ffca7a", "#ffb86b", "#ffe3ae", "#f7a95c"],
    ambientScale: 1.15,
    glowColor: "#ffcf8f",
    aviationColor: "#ff4444",
    weather: { kind: "snow", intensity: 0.8 },
    camera: { mode: "slow-zoom-out", amount: 0.7 },
    preset: "poetic-night",
    post: { bloom: 0.75, vignette: 0.38, grain: 0.05 },
    foreground: { fill: "rgba(4,6,12,0.93)", shore: "#182232" },
  },
  {
    id: "harbor-lights",
    nameZh: "海港灯火",
    nameEn: "Harbor Lights",
    sky: { variant: "deep-night", top: "#05161c", upper: "#12373e", horizon: "#426564", bottom: "#0c242b" },
    stars: { count: 110, maxAlpha: 0.7 },
    moon: { visible: true, x: 0.15, y: 0.13, radius: 0.9, color: "#f5eeda", haloAlpha: 0.3, phase: 0.2 },
    clouds: { count: 8, alpha: 0.05, tint: "#9fbec0" },
    haze: { rgb: "222,180,119", alpha: 0.14 },
    farSkyline: "rgba(9,25,31,0.85)",
    water: { top: "#163d42", bottom: "#071d24", band: 0.34, reflectionAlpha: 0.6, squash: 0.62 },
    materials: {
      glass: { top: "#1c3437", bottom: "#0c1a1f", glass: "rgba(149,199,195,0.075)", overlay: "rgba(143,187,188,0.05)" },
      concrete: { top: "#26302e", bottom: "#121c1d", glass: "rgba(160,190,180,0.075)", overlay: "rgba(160,188,177,0.045)" },
      metal: { top: "#1a2a2d", bottom: "#0c171b", glass: "rgba(147,190,194,0.075)", overlay: "rgba(145,183,186,0.045)" },
    },
    silhouette: false,
    textColor: "#ffdf9e",
    ambientPalette: ["#ffd9a0", "#9fd8ff", "#ffc4d6", "#fff0c8"],
    ambientScale: 1,
    glowColor: "#ffd98a",
    aviationColor: "#ff4444",
    weather: { kind: "clear", intensity: 0 },
    camera: { mode: "pan", amount: 0.8 },
    preset: "city-awakens",
    post: { bloom: 0.87, vignette: 0.28, grain: 0.04 },
    foreground: { fill: "rgba(3,6,14,0.92)", shore: "#0b2028" },
  },
  {
    id: "minimal-noir",
    nameZh: "极简黑夜",
    nameEn: "Minimal Noir",
    sky: { variant: "midnight", top: "#000000", upper: "#040404", horizon: "#101010", bottom: "#010101" },
    stars: { count: 12, maxAlpha: 0.18 },
    moon: { visible: false, x: 0.82, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0, phase: 0 },
    clouds: { count: 0, alpha: 0, tint: "#666666" },
    haze: { rgb: "184,184,184", alpha: 0.03 },
    farSkyline: "rgba(3,3,3,0.95)",
    water: { top: "#070707", bottom: "#010101", band: 0.18, reflectionAlpha: 0.3, squash: 0.5 },
    materials: {
      glass: { top: "#0a0a0a", bottom: "#050505", glass: "rgba(200,200,200,0.05)", overlay: "rgba(200,200,200,0.03)" },
      concrete: { top: "#0c0c0c", bottom: "#060606", glass: "rgba(200,200,200,0.05)", overlay: "rgba(200,200,200,0.03)" },
      metal: { top: "#0a0a0a", bottom: "#050505", glass: "rgba(200,200,200,0.05)", overlay: "rgba(200,200,200,0.03)" },
    },
    silhouette: true,
    textColor: "#ffffff",
    ambientPalette: ["#8c8c8c", "#707070"],
    ambientScale: 0.30,
    glowColor: "#ffffff",
    aviationColor: "#ff3333",
    weather: { kind: "clear", intensity: 0 },
    camera: { mode: "fixed", amount: 1 },
    preset: "silent-memorial",
    post: { bloom: 0.35, vignette: 0.55, grain: 0 },
    foreground: { fill: "rgba(0,0,0,0.97)", shore: "#020202" },
  },
  {
    // Painted Night: an oil-painting evening. Teal-blue sky and stucco
    // walls, amber windows, bare trees with the last gold leaves, wet
    // cobblestones that hold the lamps' reflections, and a visible brush
    // texture over the whole frame (see renderer/paintedNight.ts).
    id: "painted-night",
    nameZh: "夜色油画",
    nameEn: "Painted Night",
    sky: { variant: "dusk", top: "#0a2f44", upper: "#165a70", horizon: "#3c8c97", bottom: "#123f52" },
    stars: { count: 60, maxAlpha: 0.45 },
    moon: { visible: false, x: 0.8, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0, phase: 0 },
    clouds: { count: 10, alpha: 0.08, tint: "#8fc7cf" },
    haze: { rgb: "236,186,112", alpha: 0.12 },
    farSkyline: "rgba(14,52,66,0.85)",
    water: { top: "#1c5a68", bottom: "#0a2a37", band: 0.26, reflectionAlpha: 0.54, squash: 0.5 },
    materials: {
      glass: { top: "#12425a", bottom: "#0a2433", glass: "rgba(150,210,214,0.08)", overlay: "rgba(170,215,214,0.05)" },
      concrete: { top: "#134256", bottom: "#0a2432", glass: "rgba(36,40,52,0.5)", overlay: "rgba(176,214,212,0.05)" },
      metal: { top: "#103c50", bottom: "#082030", glass: "rgba(150,204,210,0.08)", overlay: "rgba(170,210,210,0.045)" },
    },
    silhouette: false,
    textColor: "#ffd27a",
    ambientPalette: ["#ffb04a", "#ff9a3c", "#ffcc6e", "#f08636", "#ffd890"],
    ambientScale: 1.1,
    glowColor: "#ffc26a",
    aviationColor: "#ff6a3a",
    weather: { kind: "clear", intensity: 0 },
    camera: { mode: "pan", amount: 0.6 },
    preset: "starlight-blessing",
    post: { bloom: 0.92, vignette: 0.42, grain: 0.06 },
    foreground: { fill: "rgba(10,16,20,0.94)", shore: "#123642" },
  },
  {
    // Starry Night: an homage to Van Gogh's swirling night skies. Cobalt
    // sky in short parallel strokes that coil into two great spirals,
    // haloed stars that breathe, a crescent moon, rolling hills, a village
    // with a spire, a cypress like a dark flame, and a river that carries
    // long gold reflections (see renderer/starryNight.ts).
    id: "starry-night",
    nameZh: "星月夜",
    nameEn: "Starry Night",
    sky: { variant: "midnight", top: "#0c1e50", upper: "#1d3f88", horizon: "#4a6aa8", bottom: "#132a60" },
    stars: { count: 40, maxAlpha: 0.5 },
    moon: { visible: false, x: 0.86, y: 0.14, radius: 1, color: "#ffe070", haloAlpha: 0, phase: 0 },
    clouds: { count: 0, alpha: 0, tint: "#9cb8e0" },
    haze: { rgb: "246,214,120", alpha: 0.08 },
    farSkyline: "rgba(16,30,72,0.88)",
    water: { top: "#18357a", bottom: "#08163c", band: 0.24, reflectionAlpha: 0.6, squash: 0.62 },
    materials: {
      glass: { top: "#1c2e64", bottom: "#0c1638", glass: "rgba(150,186,226,0.08)", overlay: "rgba(150,186,226,0.05)" },
      concrete: { top: "#22305e", bottom: "#101a3c", glass: "rgba(14,20,44,0.5)", overlay: "rgba(160,190,226,0.05)" },
      metal: { top: "#1e2c5a", bottom: "#0e1838", glass: "rgba(150,186,226,0.08)", overlay: "rgba(150,186,226,0.045)" },
    },
    silhouette: false,
    textColor: "#ffe27a",
    ambientPalette: ["#ffd84a", "#ffc23a", "#ffe680", "#f6a93a"],
    ambientScale: 1.05,
    glowColor: "#ffd860",
    aviationColor: "#ff7a3a",
    weather: { kind: "clear", intensity: 0 },
    camera: { mode: "slow-zoom-out", amount: 0.6 },
    preset: "poetic-night",
    post: { bloom: 0.95, vignette: 0.36, grain: 0.05 },
    foreground: { fill: "rgba(8,14,26,0.95)", shore: "#0f1d40" },
  },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export function getTheme(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}
