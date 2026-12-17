import { isHorizontal, type ScrollDirection } from "../mapping/scroll";
import { WORD_LETTER_SPACING } from "../mapping/mapper";
import { alignedRowStarts } from "../mapping/rows";
import { staticGlyphsFit } from "../mapping/staticCapacity";
import { sceneProjection } from "../renderer/composition";
import { localHaloLimits } from "../renderer/textOptics";
import { steppedCrownRise } from "./city";
import type { CityComposition } from "./cityBlueprint";
import { fitDisplayBounds, MARGIN_X, MARGIN_Y, planWindowGrid, type WindowMetrics } from "./windowGrid";

export interface TextRun {
  kind: "glyph" | "word" | "firework";
  glyphs: readonly { width: number; height: number; ink: boolean; dense: boolean }[];
}

interface TextCompositionOptions {
  runs: readonly TextRun[];
  direction?: ScrollDirection;
  spacing: number;
  glow: number;
  aspect: number;
  worldHeight: number;
  matrixSize: number;
  metrics: WindowMetrics;
}

const adjustments = [
  { widen: 0, rise: 0, fill: 1 },
  { widen: 0, rise: 0, fill: 0.92 },
  { widen: 10, rise: 0, fill: 1 },
  { widen: 10, rise: 0, fill: 0.92 },
  { widen: 10, rise: 28, fill: 0.92 },
  { widen: 10, rise: -28, fill: 0.92 },
] as const;

/** Choose once for the complete show, using only portable glyph dimensions.
 * The stage's aspect selects the authored shot; candidate edits stay inside
 * that shot and never move the landmark, horizon or camera limits. */
