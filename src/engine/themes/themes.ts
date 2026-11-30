// Visual themes (spec §9). A theme is a COMPLETE configuration — sky,
// celestial bodies, building-material treatment, window palettes, water,
// weather default, camera default, default animation preset and post
// processing — not a color swap. All six themes run on the same engine;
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

const WARM_AMBIENT = ["#ffd9a0", "#ffc98a", "#fff0c8", "#f7b267", "#ffe4b3"];

export const THEMES: Theme[] = [
  {
    id: "midnight-gold",
    nameZh: "午夜鎏金",
    nameEn: "Midnight Gold",
    sky: { variant: "deep-night", top: "#04081a", upper: "#0a1834", horizon: "#12244a", bottom: "#081426" },
    stars: { count: 130, maxAlpha: 0.85 },
    moon: { visible: true, x: 0.82, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0.35, phase: 0.15 },
    clouds: { count: 10, alpha: 0.05, tint: "#aebadd" },
    haze: { rgb: "255,190,110", alpha: 0.1 },
    farSkyline: "rgba(8,14,30,0.85)",
    water: { top: "#0a1c38", bottom: "#050d1e", band: 0.22, reflectionAlpha: 0.5, squash: 0.55 },
    materials: {
      glass: { top: "#1b2f4d", bottom: "#0c1729", glass: "rgba(140,170,220,0.10)", overlay: "rgba(160,200,255,0.07)" },
      concrete: { top: "#232936", bottom: "#141926", glass: "rgba(140,170,220,0.10)", overlay: "rgba(220,230,255,0.06)" },
      metal: { top: "#1a2438", bottom: "#0e1626", glass: "rgba(140,170,220,0.10)", overlay: "rgba(220,230,255,0.06)" },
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
    foreground: { fill: "rgba(3,6,14,0.92)", shore: "#060d1d" },
  },
  {
    id: "neon-future",
    nameZh: "未来霓虹",
    nameEn: "Neon Future",
    sky: { variant: "midnight", top: "#02020c", upper: "#0a0620", horizon: "#1c0f3a", bottom: "#05030f" },
    stars: { count: 70, maxAlpha: 0.5 },
    moon: { visible: false, x: 0.82, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0, phase: 0 },
    clouds: { count: 12, alpha: 0.07, tint: "#7a5cff" },
    haze: { rgb: "255,80,200", alpha: 0.12 },
    farSkyline: "rgba(10,4,24,0.9)",
    water: { top: "#12042a", bottom: "#040110", band: 0.24, reflectionAlpha: 0.62, squash: 0.6 },
    materials: {
      glass: { top: "#123a5e", bottom: "#0a1030", glass: "rgba(110,240,255,0.13)", overlay: "rgba(110,240,255,0.10)" },
      concrete: { top: "#1c1030", bottom: "#0d0718", glass: "rgba(185,103,255,0.10)", overlay: "rgba(255,113,206,0.07)" },
      metal: { top: "#14263f", bottom: "#080d1f", glass: "rgba(110,240,255,0.11)", overlay: "rgba(110,240,255,0.08)" },
    },
    silhouette: false,
    textColor: "#7df9ff",
    ambientPalette: ["#7df9ff", "#ff71ce", "#b967ff", "#05ffa1", "#fffb96"],
    ambientScale: 0.8,
    glowColor: "#59f7ff",
    aviationColor: "#ff71ce",
    weather: { kind: "light-rain", intensity: 0.6 },
    camera: { mode: "push-in", amount: 0.8 },
    preset: "future-pulse",
    post: { bloom: 1.25, vignette: 0.45, grain: 0.08 },
    foreground: { fill: "rgba(2,2,10,0.95)", shore: "#0a0618" },
  },
  {
    id: "moonlit-city",
    nameZh: "月下之城",
    nameEn: "Moonlit City",
    sky: { variant: "midnight", top: "#030612", upper: "#0a1226", horizon: "#16233f", bottom: "#060b18" },
    stars: { count: 170, maxAlpha: 0.9 },
    moon: { visible: true, x: 0.68, y: 0.16, radius: 1.5, color: "#f4f6ff", haloAlpha: 0.5, phase: 0.3 },
    clouds: { count: 16, alpha: 0.1, tint: "#cfd8ea" },
    haze: { rgb: "190,205,235", alpha: 0.08 },
    farSkyline: "rgba(6,10,20,0.85)",
    water: { top: "#0a1626", bottom: "#04070f", band: 0.22, reflectionAlpha: 0.55, squash: 0.55 },
    materials: {
      glass: { top: "#1a2636", bottom: "#0b111c", glass: "rgba(190,205,235,0.10)", overlay: "rgba(190,205,235,0.06)" },
      concrete: { top: "#20242c", bottom: "#12151b", glass: "rgba(190,205,235,0.09)", overlay: "rgba(190,205,235,0.05)" },
      metal: { top: "#1a2027", bottom: "#0d1015", glass: "rgba(190,205,235,0.10)", overlay: "rgba(190,205,235,0.06)" },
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
    foreground: { fill: "rgba(2,4,9,0.94)", shore: "#05080f" },
  },
  {
    id: "winter-letter",
    nameZh: "雪夜来信",
    nameEn: "Winter Letter",
    sky: { variant: "dusk", top: "#070d20", upper: "#141f3d", horizon: "#57404a", bottom: "#0a1220" },
    stars: { count: 90, maxAlpha: 0.6 },
    moon: { visible: true, x: 0.2, y: 0.12, radius: 0.8, color: "#f7f3e8", haloAlpha: 0.25, phase: 0.1 },
    clouds: { count: 14, alpha: 0.09, tint: "#d8dce8" },
    haze: { rgb: "255,170,120", alpha: 0.1 },
    farSkyline: "rgba(10,12,24,0.88)",
    water: { top: "#0c1a2e", bottom: "#050c18", band: 0.24, reflectionAlpha: 0.45, squash: 0.5 },
    materials: {
      glass: { top: "#1c2c42", bottom: "#0c1626", glass: "rgba(200,215,240,0.10)", overlay: "rgba(200,215,240,0.06)" },
      concrete: { top: "#26222a", bottom: "#15131c", glass: "rgba(255,210,160,0.10)", overlay: "rgba(255,210,160,0.05)" },
      metal: { top: "#1e2432", bottom: "#10141f", glass: "rgba(200,215,240,0.10)", overlay: "rgba(200,215,240,0.06)" },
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
    foreground: { fill: "rgba(4,6,12,0.93)", shore: "#101a2c" },
  },
  {
    id: "harbor-lights",
    nameZh: "海港灯火",
    nameEn: "Harbor Lights",
    sky: { variant: "deep-night", top: "#03091a", upper: "#081a33", horizon: "#10304f", bottom: "#071426" },
    stars: { count: 110, maxAlpha: 0.7 },
    moon: { visible: true, x: 0.15, y: 0.13, radius: 0.9, color: "#f5eeda", haloAlpha: 0.3, phase: 0.2 },
    clouds: { count: 8, alpha: 0.05, tint: "#aebadd" },
    haze: { rgb: "255,180,100", alpha: 0.14 },
    farSkyline: "rgba(6,12,26,0.85)",
    water: { top: "#0a2038", bottom: "#04101f", band: 0.34, reflectionAlpha: 0.68, squash: 0.62 },
    materials: {
      glass: { top: "#1d3350", bottom: "#0c1a2c", glass: "rgba(150,190,230,0.10)", overlay: "rgba(150,190,230,0.07)" },
      concrete: { top: "#243040", bottom: "#131c29", glass: "rgba(150,190,230,0.10)", overlay: "rgba(150,190,230,0.06)" },
      metal: { top: "#1b2a3d", bottom: "#0e1724", glass: "rgba(150,190,230,0.10)", overlay: "rgba(150,190,230,0.06)" },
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
    post: { bloom: 0.95, vignette: 0.3, grain: 0.04 },
    foreground: { fill: "rgba(3,6,14,0.92)", shore: "#071222" },
  },
  {
    id: "minimal-noir",
    nameZh: "极简黑夜",
    nameEn: "Minimal Noir",
    sky: { variant: "midnight", top: "#000000", upper: "#020204", horizon: "#050507", bottom: "#000000" },
    stars: { count: 40, maxAlpha: 0.35 },
    moon: { visible: false, x: 0.82, y: 0.14, radius: 1, color: "#f5eeda", haloAlpha: 0, phase: 0 },
    clouds: { count: 0, alpha: 0, tint: "#666670" },
    haze: { rgb: "200,200,210", alpha: 0.03 },
    farSkyline: "rgba(0,0,0,0.95)",
    water: { top: "#030304", bottom: "#000000", band: 0.18, reflectionAlpha: 0.3, squash: 0.5 },
    materials: {
      glass: { top: "#0a0a0c", bottom: "#050506", glass: "rgba(200,200,215,0.05)", overlay: "rgba(200,200,215,0.03)" },
      concrete: { top: "#0c0c0e", bottom: "#060607", glass: "rgba(200,200,215,0.05)", overlay: "rgba(200,200,215,0.03)" },
      metal: { top: "#0a0a0d", bottom: "#050506", glass: "rgba(200,200,215,0.05)", overlay: "rgba(200,200,215,0.03)" },
    },
    silhouette: true,
    textColor: "#ffffff",
    ambientPalette: ["#8a8f98", "#6d7278"],
    ambientScale: 0.45,
    glowColor: "#ffffff",
    aviationColor: "#ff3333",
    weather: { kind: "clear", intensity: 0 },
    camera: { mode: "fixed", amount: 1 },
    preset: "silent-memorial",
    post: { bloom: 0.35, vignette: 0.55, grain: 0.03 },
    foreground: { fill: "rgba(0,0,0,0.97)", shore: "#000000" },
  },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export function getTheme(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}
