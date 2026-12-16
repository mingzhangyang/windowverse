import type { ThemeId } from "../config/showConfig";
import type { CameraTransform } from "../renderer/camera";
import type { BuildingType, FacadeType, Material } from "./city";
import { COMPACT_ASPECT } from "./portraitComposition";

export type Framing = "landscape" | "square" | "portrait";

/** World units. The front face starts at (x, 0, setback), measured inland
 * from the water. Footprint depth is a length, unlike Building.depth. */
export interface CityPlot {
  readonly id: string;
  readonly district: string;
  readonly role: "landmark" | "display" | "support";
  readonly x: number;
  readonly setback: number;
  readonly width: number;
  readonly height: number;
  readonly footprintDepth: number;
  readonly type: BuildingType;
  readonly material: Material;
  readonly facade: FacadeType;
  readonly noirVolume?: import("./noirArchitecture").NoirVolume;
  readonly neonRoof?: Readonly<import("./neonArchitecture").NeonRoof>;
  readonly harborRoof?: Readonly<import("./harborArchitecture").HarborRoof>;
  readonly moonlitRoof?: Readonly<import("./moonlitArchitecture").MoonlitRoof>;
  readonly winterRoof?: Readonly<import("./winterArchitecture").WinterRoof>;
  readonly decoRoof?: Readonly<import("./decoArchitecture").DecoRoof>;
  readonly roof: "flat" | "stepped" | "crown";
}

/** Normalized guideway elevation at mid-frame and end-to-end grade. */
export interface RailProfile { readonly y: number; readonly slope: number }

export interface CityComposition {
  readonly rail?: RailProfile;
  readonly worldWidth: number;
  /** Ground line measured from the top, in fractions of viewport height. */
  readonly horizon: number;
  /** Normalized centre and radius in units of 3% of the frame height. */
  readonly moon?: Readonly<{ x: number; y: number; radius: number }>;
  /** Pan limits are absolute fractions of viewport width and height. */
  readonly camera: Readonly<{ maxZoom: number; maxPanX: number; maxPanY: number }>;
  /** Left to right. Display plots dedicate their entire front grid to text. */
  readonly skyline: readonly CityPlot[];
}

/** Authored data only. A revision identifies all three shots of one theme.
 * Randomness is confined to ambient panes when building the runtime City. */
export interface CityBlueprint {
  readonly version: 1;
  readonly theme: ThemeId;
  readonly revision: number;
  readonly worldHeight: number;
  readonly sky?: Readonly<{ upper: string; horizon: string }>;
  readonly reflectionAlpha?: number;
  readonly atmosphere: Readonly<{ hazeRgb: string; hazeAlpha: number; ambientScale: number }>;
  /** Optional wider crop of the portrait shot, for 4:5 posters. */
  readonly poster?: CityComposition;
  readonly compositions: Readonly<Record<Framing, CityComposition>>;
}

export function framingForAspect(aspect: number): Framing {
  if (!Number.isFinite(aspect) || aspect <= 0) throw new RangeError("Invalid stage aspect");
  if (aspect >= COMPACT_ASPECT) return "landscape";
  return aspect <= 1 / COMPACT_ASPECT ? "portrait" : "square";
}

/** Apply before the renderer's tighter, frame-specific text safety check. */
export function limitCityCamera(shot: CityComposition, requested: CameraTransform): CameraTransform {
  const { maxZoom, maxPanX, maxPanY } = shot.camera;
  return {
    zoom: Math.max(1, Math.min(maxZoom, requested.zoom)),
    panX: Math.max(-maxPanX, Math.min(maxPanX, requested.panX)),
    panY: Math.max(-maxPanY, Math.min(maxPanY, requested.panY)),
  };
}