export function fitTextComposition(shot: CityComposition, options: TextCompositionOptions) {
  const { runs, metrics, worldHeight, matrixSize, direction, aspect, spacing, glow } = options;
  const lens = sceneProjection({ worldWidth: shot.worldWidth, worldHeight }, aspect, 1, 1 - shot.horizon);
  const minimum = fitDisplayBounds(0, 0, matrixSize, matrixSize, metrics);
  const horizontal = direction !== undefined && isHorizontal(direction);
  const textRuns = runs.filter(run => run.kind !== "firework" && run.glyphs.length).map(run => ({
    ...run,
    width: Math.max(...run.glyphs.map(g => g.width)),
    rows: Math.max(...run.glyphs.map(g => g.height)),
    pairs: run.glyphs.reduce((sum, g) => sum + (g.ink ? Math.max(0, g.width - 1) : 0), 0),
  }));
  const baseline = { composition: shot, fill: 1 };
  if (!textRuns.length) return baseline;
  const hasFireworks = runs.some(run => run.kind === "firework" || run.kind === "word");
  const density = textRuns.reduce((sum, run) => sum + run.glyphs.filter(g => g.dense).length, 0) /
    Math.max(1, textRuns.reduce((sum, run) => sum + run.glyphs.length, 0));
  const halo = localHaloLimits(lens.scaleX, lens.scaleY, metrics.scale);
  const glowPressure = density * glow * Math.max(halo.x / (lens.scaleX * metrics.winW),
    halo.y / (lens.scaleY * metrics.winH));

  const padX = 0.04 + shot.camera.maxPanX + (shot.camera.maxZoom - 1) / 2;
  const padY = 0.04 + shot.camera.maxPanY + (shot.camera.maxZoom - 1) / 2;
  const vertical = direction !== undefined && !horizontal;

  let best = baseline;
  let bestLoss = Infinity;
  let bestCost = Infinity;
  for (const { widen, rise, fill } of adjustments) {
    if (rise > 0 && hasFireworks) continue;
    const skyline = shot.skyline.map((plot, i, plots) => {
      if (plot.role !== "display") return plot;
      const before = plots[i - 1];
      const after = plots[i + 1];
      // Both neighbours may expand into the same gap. Leave two world
      // units of street, even when both take their full allowance.
      const left = Math.min(widen, Math.max(0, Math.floor((plot.x - (before ? before.x + before.width : 0) - 2) / 2)));
      const right = Math.min(widen, Math.max(0, Math.floor(((after?.x ?? shot.worldWidth) - plot.x - plot.width - 2) / 2)));
      return { ...plot, x: plot.x - left, width: plot.width + left + right, height: plot.height + rise };
    });
    const plots = skyline.filter(plot => plot.role === "display");
    if (plots.some(plot => {
      const crown = plot.decoRoof ?? plot.winterRoof ?? plot.moonlitRoof ?? plot.neonRoof ?? plot.harborRoof;
      const roofRise = crown?.rise ?? (plot.roof === "stepped" || plot.type === "stepped"
        ? Math.ceil(steppedCrownRise(plot)) : plot.roof === "crown" ? 12 : 0);
      return plot.height < minimum.height || plot.height + roofRise > worldHeight;
    })) continue;
    const facades = plots.map(plot => {
      const { rows, cols } = planWindowGrid(plot.width, plot.height, true, metrics);
      return { ...plot, isDisplay: true, windowCols: cols, windowRows: rows,
        windowHeight: metrics.winH, windowGapY: metrics.gapY };
    });
    if (!facades.length) return baseline;
    const widest = facades.reduce((a, b) => b.windowCols > a.windowCols ? b : a);
    const totalCols = facades.reduce((sum, b) => sum + b.windowCols, 0);
    const seams = facades.slice(1).reduce((sum, b, i) => {
      const a = facades[i]!;
      const lastPane = a.x + MARGIN_X + (a.windowCols - 1) * metrics.pitchX;
      return sum + (b.x + MARGIN_X - lastPane) / metrics.pitchX - 1;
    }, 0);
    let loss = 0;
    let cost = 0;
    for (const { kind, glyphs, width, rows, pairs } of textRuns) {
      const eligible = facades.filter(b => b.windowRows >= rows);
      if (direction !== undefined) {
        loss += horizontal ? (eligible.length === facades.length ? 0 : glyphs.length)
          : (width <= widest.windowCols ? 0 : glyphs.length);
      } else if (kind === "word") {
        // Proportional Latin uses nominal widths here. The mapper still
        // lays out the actual outlines and supplies its normal sky fallback.
        const fits = eligible.some((_, start) => {
          let next = 0;
          for (const b of eligible.slice(start)) {
            let available = b.windowCols;
            while (next < glyphs.length && glyphs[next]!.width <= available) {
              available -= glyphs[next++]!.width + WORD_LETTER_SPACING;
            }
            if (available === b.windowCols) return false;
            if (next === glyphs.length) return true;
          }
          return false;
        });
        if (!fits) loss += glyphs.length;
      } else if (!staticGlyphsFit(facades, width, rows, spacing, glyphs.length)) {
        loss += glyphs.length;
      }

      // Every adjacent occupied pair in a strip crosses every seam once,
      // irrespective of direction or speed. Sum the excess physical pitch
      // over the full trip, including the entering and departing glyphs.
      // Glyph widths bound occupied pairs without needing a local font.
      if (horizontal) cost += seams * pairs / (totalCols * glyphs.length);

      const carriers = horizontal ? facades : direction ? [widest] : eligible.length ? eligible : facades;
      const single = carriers[Math.floor(carriers.length / 2)]!;
      const left = !direction && glyphs.length === 1 ? single : carriers[0]!;
      const right = !direction && glyphs.length === 1 ? single : carriers[carriers.length - 1]!;
      const rowStart = alignedRowStarts(carriers, rows);
      const bottom = Math.min(...carriers.map(b => b.height - MARGIN_Y -
        ((vertical ? b.windowRows : rowStart.get(b.id)! + rows) - 1) * metrics.pitchY - metrics.winH));
      const top = Math.max(...carriers.map(b => b.height - MARGIN_Y -
        (vertical ? 0 : rowStart.get(b.id)!) * metrics.pitchY));
      const x0 = (lens.offsetX + (left.x + MARGIN_X) * lens.scaleX) / aspect;
      const x1 = (lens.offsetX + (right.x + MARGIN_X + (right.windowCols - 1) * metrics.pitchX + metrics.winW) * lens.scaleX) / aspect;
      const y0 = lens.horizon - top * lens.scaleY;
      const y1 = lens.horizon - bottom * lens.scaleY;
      cost += Math.abs((x0 + x1) / 2 - 0.5) +
        4 * Math.max(0, padX - x0, x1 + padX - 1, padY - y0, y1 + padY - 1);
    }
    // Smaller panes give the local halo more room between bright strokes.
    // Use the renderer's halo scale as a proxy, and penalize edits so the
    // authored geometry wins when the improvement is negligible.
    cost = cost / textRuns.length + glowPressure * fill * 0.3 +
      (1 - fill) * 0.26 + Math.abs(rise) * 0.0002 + (widen / 10) * 0.009;
    if (loss < bestLoss || (loss === bestLoss && cost < bestCost - 1e-9)) {
      bestLoss = loss;
      bestCost = cost;
      best = { composition: { ...shot, skyline }, fill };
    }
  }
  return best;
}
