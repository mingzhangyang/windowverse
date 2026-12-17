import { getTheme } from "../themes/themes";
import { buildBuilding } from "./building";
import { mulberry32, roofEnvelope, type Building, type City } from "./city";
import { framingForAspect, type CityBlueprint } from "./cityBlueprint";
import { fitDisplayBounds, windowMetrics, windowScale } from "./windowGrid";
import { fitTextComposition, type TextRun } from "./textComposition";
import type { ScrollDirection } from "../mapping/scroll";

/** Opt-in adapter. Keep the legacy generator and its random stream untouched.
 * Each plot owns its pane stream, so editing a neighbour cannot relight it. */
export function cityFromBlueprint(
  blueprint: CityBlueprint,
  { seed, aspect, matrixSize, text }: {
    seed: number; aspect: number; matrixSize: number;
    text?: { runs: readonly TextRun[]; direction?: ScrollDirection; spacing: number; glow: number };
  },
) {
  const framing = framingForAspect(aspect);
  const poster = framing === "portrait" && aspect >= 0.75 && blueprint.poster;
  if (![8, 16, 24, 32, 48].includes(matrixSize)) throw new RangeError("Invalid glyph matrix");
  const authored = poster || blueprint.compositions[framing];
  const metrics = windowMetrics(windowScale(matrixSize));
  const fitted = text && fitTextComposition(authored, {
    ...text, metrics, aspect, worldHeight: blueprint.worldHeight, matrixSize,
  });
  const composition = fitted?.composition ?? authored;
  const { worldWidth, horizon, skyline } = composition;
  const { worldHeight, atmosphere, revision } = blueprint;
  if (!(worldWidth > 0 && worldHeight > 0 && horizon > 0 && horizon < 1)) {
    throw new RangeError("Invalid blueprint stage");
  }
  const ids = new Set<string>();
  let right = 0;
  let firstDisplayHeight: number | undefined;
  const buildings = skyline.map((plot): Building => {
    const { id, x, type, width, height, roof, facade, material } = plot;
    if (ids.has(id) || !id || !(x >= right && x + width <= worldWidth &&
        height <= worldHeight && plot.footprintDepth > 0 && plot.setback >= 0)) {
      throw new RangeError(`Invalid skyline plot: ${id}`);
    }
    ids.add(id);
    right = x + width;
    const display = plot.role === "display";
    // Authored solid masses can be shorter than six floors. Do not build
    // or animate a grid for the pedestal or the windowless landmark.
    if (plot.noirVolume) {
      if (display || blueprint.theme !== "minimal-noir" || width <= 0 || height <= 0 || roof !== "flat") {
        throw new RangeError(`Invalid solid volume: ${id}`);
      }
      return {
        id, x, y: 0, type, width, height, material, facade, roof, noirVolume: plot.noirVolume,
        isDisplay: false, stratum: "mid", depth: 0.25 + 0.3 / (1 + plot.setback / 64),
        antennaHeight: 0, floors: 0, windowRows: 0, windowCols: 0, windows: [],
        windowWidth: metrics.winW, windowHeight: metrics.winH, windowGapX: metrics.gapX, windowGapY: metrics.gapY,
        ambientLight: { level: 0, tint: "#ffffff" },
      };
    }
    // planWindowGrid has a four-column, six-row floor, even on decoration.
    const min = fitDisplayBounds(0, 0, display ? matrixSize : 4, display ? matrixSize : 6, metrics);
    if (!(width >= min.width && height >= min.height)) throw new RangeError(`Grid too small: ${id}`);
    if (display) {
      firstDisplayHeight ??= height;
      const rows = (height - firstDisplayHeight) / metrics.pitchY;
      if (Math.abs(rows - Math.round(rows)) > 1e-9) throw new RangeError(`Misaligned facade: ${id}`);
    }
    const rnd = mulberry32(`${blueprint.theme}|${revision}|${id}|${seed}`);
    const building = buildBuilding(rnd, id, x, {
      type, width, height,
      ...(display ? { isDisplay: true, stratum: "display" } as const
        : { isDisplay: false, stratum: "mid" } as const),
    }, metrics);
    // Keep the authored envelope. Any fractional row left after grid fitting
    // becomes solid wall at the foot of the facade.
    const fixed = {
      ...building, height, material, facade, roof, antennaHeight: 0,
      depth: display ? 0.62 : 0.25 + 0.3 / (1 + plot.setback / 64),
    };
    // Trim each pane around its centre, leaving row pitch and capacity intact.
    const fill = fitted?.fill ?? 1;
    if (display && fill !== 1) {
      const insetX = metrics.winW * (1 - fill) / 2;
      const insetY = metrics.winH * (1 - fill) / 2;
      fixed.windowWidth -= 2 * insetX;
      fixed.windowHeight -= 2 * insetY;
      fixed.windowGapX += 2 * insetX;
      fixed.windowGapY += 2 * insetY;
      for (const window of fixed.windows) {
        window.x += insetX;
        window.y += insetY;
        window.width = fixed.windowWidth;
        window.height = fixed.windowHeight;
      }
    }
    if (plot.neonRoof) fixed.neonRoof = { ...plot.neonRoof };
    if (plot.harborRoof) fixed.harborRoof = { ...plot.harborRoof };
    if (plot.moonlitRoof) fixed.moonlitRoof = { ...plot.moonlitRoof };
    if (plot.winterRoof) fixed.winterRoof = { ...plot.winterRoof };
    if (plot.decoRoof) fixed.decoRoof = { ...plot.decoRoof };
    const crown = plot.neonRoof ?? plot.harborRoof ?? plot.moonlitRoof ?? plot.winterRoof ?? plot.decoRoof;
    if (crown) fixed.fireworkRoofEnvelope = height + crown.rise;
    if (roofEnvelope(fixed) > worldHeight) {
      throw new RangeError(`Roof exceeds the stage: ${id}`);
    }
    return fixed;
  });
  if (firstDisplayHeight === undefined) throw new RangeError("Missing display facade");

  const city: City = {
    seed, layout: "skyline", worldWidth, worldHeight, buildings,
    foreground: [], windowScale: metrics.scale,
  };
  const base = getTheme(blueprint.theme);
  const theme = {
    ...base,
    sky: blueprint.sky ? { ...base.sky, ...blueprint.sky } : base.sky,
    moon: composition.moon ? { ...base.moon, ...composition.moon } : base.moon,
    water: { ...base.water, band: 1 - horizon, reflectionAlpha: blueprint.reflectionAlpha ?? base.water.reflectionAlpha },
    haze: { rgb: atmosphere.hazeRgb, alpha: atmosphere.hazeAlpha },
    ambientScale: atmosphere.ambientScale,
  };
  city.blueprint = {
    theme, composition,
    key: `${blueprint.theme}:${revision}:${poster ? "poster" : framing}`,
  };
  return { city, theme, framing, composition, revision };
}
